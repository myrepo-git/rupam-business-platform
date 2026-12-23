
"use server";

import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { validateQrPng } from "@/utils/qr/validate-png";

const BUCKET = "qr-assets";

type ManifestQr = {
  id: string;
  public_id: string;
  support_reference: string;
  inventory_status: string;
  assignment_status: string;
  asset_path: string | null;
  asset_sha256: string | null;
};

export type BatchTransitionState = {
  status: "idle" | "success" | "error";
  message: string;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function sha256(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function isValidPublicId(value: string): boolean {
  return /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
}

function isValidSupportReference(value: string): boolean {
  return /^QR-[0-9A-F]{10}$/.test(value);
}

function isTestBatch(batch: {
  batch_code: string;
  is_test: boolean;
}): boolean {
  return (
    batch.is_test === true ||
    batch.batch_code.toUpperCase().startsWith("RBP-TEST-")
  );
}

function getPublicBaseUrl(): string {
  const configured = process.env.QR_PUBLIC_BASE_URL?.trim();

  if (!configured) {
    throw new Error(
      "QR_PUBLIC_BASE_URL is not configured. Configure the final public HTTPS domain before quality checking a production batch.",
    );
  }

  let url: URL;

  try {
    url = new URL(configured);
  } catch {
    throw new Error("QR_PUBLIC_BASE_URL is not a valid URL.");
  }

  const hostname = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");

  const reservedSuffixes = [
    ".localhost",
    ".local",
    ".internal",
    ".lan",
    ".home",
    ".home.arpa",
    ".test",
    ".example",
    ".invalid",
    ".onion",
  ];

  const labels = hostname.split(".");

  const validDnsName =
    labels.length >= 2 &&
    labels.every(
      (label) =>
        label.length >= 1 &&
        label.length <= 63 &&
        /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
    );

  if (
    url.protocol !== "https:" ||
    !hostname ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/" ||
    url.port ||
    (configured !== url.origin &&
      configured !== `${url.origin}/`) ||
    isIP(hostname) !== 0 ||
    !validDnsName ||
    hostname === "localhost" ||
    reservedSuffixes.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new Error(
      "QR_PUBLIC_BASE_URL must be a public HTTPS domain origin without an IP address, localhost, internal hostname, custom port, credentials, path, query parameters or fragments.",
    );
  }

  return url.origin;
}

async function requireActiveAdmin() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Your session has expired. Sign in again.");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, account_status")
    .eq("id", user.id)
    .single();

  if (
    profileError ||
    !profile ||
    profile.role !== "admin" ||
    profile.account_status !== "active"
  ) {
    throw new Error("Active administrator access is required.");
  }

  return supabase;
}

/**
 * Reconstructs and verifies every production QR asset before
 * creating the final manifest.
 *
 * Checks:
 * 1. Database asset path and SHA-256 metadata.
 * 2. Actual private Storage object availability.
 * 3. Actual downloaded PNG SHA-256.
 * 4. Independent QR decoding against the exact destination URL.
 */
async function verifyStoredPrintReadyAssets(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: ManifestQr[],
  baseUrl: string,
  assetPrefix: string,
): Promise<void> {
  const storage = supabase.storage.from(BUCKET);

  for (const row of rows) {
    if (row.inventory_status !== "print_ready") {
      continue;
    }

    if (
      !isValidPublicId(row.public_id) ||
      !isValidSupportReference(row.support_reference)
    ) {
      throw new Error(
        `Invalid QR identity or support reference for ${row.public_id}.`,
      );
    }

    const expectedPath =
      `${assetPrefix}/${row.public_id}.png`;

    const destination =
      `${baseUrl}/q/${row.public_id}`;

    if (
      row.assignment_status !== "unassigned" ||
      row.asset_path !== expectedPath ||
      !row.asset_sha256 ||
      !/^[0-9a-f]{64}$/.test(row.asset_sha256)
    ) {
      throw new Error(
        `Production artwork metadata is invalid for ${row.public_id}. Stop and inspect this QR record.`,
      );
    }

    const { data: storedFile, error: downloadError } =
      await storage.download(expectedPath);

    if (downloadError || !storedFile) {
      throw new Error(
        `Unable to retrieve the registered PNG for ${row.public_id}: ${downloadError?.message ?? "file not found"}.`,
      );
    }

    const png = Buffer.from(
      await storedFile.arrayBuffer(),
    );

    const actualHash = sha256(png);

    if (actualHash !== row.asset_sha256) {
      throw new Error(
        `Stored PNG SHA-256 verification failed for ${row.public_id}. The final manifest was not created.`,
      );
    }

    const validation = validateQrPng(
      png,
      destination,
    );

    if (!validation.valid) {
      throw new Error(
        `Stored PNG QR verification failed for ${row.public_id}: ${validation.reason}`,
      );
    }
  }
}

