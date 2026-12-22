
"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

export type ProQrOperationState = {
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
