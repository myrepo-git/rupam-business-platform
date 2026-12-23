
"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

export type BasicQrOperationState = {
  status: "idle" | "success" | "error";
  message: string;
  nextOperationKey: string;
};

type BasicQrRecord = {
  id: string;
  batch_id: string;
  inventory_status: string;
  assignment_status: string;
  product_mode: string | null;
  basic_business_name: string | null;
  basic_business_phone: string | null;
  google_review_url: string | null;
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

function errorState(
  message: string,
  operationKey: string = randomUUID(),
): BasicQrOperationState {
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

async function getQrAndBatch(
  supabase: Awaited<ReturnType<typeof createClient>>,
  qrId: string,
): Promise<{
  qr: BasicQrRecord;
  batch: BatchRecord;
}> {
  const { data: qrData, error: qrError } = await supabase
    .from("qr_codes")
    .select(
      "id, batch_id, inventory_status, assignment_status, product_mode, basic_business_name, basic_business_phone, google_review_url",
    )
    .eq("id", qrId)
    .maybeSingle();

  if (qrError || !qrData) {
    throw new Error(
      `Unable to load the selected QR identity: ${qrError?.message ?? "QR not found"}.`,
    );
  }

  const qr = qrData as BasicQrRecord;

  const { data: batchData, error: batchError } = await supabase
    .from("qr_batches")
    .select("id, batch_code, status, hold_level, is_test")
    .eq("id", qr.batch_id)
    .maybeSingle();

  if (batchError || !batchData) {
    throw new Error(
      `Unable to load the QR production batch: ${batchError?.message ?? "Batch not found"}.`,
    );
  }

  return {
    qr,
    batch: batchData as BatchRecord,
  };
}

function assertCommercialBatch(batch: BatchRecord): void {
  if (isTestBatch(batch)) {
    throw new Error(
      "Test QR inventory cannot be sold or managed as commercial stock.",
    );
  }

  if (
    batch.hold_level !== "none" ||
    !["print_approved", "printed", "closed"].includes(batch.status)
  ) {
    throw new Error(
      "The QR batch is held or not eligible for commercial operations.",
    );
  }
}

function assertAvailableForBasicSale(
  qr: BasicQrRecord,
  batch: BatchRecord,
): void {
  assertCommercialBatch(batch);

  if (
    qr.inventory_status !== "printed" ||
    qr.assignment_status !== "unassigned" ||
    qr.product_mode !== null
  ) {
    throw new Error(
      "The selected QR must be physically printed, unassigned and available commercial stock.",
    );
  }
}

async function verifyBasicSaleResult(
  supabase: Awaited<ReturnType<typeof createClient>>,
  qrId: string,
  businessName: string,
  businessPhone: string | null,
  googleReviewUrl: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("qr_codes")
    .select(
      "id, support_reference, inventory_status, assignment_status, product_mode, basic_business_name, basic_business_phone, google_review_url",
    )
    .eq("id", qrId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const matches =
    data.id === qrId &&
    data.inventory_status === "printed" &&
    data.assignment_status === "active" &&
    data.product_mode === "basic" &&
    data.basic_business_name === businessName &&
    data.basic_business_phone === businessPhone &&
    data.google_review_url === googleReviewUrl;

  return matches ? data.support_reference : null;
}

async function verifyBasicStatusResult(
  supabase: Awaited<ReturnType<typeof createClient>>,
  qrId: string,
  expectedStatus: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("qr_codes")
    .select("id, product_mode, inventory_status, assignment_status")
    .eq("id", qrId)
    .maybeSingle();

  return (
    !error &&
    !!data &&
    data.id === qrId &&
    data.product_mode === "basic" &&
    data.inventory_status === "printed" &&
    data.assignment_status === expectedStatus
  );
}

export async function sellBasicQr(
  _previousState: BasicQrOperationState,
  formData: FormData,
): Promise<BasicQrOperationState> {
  const operationKey = String(
    formData.get("operationKey") ?? "",
  ).trim();

  const qrId = String(
    formData.get("qrId") ?? "",
  ).trim();

  const businessName = String(
    formData.get("businessName") ?? "",
  ).trim();

  const businessPhone = String(
    formData.get("businessPhone") ?? "",
  ).trim();

  const googleReviewUrl = String(
    formData.get("googleReviewUrl") ?? "",
  ).trim();

  const manuallyVerified =
    formData.get("manuallyOpenedAndVerified") === "on";

  if (!isUuid(operationKey) || !isUuid(qrId)) {
    return errorState(
      "Invalid operation or QR identifier. Refresh and try again.",
    );
  }

  if (!businessName || businessName.length > 160) {
    return errorState(
      "Business name is required and must be 160 characters or fewer.",
    );
  }

  if (businessPhone.length > 40) {
    return errorState(
      "Phone number must be 40 characters or fewer.",
    );
  }

  if (!googleReviewUrl || googleReviewUrl.length > 2048) {
    return errorState(
      "Enter a valid Google Review destination URL.",
    );
  }

  if (!manuallyVerified) {
    return errorState(
      "Confirm that you manually opened and verified the Google Review destination.",
    );
  }

  const normalizedPhone = businessPhone || null;

  try {
    const supabase = await requireActiveAdmin();

    // Application-level precheck. The database RPC independently
    // repeats the commercial eligibility checks transactionally.
    const { qr, batch } = await getQrAndBatch(
      supabase,
      qrId,
    );

    assertAvailableForBasicSale(qr, batch);

    const { data, error } = await supabase.rpc(
      "admin_sell_basic_qr",
      {
        p_operation_key: operationKey,
        p_qr_id: qrId,
        p_business_name: businessName,
        p_business_phone: normalizedPhone,
        p_google_review_url: googleReviewUrl,
        p_manually_opened_and_verified: true,
      },
    );

    if (error) {
      // An RPC request can have an uncertain client outcome.
      // Check the persisted QR before deciding whether it failed.
      const supportReference = await verifyBasicSaleResult(
        supabase,
        qrId,
        businessName,
        normalizedPhone,
        googleReviewUrl,
      );

      if (supportReference) {
        revalidatePath("/admin");

        return {
          status: "success",
          message:
            `Basic QR sold and activated successfully. Support reference: ${supportReference}.`,
          nextOperationKey: randomUUID(),
        };
      }

      return errorState(
        `Basic QR sale could not be confirmed: ${error.message}. Inspect the QR record before retrying.`,
        operationKey,
      );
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
      const supportReference = await verifyBasicSaleResult(
        supabase,
        qrId,
        businessName,
        normalizedPhone,
        googleReviewUrl,
      );

      if (!supportReference) {
        return errorState(
          "The database response did not match the expected sale. Inspect the QR record before retrying.",
          operationKey,
        );
      }

      revalidatePath("/admin");

      return {
        status: "success",
        message:
          `Basic QR sold and activated successfully. Support reference: ${supportReference}.`,
        nextOperationKey: randomUUID(),
      };
    }

    revalidatePath("/admin");

    return {
      status: "success",
      message:
        `Basic QR sold and activated successfully. Support reference: ${
          result.support_reference ?? "not returned"
        }.`,
      nextOperationKey: randomUUID(),
    };
  } catch (error) {
    return errorState(
      error instanceof Error
        ? error.message
        : "The operation outcome could not be confirmed. Inspect the QR record before retrying.",
      operationKey,
    );
  }
}

export async function setBasicQrStatus(
  _previousState: BasicQrOperationState,
  formData: FormData,
): Promise<BasicQrOperationState> {
  const operationKey = String(
    formData.get("operationKey") ?? "",
  ).trim();

  const qrId = String(
    formData.get("qrId") ?? "",
  ).trim();

  const newStatus = String(
    formData.get("newStatus") ?? "",
  ).trim();

  const reason = String(
    formData.get("reason") ?? "",
  ).trim();

  if (!isUuid(operationKey) || !isUuid(qrId)) {
    return errorState(
      "Invalid operation or QR identifier. Refresh and try again.",
    );
  }

  if (!["active", "paused", "retired"].includes(newStatus)) {
    return errorState("Unsupported Basic QR status.");
  }

  if (!reason || reason.length > 500) {
    return errorState(
      "A reason of 500 characters or fewer is required.",
    );
  }

  try {
    const supabase = await requireActiveAdmin();

    const { qr, batch } = await getQrAndBatch(
      supabase,
      qrId,
    );

    if (
      qr.product_mode !== "basic" ||
      qr.inventory_status !== "printed"
    ) {
      throw new Error(
        "The selected identity is not a printed Basic QR.",
      );
    }

    if (isTestBatch(batch)) {
      throw new Error(
        "A test QR identity cannot be managed as a commercial Basic QR.",
      );
    }

    if (newStatus === "active") {
      assertCommercialBatch(batch);

      if (qr.assignment_status !== "paused") {
        throw new Error(
          "Only a paused Basic QR can be resumed.",
        );
      }
    } else if (newStatus === "paused") {
      if (qr.assignment_status !== "active") {
        throw new Error(
          "Only an active Basic QR can be paused.",
        );
      }
    } else if (
      !["assigned", "active", "paused"].includes(
        qr.assignment_status,
      )
    ) {
      throw new Error(
        "Only an assigned, active or paused Basic QR can be retired.",
      );
    }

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
      const verified = await verifyBasicStatusResult(
        supabase,
        qrId,
        newStatus,
      );

      if (verified) {
        revalidatePath("/admin");

        return {
          status: "success",
          message: `Basic QR status updated to ${newStatus}.`,
          nextOperationKey: randomUUID(),
        };
      }

      return errorState(
        `Basic QR status update could not be confirmed: ${error.message}. Inspect the QR record before retrying.`,
        operationKey,
      );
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
      const verified = await verifyBasicStatusResult(
        supabase,
        qrId,
        newStatus,
      );

      if (!verified) {
        return errorState(
          "The database response did not match the expected status. Inspect the QR record before retrying.",
          operationKey,
        );
      }
    }

    revalidatePath("/admin");

    return {
      status: "success",
      message: `Basic QR status updated to ${newStatus}.`,
      nextOperationKey: randomUUID(),
    };
  } catch (error) {
    return errorState(
      error instanceof Error
        ? error.message
        : "The operation outcome could not be confirmed. Inspect the QR record before retrying.",
      operationKey,
    );
  }
}