/**
 * Reconstruct the exact manifest produced by production-actions.ts.
 * Never overwrite an existing manifest with different content.
 */
async function createOrVerifyManifest(
  supabase: Awaited<ReturnType<typeof createClient>>,
  batchId: string,
  plannedCount: number,
  batchCode: string,
  batchIsTest: boolean,
): Promise<{ path: string; sha256: string }> {
  if (
    isTestBatch({
      batch_code: batchCode,
      is_test: batchIsTest,
    })
  ) {
    throw new Error(
      "Test batches cannot enter the production quality-check workflow.",
    );
  }

  const baseUrl = getPublicBaseUrl();

  const originHash = sha256(baseUrl).slice(0, 12);

  const assetPrefix =
    `batches/${batchId}/${originHash}`;

  const { data, error } = await supabase
    .from("qr_codes")
    .select(
      "id, public_id, support_reference, inventory_status, assignment_status, asset_path, asset_sha256",
    )
    .eq("batch_id", batchId)
    .order("created_at", { ascending: true });

  if (error || !data) {
    throw new Error(
      `Unable to read QR inventory for the manifest: ${error?.message ?? "No data returned"}.`,
    );
  }

  const rows = data as ManifestQr[];

  if (rows.length !== plannedCount) {
    throw new Error(
      `Manifest blocked: expected ${plannedCount} QR records but found ${rows.length}.`,
    );
  }

  // Validate every identity and inventory state before touching Storage.
  for (const row of rows) {
    if (
      !isValidPublicId(row.public_id) ||
      !isValidSupportReference(row.support_reference)
    ) {
      throw new Error(
        `Invalid QR identity or support reference for ${row.public_id}.`,
      );
    }

    if (row.inventory_status === "print_ready") {
      const expectedPath =
        `${assetPrefix}/${row.public_id}.png`;

      if (
        row.assignment_status !== "unassigned" ||
        row.asset_path !== expectedPath ||
        !row.asset_sha256 ||
        !/^[0-9a-f]{64}$/.test(row.asset_sha256)
      ) {
        throw new Error(
          `QR ${row.public_id} has incomplete or unexpected production asset metadata.`,
        );
      }
    } else if (row.inventory_status !== "voided") {
      throw new Error(
        `QR ${row.public_id} is not print-ready or voided. Finish production artwork generation before QC.`,
      );
    }
  }

  // Verify actual stored files before preparing the manifest.
  await verifyStoredPrintReadyAssets(
    supabase,
    rows,
    baseUrl,
    assetPrefix,
  );

  // Keep this CSV structure identical to production-actions.ts.
  const manifestRows = [
    [
      "public_id",
      "support_reference",
      "inventory_status",
      "destination",
      "asset_path",
      "asset_sha256",
    ]
      .map(csvCell)
      .join(","),

    ...rows.map((row) => {
      const destination =
        row.inventory_status === "voided"
          ? ""
          : `${baseUrl}/q/${row.public_id}`;

      return [
        row.public_id,
        row.support_reference,
        row.inventory_status,
        destination,
        row.asset_path ?? "",
        row.asset_sha256 ?? "",
      ]
        .map(csvCell)
        .join(",");
    }),
  ];

  const manifest = Buffer.from(
    `${manifestRows.join("\n")}\n`,
    "utf8",
  );

  const manifestSha256 = sha256(manifest);

  const manifestPath =
    `batches/${batchId}/${originHash}/manifest.csv`;

  const storage = supabase.storage.from(BUCKET);

  const { error: uploadError } = await storage.upload(
    manifestPath,
    manifest,
    {
      contentType: "text/csv",
      cacheControl: "3600",
    },
  );

  if (uploadError) {
    // A previous request may already have uploaded the object.
    // Verify exact content instead of overwriting it.
    const { data: existingFile, error: downloadError } =
      await storage.download(manifestPath);

    if (downloadError || !existingFile) {
      throw new Error(
        `Manifest upload failed: ${uploadError.message}. Existing manifest could not be verified: ${downloadError?.message ?? "not found"}.`,
      );
    }

    const existingBuffer = Buffer.from(
      await existingFile.arrayBuffer(),
    );

    if (sha256(existingBuffer) !== manifestSha256) {
      throw new Error(
        "An existing manifest at the expected path has different content. It was not overwritten.",
      );
    }
  }

  return {
    path: manifestPath,
    sha256: manifestSha256,
  };
}

