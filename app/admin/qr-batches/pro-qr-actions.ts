
"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

export type ProQrOperationState = {
  status: "idle" | "success" | "error";
  message: string;
  nextOperationKey: string;
};

type QrBatchReference = {
  id: string;
  batch_id: string;
};

type BatchReference = {
  id: string;
  batch_code: string;
  is_test: boolean;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isTestBatch(batch: BatchReference): boolean {
  return (
    batch.is_test === true ||
    batch.batch_code.toUpperCase().startsWith("RBP-TEST-")
  );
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

async function requireCommercialQrBatch(
  supabase: Awaited<ReturnType<typeof createClient>>,
  qrId: string,
): Promise<void> {
  const { data: qr, error: qrError } = await supabase
    .from("qr_codes")
    .select("id, batch_id")
    .eq("id", qrId)
    .maybeSingle();

  if (qrError || !qr) {
    throw new Error(
      `The selected QR identity could not be found: ${qrError?.message ?? "QR not found"}.`,
    );
  }

  const qrReference = qr as QrBatchReference;

  const { data: batch, error: batchError } = await supabase
    .from("qr_batches")
    .select("id, batch_code, is_test")
    .eq("id", qrReference.batch_id)
    .maybeSingle();

  if (batchError || !batch) {
    throw new Error(
      `The QR production batch could not be found: ${batchError?.message ?? "Batch not found"}.`,
    );
  }

  if (isTestBatch(batch as BatchReference)) {
    throw new Error(
      "Test QR identities cannot be assigned or activated as commercial Pro inventory.",
    );
  }
}

export async function assignProQr(
  _previousState: ProQrOperationState,
  formData: FormData,
): Promise<ProQrOperationState> {
  const operationKey = String(
    formData.get("operationKey") ?? "",
  ).trim();

  const qrId = String(formData.get("qrId") ?? "").trim();

  const businessProfileId = String(
    formData.get("businessProfileId") ?? "",
  ).trim();

  const nextOperationKey = randomUUID();

  if (
    !isUuid(operationKey) ||
    !isUuid(qrId) ||
    !isUuid(businessProfileId)
  ) {
    return {
      status: "error",
      message:
        "Invalid operation or record identifier. Refresh and try again.",
      nextOperationKey,
    };
  }

  try {
    const supabase = await requireActiveAdmin();

    // Additional application-level test-batch protection.
    // The database RPC remains responsible for all transactional
    // inventory, customer, approval and ownership checks.
    await requireCommercialQrBatch(supabase, qrId);

    const { data, error } = await supabase.rpc(
      "admin_assign_pro_qr_direct",
      {
        p_operation_key: operationKey,
        p_qr_id: qrId,
        p_business_profile_id: businessProfileId,
      },
    );

    if (error) {
      return {
        status: "error",
        message: `Pro QR assignment failed: ${error.message}`,
        nextOperationKey,
      };
    }

    const result = data as {
      qr_id?: string;
      business_profile_id?: string;
      assignment_status?: string;
      product_mode?: string;
      support_reference?: string;
    } | null;

    if (
      result?.qr_id !== qrId ||
      result.business_profile_id !== businessProfileId ||
      result.assignment_status !== "assigned" ||
      result.product_mode !== "pro"
    ) {
      return {
        status: "error",
        message:
          "The database returned an unexpected result. Check the QR record before retrying.",
        nextOperationKey: operationKey,
      };
    }

    revalidatePath("/admin");

    return {
      status: "success",
      message: `Pro QR assigned successfully. Support reference: ${
        result.support_reference ?? "not returned"
      }. Activation is still pending.`,
      nextOperationKey: randomUUID(),
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "The assignment outcome could not be confirmed. Check the QR record before retrying.",
      nextOperationKey: operationKey,
    };
  }
}

export async function activateProQr(
  _previousState: ProQrOperationState,
  formData: FormData,
): Promise<ProQrOperationState> {
  const operationKey = String(
    formData.get("operationKey") ?? "",
  ).trim();

  const qrId = String(formData.get("qrId") ?? "").trim();

  const publicPageVerified =
    formData.get("publicPageVerified") === "on";

  const nextOperationKey = randomUUID();

  if (!isUuid(operationKey) || !isUuid(qrId)) {
    return {
      status: "error",
      message:
        "Invalid operation or QR identifier. Refresh and try again.",
      nextOperationKey,
    };
  }

  if (!publicPageVerified) {
    return {
      status: "error",
      message:
        "Confirm that the Pro business page has been reviewed and is ready for activation.",
      nextOperationKey,
    };
  }

  try {
    const supabase = await requireActiveAdmin();

    // Recheck the batch immediately before the atomic activation RPC.
    await requireCommercialQrBatch(supabase, qrId);

    const { data, error } = await supabase.rpc(
      "admin_activate_pro_qr_atomic",
      {
        p_operation_key: operationKey,
        p_qr_id: qrId,
        p_public_page_verified: true,
      },
    );

    if (error) {
      return {
        status: "error",
        message: `Pro QR activation failed: ${error.message}`,
        nextOperationKey,
      };
    }

    const result = data as {
      qr_id?: string;
      assignment_status?: string;
      business_status?: string;
      product_mode?: string;
    } | null;

    if (
      result?.qr_id !== qrId ||
      result.assignment_status !== "active" ||
      result.business_status !== "active" ||
      result.product_mode !== "pro"
    ) {
      return {
        status: "error",
        message:
          "The database returned an unexpected result. Check both the QR and business profile before retrying.",
        nextOperationKey: operationKey,
      };
    }

    revalidatePath("/admin");
    revalidatePath("/dashboard");
    revalidatePath(`/q/${qrId}`);

    return {
      status: "success",
      message:
        "Pro QR and business profile activated successfully.",
      nextOperationKey: randomUUID(),
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "The activation outcome could not be confirmed. Check the QR and business profile before retrying.",
      nextOperationKey: operationKey,
    };
  }
}
