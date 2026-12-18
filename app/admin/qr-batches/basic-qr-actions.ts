"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

export type BasicQrOperationState = {
  status: "idle" | "success" | "error";
  message: string;
  nextOperationKey: string;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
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

export async function sellBasicQr(
  _previousState: BasicQrOperationState,
  formData: FormData,
): Promise<BasicQrOperationState> {
  const operationKey = String(formData.get("operationKey") ?? "").trim();
  const qrId = String(formData.get("qrId") ?? "").trim();
  const businessName = String(formData.get("businessName") ?? "").trim();
  const businessPhone =
    String(formData.get("businessPhone") ?? "").trim();
  const googleReviewUrl = String(
    formData.get("googleReviewUrl") ?? "",
  ).trim();
  const manuallyVerified =
    formData.get("manuallyOpenedAndVerified") === "on";

  const nextOperationKey = randomUUID();

  if (!isUuid(operationKey) || !isUuid(qrId)) {
    return {
      status: "error",
      message: "Invalid operation or QR identifier. Refresh and try again.",
      nextOperationKey,
    };
  }

  if (!businessName || businessName.length > 160) {
    return {
      status: "error",
      message: "Business name is required and must be 160 characters or fewer.",
      nextOperationKey,
    };
  }

  if (businessPhone.length > 40) {
    return {
      status: "error",
      message: "Phone number must be 40 characters or fewer.",
      nextOperationKey,
    };
  }

  if (!googleReviewUrl || googleReviewUrl.length > 2048) {
    return {
      status: "error",
      message: "Enter a valid Google Review destination URL.",
      nextOperationKey,
    };
  }

  if (!manuallyVerified) {
    return {
      status: "error",
      message:
        "Confirm that you manually opened and verified the Google Review destination.",
      nextOperationKey,
    };
  }

  try {
    const supabase = await requireActiveAdmin();

    const { data, error } = await supabase.rpc("admin_sell_basic_qr", {
      p_operation_key: operationKey,
      p_qr_id: qrId,
      p_business_name: businessName,
      p_business_phone: businessPhone || null,
      p_google_review_url: googleReviewUrl,
      p_manually_opened_and_verified: true,
    });

    if (error) {
      return {
        status: "error",
        message: `Basic QR sale failed: ${error.message}`,
        nextOperationKey,
      };
    }

    const result = data as {
      qr_id?: string;
      support_reference?: string;
      business_name?: string;
      product_mode?: string;
      assignment_status?: string;
    } | null;

    if (
      result?.qr_id !== qrId ||
      result.product_mode !== "basic" ||
      result.assignment_status !== "active"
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
      message: `Basic QR sold and activated successfully. Support reference: ${
        result.support_reference ?? "not returned"
      }.`,
      nextOperationKey: randomUUID(),
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "The operation outcome could not be confirmed. Retry using the same operation key.",
      nextOperationKey: operationKey,
    };
  }
}

export async function setBasicQrStatus(
  _previousState: BasicQrOperationState,
  formData: FormData,
): Promise<BasicQrOperationState> {
  const operationKey = String(formData.get("operationKey") ?? "").trim();
  const qrId = String(formData.get("qrId") ?? "").trim();
  const newStatus = String(formData.get("newStatus") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();

  const nextOperationKey = randomUUID();

  if (!isUuid(operationKey) || !isUuid(qrId)) {
    return {
      status: "error",
      message: "Invalid operation or QR identifier. Refresh and try again.",
      nextOperationKey,
    };
  }

  if (!["active", "paused", "retired"].includes(newStatus)) {
    return {
      status: "error",
      message: "Unsupported Basic QR status.",
      nextOperationKey,
    };
  }

  if (!reason || reason.length > 500) {
    return {
      status: "error",
      message: "A reason of 500 characters or fewer is required.",
      nextOperationKey,
    };
  }

  try {
    const supabase = await requireActiveAdmin();

    const { data, error } = await supabase.rpc(
      "admin_set_basic_qr_status",
      {
        p_operation_key: operationKey,
        p_qr_id: qrId,
        p_new_status: newStatus,
        p_reason: reason,
      },
    );

    if (error) {
      return {
        status: "error",
        message: `Basic QR status update failed: ${error.message}`,
        nextOperationKey,
      };
    }

    const result = data as {
      qr_id?: string;
      product_mode?: string;
      assignment_status?: string;
    } | null;

    if (
      result?.qr_id !== qrId ||
      result.product_mode !== "basic" ||
      result.assignment_status !== newStatus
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
      message: `Basic QR status updated to ${newStatus}.`,
      nextOperationKey: randomUUID(),
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "The operation outcome could not be confirmed. Retry using the same operation key.",
      nextOperationKey: operationKey,
    };
  }
}