export async function transitionQrBatch(
  _previousState: BatchTransitionState,
  formData: FormData,
): Promise<BatchTransitionState> {
  const batchId = String(
    formData.get("batchId") ?? "",
  ).trim();

  const operationKey = String(
    formData.get("operationKey") ?? "",
  ).trim();

  const action = String(
    formData.get("action") ?? "",
  ).trim();

  const reason = String(
    formData.get("reason") ?? "",
  ).trim();

  const externalChecksConfirmed =
    formData.get("externalChecksConfirmed") === "on";

  if (!isUuid(batchId)) {
    return {
      status: "error",
      message: "Invalid QR batch ID.",
    };
  }

  if (!isUuid(operationKey)) {
    return {
      status: "error",
      message:
        "Invalid operation token. Refresh the admin page and retry.",
    };
  }

  const allowedActions = [
    "quality_check",
    "approve_print",
    "mark_printed",
    "close",
    "set_inventory_hold",
    "set_security_hold",
    "release_hold",
  ];

  if (!allowedActions.includes(action)) {
    return {
      status: "error",
      message: "Unsupported batch action.",
    };
  }

  if (
    [
      "set_inventory_hold",
      "set_security_hold",
      "release_hold",
    ].includes(action) &&
    (!reason || reason.length > 1000)
  ) {
    return {
      status: "error",
      message:
        "A reason of up to 1,000 characters is required for hold changes.",
    };
  }

  if (
    ["quality_check", "mark_printed"].includes(action) &&
    !externalChecksConfirmed
  ) {
    return {
      status: "error",
      message:
        "Confirm the required physical/external checks before continuing.",
    };
  }

  try {
    const supabase = await requireActiveAdmin();

    const { data: batch, error: batchError } = await supabase
      .from("qr_batches")
      .select(
        "id, batch_code, status, hold_level, planned_count, is_test",
      )
      .eq("id", batchId)
      .maybeSingle();

    if (batchError || !batch) {
      throw new Error(
        "The selected QR batch could not be found.",
      );
    }

    const testBatch = isTestBatch({
      batch_code: batch.batch_code,
      is_test: batch.is_test === true,
    });

    const productionActions = [
      "quality_check",
      "approve_print",
      "mark_printed",
      "close",
    ];

    if (
      testBatch &&
      productionActions.includes(action)
    ) {
      throw new Error(
        "Test batches cannot enter the production print lifecycle.",
      );
    }

    let manifestPath: string | null = null;
    let manifestSha256: string | null = null;

    if (action === "quality_check") {
      if (
        batch.status !== "generated" ||
        batch.hold_level !== "none"
      ) {
        throw new Error(
          "Only an unheld generated batch can enter quality check.",
        );
      }

      const manifest = await createOrVerifyManifest(
        supabase,
        batchId,
        batch.planned_count,
        batch.batch_code,
        batch.is_test === true,
      );

      manifestPath = manifest.path;
      manifestSha256 = manifest.sha256;
    }

    const { data: transitionResult, error: transitionError } =
      await supabase.rpc(
        "admin_transition_qr_batch",
        {
          p_operation_key: operationKey,
          p_batch_id: batchId,
          p_action: action,
          p_manifest_path: manifestPath,
          p_manifest_sha256: manifestSha256,
          p_external_checks_confirmed:
            externalChecksConfirmed,
          p_reason: reason || null,
        },
      );

    if (transitionError) {
      throw new Error(transitionError.message);
    }

    const result = transitionResult as {
      batch_id?: string;
      status?: string;
      hold_level?: string;
    } | null;

    if (
      !result ||
      result.batch_id !== batchId ||
      typeof result.status !== "string"
    ) {
      throw new Error(
        "The database response could not be verified. Refresh the admin page and inspect the batch before retrying.",
      );
    }

    revalidatePath("/admin");

    const labels: Record<string, string> = {
      quality_check: "Quality check completed.",
      approve_print: "Batch approved for printing.",
      mark_printed: "Batch marked as physically printed.",
      close: "Batch closed.",
      set_inventory_hold: "Inventory hold applied.",
      set_security_hold: "Security hold applied.",
      release_hold: "Batch hold released.",
    };

    return {
      status: "success",
      message:
        `${labels[action] ?? "Batch updated."} ` +
        `Current status: ${result.status}. ` +
        `Hold: ${result.hold_level ?? "unknown"}.`,
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "QR batch transition failed unexpectedly.",
    };
  }
}
