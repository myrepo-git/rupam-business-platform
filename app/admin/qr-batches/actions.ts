
"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

export type CreateQrBatchState = {
  status: "idle" | "success" | "error";
  message: string;
  batchId?: string;
  nextOperationKey: string;
};

const CROCKFORD_BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const GENERATOR_VERSION = "rbp-public-id-v1";
const MAX_BATCH_SIZE = 500;

function generatePublicId(): string {
  const bytes = randomBytes(16);
  let encoded = "";

  // 128 random bits become 26 Base32 characters.
  // The first two padding bits are zero, giving a first character of 0–7.
  for (let group = 0; group < 26; group += 1) {
    let value = 0;

    for (let bit = 0; bit < 5; bit += 1) {
      const sourceBit = group * 5 + bit - 2;

      value <<= 1;

      if (sourceBit >= 0 && sourceBit < 128) {
        const byteIndex = Math.floor(sourceBit / 8);
        const bitOffset = 7 - (sourceBit % 8);
        value |= (bytes[byteIndex] >> bitOffset) & 1;
      }
    }

    encoded += CROCKFORD_BASE32[value];
  }

  return encoded;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export async function createQrBatch(
  _previousState: CreateQrBatchState,
  formData: FormData,
): Promise<CreateQrBatchState> {
  const nextOperationKey = randomUUID();

  const operationKey = String(formData.get("operationKey") ?? "");
  const batchCode = String(formData.get("batchCode") ?? "").trim();
  const countValue = String(formData.get("plannedCount") ?? "").trim();
  const plannedCount = Number(countValue);

  if (!isUuid(operationKey)) {
    return {
      status: "error",
      message: "Invalid operation token. Refresh the page and try again.",
      nextOperationKey,
    };
  }

  if (!batchCode || batchCode.length > 80) {
    return {
      status: "error",
      message: "Enter a batch code between 1 and 80 characters.",
      nextOperationKey,
    };
  }

  if (
    !/^\d+$/.test(countValue) ||
    !Number.isSafeInteger(plannedCount) ||
    plannedCount < 1 ||
    plannedCount > MAX_BATCH_SIZE
  ) {
    return {
      status: "error",
      message: `Batch quantity must be a whole number from 1 to ${MAX_BATCH_SIZE}.`,
      nextOperationKey,
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      status: "error",
      message: "Your session has expired. Sign in again.",
      nextOperationKey,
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
      status: "error",
      message: "You are not authorized to create QR batches.",
      nextOperationKey,
    };
  }

  const publicIds = Array.from(
    { length: plannedCount },
    generatePublicId,
  );

  const { data, error } = await supabase.rpc("admin_create_qr_batch", {
    p_operation_key: operationKey,
    p_batch_code: batchCode,
    p_planned_count: plannedCount,
    p_generator_version: GENERATOR_VERSION,
    p_public_ids: publicIds,
  });

  if (error) {
    return {
      status: "error",
      message: `Batch creation failed: ${error.message}`,
      nextOperationKey,
    };
  }

  const result = data as {
    batch_id?: string;
    qr_count?: number;
  } | null;

  if (!result?.batch_id) {
    return {
      status: "error",
      message:
        "The database returned an unexpected result. Check the batch in Supabase before retrying.",
      nextOperationKey,
    };
  }

  revalidatePath("/admin");

  return {
    status: "success",
    message: `Created batch ${batchCode} with ${result.qr_count ?? plannedCount} QR identities. QR artwork has not been generated yet.`,
    batchId: result.batch_id,
    nextOperationKey,
  };
}
