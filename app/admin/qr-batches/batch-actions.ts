
"use server";

import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { validateQrPng } from "@/utils/qr/validate-png";

const BUCKET = "qr-assets";

type QrPrintRecord = {
  id: string;
  public_id: string;
  support_reference: string;
  inventory_status: string;
  assignment_status: string;
  asset_path: string | null;
  asset_sha256: string | null;
};

type BatchRecord = {
  id: string;
  batch_code: string;
  status: string;
  hold_level: string;
  planned_count: number;
  is_test: boolean;
};

export type BatchTransitionState = {
  status: "idle" | "success" | "error";
  message: string;
};

type BatchAction =
  | "mark_printed"
  | "close"
  | "set_inventory_hold"
  | "set_security_hold"
  | "release_hold";

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function sha256(value: Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function isValidPublicId(value: string): boolean {
  return /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
}

function getPublicBaseUrl(): string {
  const configured = process.env.QR_PUBLIC_BASE_URL?.trim();

  if (!configured) {
    throw new Error(
      "QR_PUBLIC_BASE_URL is not configured. Production QR printing requires the final public HTTPS domain.",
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
        /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(
          label,
        ),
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
    reservedSuffixes.some((suffix) =>
      hostname.endsWith(suffix),
    )
  ) {
    throw new Error(
      "QR_PUBLIC_BASE_URL must be a public HTTPS domain origin without an IP address, localhost, internal hostname, custom port, credentials, path, query parameters or fragments.",
    );
  }

  return url.origin;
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

function errorState(message: string): BatchTransitionState {
  return {
    status: "error",
    message,
  };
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
 * Independently verifies the stored PNG files before the administrator
 * confirms that the complete physical batch has been printed.
 *
 * Checks:
 * 1. Every QR identity is valid.
 * 2. Every print-ready identity is unassigned.
 * 3. Every asset path belongs to the selected batch and QR identity.
 * 4. Every registered SHA-256 hash is valid.
 * 5. The actual private Storage object exists.
 * 6. The downloaded PNG matches its registered SHA-256 hash.
 * 7. The PNG independently decodes to the exact permanent QR destination.
 *
 * The database RPC performs the authoritative inventory reconciliation
 * and state transition after these checks pass.
 */
async function verifyStoredPrintReadyAssets(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: QrPrintRecord[],
  baseUrl: string,
  assetPrefix: string,
): Promise<void> {
  const storage = supabase.storage.from(BUCKET);

  for (const row of rows) {
    if (!isValidPublicId(row.public_id)) {
      throw new Error(
        `Invalid QR public identity: ${row.public_id}.`,
      );
    }

    if (!/^QR-[0-9A-F]{10}$/.test(row.support_reference)) {
      throw new Error(
        `Invalid support reference for QR ${row.public_id}.`,
      );
    }

    if (row.inventory_status !== "print_ready") {
      continue;
    }

    if (row.assignment_status !== "unassigned") {
      throw new Error(
        `QR ${row.public_id} is not unassigned. Inspect this identity before printing the batch.`,
      );
    }

    if (
      !row.asset_path ||
      !row.asset_sha256 ||
      !/^[0-9a-f]{64}$/.test(row.asset_sha256)
    ) {
      throw new Error(
        `QR ${row.public_id} has missing or invalid asset metadata.`,
      );
    }

    const expectedPath = `${assetPrefix}/${row.public_id}.png`;
    const destination = `${baseUrl}/q/${row.public_id}`;

    if (row.asset_path !== expectedPath) {
      throw new Error(
        `QR ${row.public_id} has an unexpected asset path. Batch printing is blocked.`,
      );
    }

    const { data: storedFile, error: downloadError } =
      await storage.download(expectedPath);

    if (downloadError || !storedFile) {
      throw new Error(
        `Unable to retrieve the stored PNG for ${row.public_id}: ${downloadError?.message ?? "file not found"}.`,
      );
    }

    const png = Buffer.from(
      await storedFile.arrayBuffer(),
    );

    if (sha256(png) !== row.asset_sha256) {
      throw new Error(
        `Stored PNG SHA-256 verification failed for ${row.public_id}. Batch printing is blocked.`,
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

async function completeBatchPrinting(
  supabase: Awaited<ReturnType<typeof createClient>>,
  batch: BatchRecord,
  operationKey: string,
): Promise<BatchTransitionState> {
  if (isTestBatch(batch)) {
    throw new Error(
      "Test batches cannot enter commercial printing.",
    );
  }

  if (
    !["generated", "print_approved"].includes(batch.status) ||
    batch.hold_level !== "none"
  ) {
    throw new Error(
      "Only an unheld generated or legacy print-approved batch can be marked printed.",
    );
  }

  const { data, error } = await supabase
    .from("qr_codes")
    .select(
      "id, public_id, support_reference, inventory_status, assignment_status, asset_path, asset_sha256",
    )
    .eq("batch_id", batch.id)
    .order("created_at", { ascending: true });

  if (error || !data) {
    throw new Error(
      `Unable to inspect batch QR inventory: ${error?.message ?? "No data returned"}.`,
    );
  }

  const rows = data as QrPrintRecord[];

  if (rows.length !== batch.planned_count) {
    throw new Error(
      `Batch reconciliation failed: expected ${batch.planned_count} QR identities but found ${rows.length}.`,
    );
  }

  const generatedCount = rows.filter(
    (row) => row.inventory_status === "generated",
  ).length;

  const printReadyCount = rows.filter(
    (row) => row.inventory_status === "print_ready",
  ).length;

  const printedCount = rows.filter(
    (row) => row.inventory_status === "printed",
  ).length;

  const voidedCount = rows.filter(
    (row) => row.inventory_status === "voided",
  ).length;

  if (
    generatedCount !== 0 ||
    printReadyCount + printedCount + voidedCount !==
      batch.planned_count ||
    printReadyCount + printedCount === 0
  ) {
    throw new Error(
      "Batch inventory is not fully reconciled. Every identity must be print-ready, already printed, or voided, with at least one printable or printed identity.",
    );
  }

  const baseUrl = getPublicBaseUrl();
  const originHash = sha256(
    Buffer.from(baseUrl, "utf8"),
  ).slice(0, 12);
  const assetPrefix = `batches/${batch.id}/${originHash}`;

  await verifyStoredPrintReadyAssets(
    supabase,
    rows,
    baseUrl,
    assetPrefix,
  );

  const { data: rpcData, error: rpcError } =
    await supabase.rpc(
      "admin_complete_batch_printing",
      {
        p_operation_key: operationKey,
        p_batch_id: batch.id,
        p_external_print_confirmed: true,
      },
    );

  if (rpcError) {
    // A network error can leave the client uncertain about the
    // outcome. Re-read the batch before reporting a final failure.
    const { data: refreshedBatch, error: refreshError } =
      await supabase
        .from("qr_batches")
        .select("id, status")
        .eq("id", batch.id)
        .maybeSingle();

    if (
      refreshError ||
      !refreshedBatch ||
      refreshedBatch.status !== "printed"
    ) {
      throw new Error(
        `Batch printing result could not be confirmed: ${rpcError.message}. Inspect the batch before retrying.`,
      );
    }

    revalidatePath("/admin");

    return {
      status: "success",
      message:
        "The batch is confirmed as printed in the database. Refresh the page to verify its inventory counts.",
    };
  }

  const result = rpcData as {
    batch_id?: string;
    status?: string;
    total_count?: number;
    newly_printed_count?: number;
    previously_printed_count?: number;
    voided_count?: number;
  } | null;

  if (
    !result ||
    result.batch_id !== batch.id ||
    result.status !== "printed" ||
    result.total_count !== batch.planned_count
  ) {
    // Do not assume failure or success from an unexpected response.
    const { data: refreshedBatch, error: refreshError } =
      await supabase
        .from("qr_batches")
        .select("id, status")
        .eq("id", batch.id)
        .maybeSingle();

    if (
      refreshError ||
      !refreshedBatch ||
      refreshedBatch.status !== "printed"
    ) {
      throw new Error(
        "The database returned an unexpected printing result. Inspect the batch before retrying.",
      );
    }
  }

  revalidatePath("/admin");

  return {
    status: "success",
    message:
      `Batch ${batch.batch_code} marked printed. ` +
      `${result?.newly_printed_count ?? printReadyCount} QR identities updated; ` +
      `${result?.voided_count ?? voidedCount} voided. ` +
      "Refresh the page to verify the final inventory.",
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
  ).trim() as BatchAction;

  const reason = String(
    formData.get("reason") ?? "",
  ).trim();

  const physicalPrintConfirmed =
    formData.get("physicalPrintConfirmed") === "on";

  if (!isUuid(batchId)) {
    return errorState("Invalid QR batch ID.");
  }

  if (!isUuid(operationKey)) {
    return errorState(
      "Invalid operation token. Refresh the admin page and retry.",
    );
  }

  const allowedActions: BatchAction[] = [
    "mark_printed",
    "close",
    "set_inventory_hold",
    "set_security_hold",
    "release_hold",
  ];

  if (!allowedActions.includes(action)) {
    return errorState("Unsupported batch action.");
  }

  if (
    [
      "set_inventory_hold",
      "set_security_hold",
      "release_hold",
    ].includes(action) &&
    (!reason || reason.length > 1000)
  ) {
    return errorState(
      "A reason of up to 1,000 characters is required for hold changes.",
    );
  }

  if (
    action === "mark_printed" &&
    !physicalPrintConfirmed
  ) {
    return errorState(
      "Confirm that the remaining print-ready stands in this entire batch have physically been printed.",
    );
  }

  try {
    const supabase = await requireActiveAdmin();

    const { data: batchData, error: batchError } =
      await supabase
        .from("qr_batches")
        .select(
          "id, batch_code, status, hold_level, planned_count, is_test",
        )
        .eq("id", batchId)
        .maybeSingle();

    if (batchError || !batchData) {
      throw new Error(
        "The selected QR batch could not be found.",
      );
    }

    const batch = batchData as BatchRecord;

    if (action === "mark_printed") {
      const result = await completeBatchPrinting(
        supabase,
        batch,
        operationKey,
      );

      return result;
    }

    if (
      isTestBatch(batch) &&
      action === "close"
    ) {
      throw new Error(
        "Test batches cannot enter the commercial batch closure workflow.",
      );
    }

    const {
      data: transitionResult,
      error: transitionError,
    } = await supabase.rpc(
      "admin_transition_qr_batch",
      {
        p_operation_key: operationKey,
        p_batch_id: batchId,
        p_action: action,
        p_manifest_path: null,
        p_manifest_sha256: null,
        p_external_checks_confirmed: false,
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
    return errorState(
      error instanceof Error
        ? error.message
        : "QR batch operation failed unexpectedly.",
    );
  }
}
