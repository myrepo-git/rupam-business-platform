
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

export async function assignBasicQr(
  _previousState: BasicQrOperationState,
  formData: FormData,
): Promise<BasicQrOperationState> {
  const operationKey = String(
    formData.get("operationKey") ?? "",
  ).trim();

  const qrId = String(
    formData.get("qrId") ?? "",
  ).trim();

  const orderId = String(
    formData.get("orderId") ?? "",
  ).trim();

  const orderItemId = String(
    formData.get("orderItemId") ?? "",
  ).trim();

  const nextOperationKey = randomUUID();

  if (
    !isUuid(operationKey) ||
    !isUuid(qrId) ||
    !isUuid(orderId) ||
    !isUuid(orderItemId)
  ) {
    return {
      status: "error",
      message:
        "Invalid operation or record identifier. Refresh the admin page and try again.",
      nextOperationKey,
    };
  }

  try {
    const supabase = await requireActiveAdmin();

    const { data, error } = await supabase.rpc(
      "admin_assign_basic_qr",
      {
        p_operation_key: operationKey,
        p_qr_id: qrId,
        p_order_id: orderId,
        p_order_item_id: orderItemId,
      },
    );

    if (error) {
      return {
        status: "error",
        message: `Basic QR assignment failed: ${error.message}`,
        nextOperationKey,
      };
    }

    const result = data as {
      qr_id?: string;
      assignment_status?: string;
      product_mode?: string;
    } | null;

    if (
      !result?.qr_id ||
      result.assignment_status !== "assigned" ||
      result.product_mode !== "basic"
    ) {
      return {
        status: "error",
        message:
          "The database returned an unexpected result. Check the QR record in Supabase before retrying.",
        nextOperationKey: operationKey,
      };
    }

    revalidatePath("/admin");

    return {
      status: "success",
      message:
        "Basic QR successfully assigned to the selected order item.",
      nextOperationKey,
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "The assignment outcome could not be confirmed. Retry using the same operation.",
      nextOperationKey: operationKey,
    };
  }
}

export async function activateBasicQr(
  _previousState: BasicQrOperationState,
  formData: FormData,
): Promise<BasicQrOperationState> {
  const operationKey = String(
    formData.get("operationKey") ?? "",
  ).trim();

  const qrId = String(
    formData.get("qrId") ?? "",
  ).trim();

  const googleReviewUrl = String(
    formData.get("googleReviewUrl") ?? "",
  ).trim();

  const manuallyVerified =
    formData.get("manuallyOpenedAndVerified") === "on";

  const nextOperationKey = randomUUID();

  if (
    !isUuid(operationKey) ||
    !isUuid(qrId)
  ) {
    return {
      status: "error",
      message:
        "Invalid operation or QR identifier. Refresh the admin page and try again.",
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

    const { data, error } = await supabase.rpc(
      "admin_activate_basic_qr",
      {
        p_operation_key: operationKey,
        p_qr_id: qrId,
        p_google_review_url: googleReviewUrl,
        p_manually_opened_and_verified: true,
      },
    );

    if (error) {
      return {
        status: "error",
        message: `Basic QR activation failed: ${error.message}`,
        nextOperationKey,
      };
    }

    const result = data as {
      qr_id?: string;
      assignment_status?: string;
      product_mode?: string;
    } | null;

    if (
      !result?.qr_id ||
      result.assignment_status !== "active" ||
      result.product_mode !== "basic"
    ) {
      return {
        status: "error",
        message:
          "The database returned an unexpected result. Check the QR record in Supabase before retrying.",
        nextOperationKey: operationKey,
      };
    }

    revalidatePath("/admin");

    return {
      status: "success",
      message:
        "Basic QR activated successfully. Its destination is now available through the public QR resolver.",
      nextOperationKey,
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "The activation outcome could not be confirmed. Retry using the same operation.",
      nextOperationKey: operationKey,
    };
  }
}
