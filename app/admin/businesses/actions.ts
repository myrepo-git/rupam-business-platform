
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

type BusinessStatus = "active" | "paused" | "retired";

type UpdateResult = {
  success: boolean;
  message: string;
};

export async function setBusinessStatus(input: {
  businessProfileId: string;
  newStatus: BusinessStatus;
  reason: string;
  operationKey: string;
}): Promise<UpdateResult> {
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (!uuidPattern.test(input.businessProfileId)) {
    return { success: false, message: "Invalid business profile ID." };
  }

  if (!uuidPattern.test(input.operationKey)) {
    return { success: false, message: "Invalid operation key." };
  }

  if (!["active", "paused", "retired"].includes(input.newStatus)) {
    return { success: false, message: "Unsupported status." };
  }

  const reason = input.reason.trim();

  if (
    (input.newStatus === "paused" || input.newStatus === "retired") &&
    !reason
  ) {
    return {
      success: false,
      message: "A reason is required for this action.",
    };
  }

  if (reason.length > 500) {
    return {
      success: false,
      message: "The reason must be 500 characters or fewer.",
    };
  }

  // Activation remains unavailable until public-page readiness is implemented.
  if (input.newStatus === "active") {
    return {
      success: false,
      message: "Activation is not available until public-page readiness is verified.",
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      message: "Your session has expired. Please sign in again.",
    };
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
    return {
      success: false,
      message: "You are not authorized to perform this operation.",
    };
  }

  const { error } = await supabase.rpc("admin_set_business_status", {
    p_operation_key: input.operationKey,
    p_business_profile_id: input.businessProfileId,
    p_new_status: input.newStatus,
    p_public_page_verified: false,
    p_reason: reason || null,
  });

  if (error) {
    return {
      success: false,
      message: error.message,
    };
  }

  revalidatePath("/admin/businesses");
  revalidatePath("/admin");

  return {
    success: true,
    message: `Business status updated to ${input.newStatus}.`,
  };
}
