"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

export type IndividualPrintState = {
  status: "idle" | "success" | "error";
  message: string;
  nextOperationKey: string;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export async function markIndividualQrPrinted(
  previousState: IndividualPrintState,
  formData: FormData,
): Promise<IndividualPrintState> {
  const operationKey = String(
    formData.get("operationKey") ?? "",
  ).trim();

  const qrId = String(formData.get("qrId") ?? "").trim();

  const confirmed =
    formData.get("physicalPrintConfirmed") === "on";

  if (!isUuid(operationKey) || !isUuid(qrId)) {
    return {
      status: "error",
      message: "Invalid QR or operation identifier. Refresh and retry.",
      nextOperationKey: randomUUID(),
    };
  }

  if (!confirmed) {
    return {
      status: "error",
      message: "Confirm that this exact physical QR stand has been printed.",
      nextOperationKey: operationKey,
    };
  }

  try {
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

    const { data: qr, error: qrError } = await supabase
      .from("qr_codes")
      .select(
        "id, batch_id, inventory_status, assignment_status, asset_path, asset_sha256",
      )
      .eq("id", qrId)
      .maybeSingle();

    if (qrError || !qr) {
      throw new Error("The selected QR identity could not be found.");
    }

    const { data: batch, error: batchError } = await supabase
      .from("qr_batches")
      .select("id, batch_code, status, hold_level, is_test")
      .eq("id", qr.batch_id)
      .maybeSingle();

    if (batchError || !batch) {
      throw new Error("The QR production batch could not be found.");
    }

    if (
      batch.is_test ||
      batch.batch_code.toUpperCase().startsWith("RBP-TEST-")
    ) {
      throw new Error("Test inventory cannot enter commercial printing.");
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
      qr.assignment_status !== "unassigned" ||
      !qr.asset_path ||
      !qr.asset_sha256
    ) {
      throw new Error(
        "This QR must be print-ready, asset-verified and unassigned.",
      );
    }

    const { data, error } = await supabase.rpc(
      "admin_mark_qr_printed",
      {
        p_operation_key: operationKey,
        p_qr_id: qrId,
        p_external_print_confirmed: true,
      },
    );

    if (error) {
      throw new Error(error.message);
    }

    const result = data as {
      qr_id?: string;
      support_reference?: string;
      inventory_status?: string;
      batch_status?: string;
    } | null;

    if (
      result?.qr_id !== qrId ||
      result.inventory_status !== "printed"
    ) {
      return {
        status: "error",
        message:
          "The database response could not be verified. Inspect this QR record before retrying.",
        nextOperationKey: operationKey,
      };
    }

    revalidatePath("/admin");

    return {
      status: "success",
      message:
        `${result.support_reference ?? "QR"} marked physically printed. ` +
        `Batch status: ${result.batch_status ?? "unchanged"}.`,
      nextOperationKey: randomUUID(),
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "The print confirmation outcome could not be confirmed. Inspect the QR record before retrying.",
      nextOperationKey: operationKey,
    };
  }
}