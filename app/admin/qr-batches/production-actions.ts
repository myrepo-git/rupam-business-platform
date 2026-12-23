
"use server";

import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { validateQrPng } from "@/utils/qr/validate-png";

const BUCKET = "qr-assets";
const MAX_PER_RUN = 5;

type QrAssetRow = {
  id: string;
  public_id: string;
  support_reference: string;
  inventory_status: string;
  assignment_status: string;
  asset_path: string | null;
  asset_sha256: string | null;
};

export type ProductionArtworkState = {
  status: "idle" | "success" | "error";
  message: string;
  batchId: string;
  processed: number;
  total: number;
  remaining: number;
  manifestPath?: string;
  manifestSha256?: string;
};

function sha256(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isValidPublicId(value: string): boolean {
  return /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
}

function isValidSupportReference(value: string): boolean {
  return /^QR-[0-9A-F]{10}$/.test(value);
}

function getPublicBaseUrl(): string {
  const configured = process.env.QR_PUBLIC_BASE_URL?.trim();

  if (!configured) {
    throw new Error(
      "QR_PUBLIC_BASE_URL is not configured. Production QR generation requires the final public HTTPS domain.",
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
 * Uploads a private asset without requiring Storage UPDATE permission.
 *
 * If an object already exists after an uncertain previous request,
 * download it and verify that its SHA-256 matches the expected content.
 */
async function uploadOrVerifyExisting(
  supabase: Awaited<ReturnType<typeof createClient>>,
  path: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  const storage = supabase.storage.from(BUCKET);

  const { error: uploadError } = await storage.upload(path, body, {
    contentType,
    cacheControl: "3600",
  });

  if (!uploadError) {
    return;
  }

  const { data: existingFile, error: downloadError } =
    await storage.download(path);

  if (downloadError || !existingFile) {
    throw new Error(
      `Storage upload failed: ${uploadError.message}. Existing object could not be verified: ${downloadError?.message ?? "not found"}.`,
    );
  }

  const existingBuffer = Buffer.from(
    await existingFile.arrayBuffer(),
  );

  if (sha256(existingBuffer) !== sha256(body)) {
    throw new Error(
      `An existing Storage object at ${path} has different content. It was not overwritten.`,
    );
  }
}

/**
 * Confirms that a database registration exists with the exact expected
 * asset path and hash. This also handles an uncertain RPC response or
 * a concurrent administrator registering the same deterministic asset.
 */
async function isAssetAlreadyRegistered(
  supabase: Awaited<ReturnType<typeof createClient>>,
  qrId: string,
  expectedPath: string,
  expectedHash: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("qr_codes")
    .select(
      "inventory_status, assignment_status, asset_path, asset_sha256",
    )
    .eq("id", qrId)
    .maybeSingle();

  return (
    !error &&
    !!data &&
    data.inventory_status === "print_ready" &&
    data.assignment_status === "unassigned" &&
    data.asset_path === expectedPath &&
    data.asset_sha256 === expectedHash
  );
}

/**
 * Before creating the final manifest, verify every print-ready asset,
 * including assets generated during earlier chunk requests.
 */
async function verifyStoredPrintReadyAssets(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: QrAssetRow[],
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

    const expectedPath = `${assetPrefix}/${row.public_id}.png`;
    const destination = `${baseUrl}/q/${row.public_id}`;

    if (
      row.asset_path !== expectedPath ||
      !row.asset_sha256 ||
      !/^[0-9a-f]{64}$/.test(row.asset_sha256) ||
      row.assignment_status !== "unassigned"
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

    const png = Buffer.from(await storedFile.arrayBuffer());

    if (sha256(png) !== row.asset_sha256) {
      throw new Error(
        `Stored PNG SHA-256 verification failed for ${row.public_id}. The final manifest was not created.`,
      );
    }

    const validation = validateQrPng(png, destination);

    if (!validation.valid) {
      throw new Error(
        `Stored PNG QR verification failed for ${row.public_id}: ${validation.reason}`,
      );
    }
  }
}

function errorState(
  message: string,
  batchId: string,
  processed = 0,
  total = 0,
  remaining = 0,
): ProductionArtworkState {
  return {
    status: "error",
    message,
    batchId,
    processed,
    total,
    remaining,
  };
}

export async function generateProductionQrChunk(
  _previousState: ProductionArtworkState,
  formData: FormData,
): Promise<ProductionArtworkState> {
  const batchId = String(formData.get("batchId") ?? "").trim();

  if (!isUuid(batchId)) {
    return errorState("Select a valid QR batch.", batchId);
  }

  let processed = 0;
  let total = 0;
  let remaining = 0;

  try {
    const supabase = await requireActiveAdmin();
    const baseUrl = getPublicBaseUrl();

    const { data: batch, error: batchError } = await supabase
      .from("qr_batches")
      .select(
        "id, batch_code, status, hold_level, planned_count, is_test",
      )
      .eq("id", batchId)
      .maybeSingle();

    if (batchError || !batch) {
      throw new Error("The selected QR batch could not be found.");
    }

    // Server-side protection: reject test batches by database flag
    // and by naming convention. Either condition independently blocks
    // production artwork generation.
    if (
      batch.is_test === true ||
      batch.batch_code.toUpperCase().startsWith("RBP-TEST-")
    ) {
      throw new Error(
        "Test batches cannot enter the production QR workflow.",
      );
    }

    if (
      batch.status !== "generated" ||
      batch.hold_level !== "none"
    ) {
      throw new Error(
        "Only an unheld batch in generated status can receive production artwork.",
      );
    }

    if (
      !Number.isSafeInteger(batch.planned_count) ||
      batch.planned_count < 1
    ) {
      throw new Error(
        "The selected batch has an invalid planned QR quantity.",
      );
    }

    const originHash = sha256(baseUrl).slice(0, 12);
    const assetPrefix = `batches/${batchId}/${originHash}`;

    const { data: qrData, error: qrError } = await supabase
      .from("qr_codes")
      .select(
        "id, public_id, support_reference, inventory_status, assignment_status, asset_path, asset_sha256",
      )
      .eq("batch_id", batchId)
      .order("created_at", { ascending: true });

    if (qrError || !qrData) {
      throw new Error("Unable to read the QR inventory.");
    }

    const rows = qrData as QrAssetRow[];

    total = batch.planned_count;

    if (rows.length !== total) {
      throw new Error(
        "QR inventory count does not match the batch's planned quantity.",
      );
    }

    // Validate the existing database state before generating anything.
    for (const row of rows) {
      if (
        !["generated", "print_ready", "voided"].includes(
          row.inventory_status,
        )
      ) {
        throw new Error(
          `Unexpected inventory status for QR ${row.public_id}.`,
        );
      }

      if (row.inventory_status === "print_ready") {
        const expectedPath = `${assetPrefix}/${row.public_id}.png`;

        if (
          row.asset_path !== expectedPath ||
          !row.asset_sha256 ||
          !/^[0-9a-f]{64}$/.test(row.asset_sha256) ||
          row.assignment_status !== "unassigned"
        ) {
          throw new Error(
            `Existing production artwork metadata is invalid for ${row.public_id}. Stop and inspect this QR record.`,
          );
        }
      }

      if (
        row.inventory_status === "generated" &&
        (
          row.assignment_status !== "unassigned" ||
          row.asset_path !== null ||
          row.asset_sha256 !== null
        )
      ) {
        throw new Error(
          `Unexpected asset or assignment state for ${row.public_id}. No further artwork was generated.`,
        );
      }
    }

    const pendingRows = rows
      .filter(
        (row) =>
          row.inventory_status === "generated" &&
          row.assignment_status === "unassigned" &&
          !row.asset_path &&
          !row.asset_sha256,
      )
      .slice(0, MAX_PER_RUN);

    processed = rows.filter(
      (row) => row.inventory_status === "print_ready",
    ).length;

    remaining = rows.filter(
      (row) => row.inventory_status === "generated",
    ).length;

    if (remaining > 0 && pendingRows.length === 0) {
      throw new Error(
        "Unprocessed QR records remain, but none are eligible for generation. Inspect the batch inventory.",
      );
    }

    // Generate, independently validate, upload and register each QR.
    for (const qr of pendingRows) {
      if (
        !isValidPublicId(qr.public_id) ||
        !isValidSupportReference(qr.support_reference)
      ) {
        throw new Error(
          `Invalid QR identity or support reference for record ${qr.id}.`,
        );
      }

      const destination = `${baseUrl}/q/${qr.public_id}`;

      const png = await QRCode.toBuffer(destination, {
        type: "png",
        errorCorrectionLevel: "Q",
        margin: 4,
        width: 1024,
        color: {
          dark: "#000000",
          light: "#FFFFFF",
        },
      });

      const validation = validateQrPng(png, destination);

      if (!validation.valid) {
        throw new Error(
          `Independent QR verification failed for ${qr.public_id}: ${validation.reason}`,
        );
      }

      const assetHash = sha256(png);
      const assetPath = `${assetPrefix}/${qr.public_id}.png`;

      await uploadOrVerifyExisting(
        supabase,
        assetPath,
        png,
        "image/png",
      );

      const { error: registerError } = await supabase.rpc(
        "admin_set_qr_asset",
        {
          p_operation_key: randomUUID(),
          p_qr_id: qr.id,
          p_asset_path: assetPath,
          p_asset_sha256: assetHash,
        },
      );

      if (registerError) {
        const alreadyRegistered = await isAssetAlreadyRegistered(
          supabase,
          qr.id,
          assetPath,
          assetHash,
        );

        if (!alreadyRegistered) {
          throw new Error(
            `Asset registration failed for ${qr.public_id}: ${registerError.message}. The uploaded object was preserved for safe retry.`,
          );
        }
      }

      processed += 1;
      remaining -= 1;
    }

    // Re-read database state. Never assume that an RPC succeeded
    // merely because the request returned without a client error.
    const { data: refreshedData, error: refreshError } =
      await supabase
        .from("qr_codes")
        .select(
          "id, public_id, support_reference, inventory_status, assignment_status, asset_path, asset_sha256",
        )
        .eq("batch_id", batchId)
        .order("created_at", { ascending: true });

    if (refreshError || !refreshedData) {
      throw new Error(
        "Unable to verify the updated QR inventory.",
      );
    }

    const refreshed = refreshedData as QrAssetRow[];

    if (refreshed.length !== total) {
      throw new Error(
        "The refreshed QR inventory count does not match the batch.",
      );
    }

    const printReadyRows = refreshed.filter(
      (row) => row.inventory_status === "print_ready",
    );

    const voidedRows = refreshed.filter(
      (row) => row.inventory_status === "voided",
    );

    const generatedRows = refreshed.filter(
      (row) => row.inventory_status === "generated",
    );

    processed = printReadyRows.length;
    remaining = generatedRows.length;

    if (processed + voidedRows.length + remaining !== total) {
      throw new Error(
        "QR inventory accounting does not match the batch.",
      );
    }

    if (remaining > 0) {
      revalidatePath("/admin");

      return {
        status: "success",
        message:
          `Generated and independently verified ${pendingRows.length} QR asset(s). ` +
          `${remaining} QR identity/identities remain. Continue to process the batch.`,
        batchId,
        processed,
        total,
        remaining,
      };
    }

    // Every QR identity must now be accounted for.
    if (processed + voidedRows.length !== total) {
      throw new Error(
        "The batch contains an unexpected inventory state.",
      );
    }

    // Verify all stored PNGs, including those from earlier chunks,
    // before preparing the final manifest.
    await verifyStoredPrintReadyAssets(
      supabase,
      refreshed,
      baseUrl,
      assetPrefix,
    );

    // Build the manifest from the verified database records.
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

      ...refreshed.map((row) => {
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

    const manifestPath =
      `batches/${batchId}/${originHash}/manifest.csv`;

    const manifestSha256 = sha256(manifest);

    await uploadOrVerifyExisting(
      supabase,
      manifestPath,
      manifest,
      "text/csv",
    );

    revalidatePath("/admin");

    return {
      status: "success",
      message:
        "All QR identities are accounted for. Every production PNG passed SHA-256 verification and independent QR decoding. The private CSV manifest is stored. Batch QC and print approval have not yet been performed.",
      batchId,
      processed,
      total,
      remaining: 0,
      manifestPath,
      manifestSha256,
    };
  } catch (error) {
    return errorState(
      error instanceof Error
        ? error.message
        : "Production QR generation failed.",
      batchId,
      processed,
      total,
      remaining,
    );
  }
}
