
"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

const BUCKET = "qr-assets";

export type IndividualPrintState = {
  status: "idle" | "success" | "error";
  message: string;
  nextOperationKey: string;
};

type QrRecord = {
  id: string;
  batch_id: string;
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
  is_test: boolean;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isTestBatch(batch: BatchRecord): boolean {
  return (
    batch.is_test === true ||
    batch.batch_code.toUpperCase().startsWith("RBP-TEST-")
  );
}

function sha256(value: Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function errorState(
  message: string,
  operationKey: string = randomUUID(),
): IndividualPrintState {
  return {
    status: "error",
    message,
    nextOperationKey: operationKey,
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

async function verifyQrAsset(
  supabase: Awaited<ReturnType<typeof createClient>>,
  qr: QrRecord,
): Promise<void> {
  if (
    !qr.asset_path ||
    !qr.asset_sha256 ||
    !/^[0-9a-f]{64}$/.test(qr.asset_sha256)
  ) {
    throw new Error(
      "The QR asset path or SHA-256 metadata is missing or invalid.",
    );
  }

  const expectedPathPattern =
    /^batches\/[0-9a-f-]{36}\/[0-9a-f]{12}\/[0-7][0-9A-HJKMNP-TV-Z]{25}\.png$/;

  if (!expectedPathPattern.test(qr.asset_path)) {
    throw new Error(
      "The QR asset path does not match the expected production storage structure.",
    );
  }

  const { data: storedFile, error: downloadError } =
    await supabase.storage
      .from(BUCKET)
      .download(qr.asset_path);

  if (downloadError || !storedFile) {
    throw new Error(
      `The stored QR PNG could not be verified: ${downloadError?.message ?? "file not found"}.`,
    );
  }

  const png = Buffer.from(
    await storedFile.arrayBuffer(),
  );

  if (sha256(png) !== qr.asset_sha256) {
    throw new Error(
      "The stored QR PNG does not match its registered SHA-256 hash. Physical-print confirmation is blocked.",
    );
  }
}

export async function markIndividualQrPrinted(
  _previousState: IndividualPrintState,
  formData: FormData,
): Promise<IndividualPrintState> {
  const operationKey = String(
    formData.get("operationKey") ?? "",
  ).trim();

  const qrId = String(
    formData.get("qrId") ?? "",
  ).trim();

  const confirmed =
    formData.get("physicalPrintConfirmed") === "on";

  if (!isUuid(operationKey) || !isUuid(qrId)) {
    return errorState(
      "Invalid QR or operation identifier. Refresh and retry.",
    );
  }

  if (!confirmed) {
    return errorState(
      "Confirm that this exact physical QR stand has been printed.",
      operationKey,
    );
  }

  try {
    const supabase = await requireActiveAdmin();

    const { data: qrData, error: qrError } = await supabase
      .from("qr_codes")
      .select(
        "id, batch_id, inventory_status, assignment_status, asset_path, asset_sha256",
      )
      .eq("id", qrId)
      .maybeSingle();

    if (qrError || !qrData) {
      throw new Error(
        "The selected QR identity could not be found.",
      );
    }

    const qr = qrData as QrRecord;

    const { data: batchData, error: batchError } =
      await supabase
        .from("qr_batches")
        .select(
          "id, batch_code, status, hold_level, is_test",
        )
        .eq("id", qr.batch_id)
        .maybeSingle();

    if (batchError || !batchData) {
      throw new Error(
        "The QR production batch could not be found.",
      );
    }

    const batch = batchData as BatchRecord;

    if (isTestBatch(batch)) {
      throw new Error(
        "Test inventory cannot enter commercial printing.",
      );
    }

    if (
      batch.status !== "print_approved" ||
      batch.hold_level !== "none"
    ) {
      throw new Error(
        "The batch must be print-approved and have no active hold.",
      );
    }

    if (
      qr.inventory_status !== "print_ready" ||
      qr.assignment_status !== "unassigned"
    ) {
      throw new Error(
        "This QR must be print-ready and unassigned before physical-print confirmation.",
      );
    }

    // Verify the actual private Storage object before accepting
    // the administrator's physical-print confirmation.
    await verifyQrAsset(supabase, qr);

    const { data, error } = await supabase.rpc(
      "admin_mark_qr_printed",
      {
        p_operation_key: operationKey,
        p_qr_id: qrId,
        p_external_print_confirmed: true,
      },
    );

    if (error) {
      // The RPC may have committed despite an uncertain client response.
      // Re-read the identity before deciding whether the operation failed.
      const { data: refreshedQr, error: refreshError } =
        await supabase
          .from("qr_codes")
          .select(
            "id, inventory_status, assignment_status",
          )
          .eq("id", qrId)
          .maybeSingle();

      if (
        refreshError ||
        !refreshedQr ||
        refreshedQr.inventory_status !== "printed"
      ) {
        throw new Error(
          `Print confirmation could not be verified: ${error.message}. Inspect the QR record before retrying.`,
        );
      }
    }

    const result = data as {
      qr_id?: string;
      support_reference?: string;
      inventory_status?: string;
      batch_status?: string;
    } | null;

    if (
      !error &&
      (
        result?.qr_id !== qrId ||
        result.inventory_status !== "printed"
      )
    ) {
      const { data: refreshedQr, error: refreshError } =
        await supabase
          .from("qr_codes")
          .select(
            "id, inventory_status, assignment_status",
          )
          .eq("id", qrId)
          .maybeSingle();

      if (
        refreshError ||
        !refreshedQr ||
        refreshedQr.inventory_status !== "printed"
      ) {
        return errorState(
          "The database response could not be verified. Inspect this QR record before retrying.",
          operationKey,
        );
      }
    }

    revalidatePath("/admin");

    return {
      status: "success",
      message:
        `${result?.support_reference ?? "QR"} marked physically printed. ` +
        `Batch status: ${result?.batch_status ?? "check current batch status"}.`,
      nextOperationKey: randomUUID(),
    };
  } catch (error) {
    return errorState(
      error instanceof Error
        ? error.message
        : "The print confirmation outcome could not be confirmed. Inspect the QR record before retrying.",
      operationKey,
    );
  }
}
