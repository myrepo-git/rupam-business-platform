
"use server";

import QRCode from "qrcode";
import { createClient } from "@/utils/supabase/server";

const PREVIEW_BASE_URL = "http://localhost:3000";
const MAX_PREVIEW_COUNT = 2;

export type QrArtworkPreview = {
  publicId: string;
  destination: string;
  dataUrl: string;
};

export type GenerateQrArtworkState = {
  status: "idle" | "success" | "error";
  message: string;
  generated: number;
  previews: QrArtworkPreview[];
};

const initialError = (message: string): GenerateQrArtworkState => ({
  status: "error",
  message,
  generated: 0,
  previews: [],
});

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isValidPublicId(value: string): boolean {
  return /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
}

export async function generateQrArtwork(
  _previousState: GenerateQrArtworkState,
  formData: FormData,
): Promise<GenerateQrArtworkState> {
  const batchId = String(formData.get("batchId") ?? "").trim();

  if (!isUuid(batchId)) {
    return initialError("Select a valid QR batch.");
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return initialError("Your session has expired. Sign in again.");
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
    return initialError("You are not authorized to generate QR previews.");
  }

  const { data: batch, error: batchError } = await supabase
    .from("qr_batches")
    .select("id, batch_code, status, hold_level")
    .eq("id", batchId)
    .maybeSingle();

  if (batchError || !batch) {
    return initialError("The selected QR batch could not be found.");
  }

  // Preview generation is restricted to explicitly named test batches.
  if (!batch.batch_code.startsWith("RBP-TEST-")) {
    return initialError(
      "Only test batches beginning with RBP-TEST- can generate previews.",
    );
  }

  if (batch.status !== "generated" || batch.hold_level !== "none") {
    return initialError(
      "The test batch must have generated status and no inventory or security hold.",
    );
  }

  const { data: qrCodes, error: qrError } = await supabase
    .from("qr_codes")
    .select(
      "id, public_id, inventory_status, assignment_status, asset_path, asset_sha256",
    )
    .eq("batch_id", batchId)
    .eq("inventory_status", "generated")
    .eq("assignment_status", "unassigned")
    .is("asset_path", null)
    .is("asset_sha256", null)
    .order("created_at", { ascending: true })
    .limit(MAX_PREVIEW_COUNT);

  if (qrError) {
    return initialError(`Unable to read QR inventory: ${qrError.message}`);
  }

  if (!qrCodes || qrCodes.length === 0) {
    return initialError("No eligible test QR identities were found.");
  }

  const previews: QrArtworkPreview[] = [];

  for (const qr of qrCodes) {
    if (!isValidPublicId(qr.public_id)) {
      return initialError("A test QR record contains an invalid public ID.");
    }

    const destination = `${PREVIEW_BASE_URL}/q/${qr.public_id}`;

    try {
      const dataUrl = await QRCode.toDataURL(destination, {
        errorCorrectionLevel: "Q",
        margin: 4,
        width: 1024,
        color: {
          dark: "#000000",
          light: "#FFFFFF",
        },
      });

      previews.push({
        publicId: qr.public_id,
        destination,
        dataUrl,
      });
    } catch {
      return initialError(
        `QR PNG generation failed for ${qr.public_id}.`,
      );
    }
  }

  return {
    status: "success",
    message:
      `Generated ${previews.length} temporary preview(s). ` +
      "Nothing was uploaded and no database records were changed.",
    generated: previews.length,
    previews,
  };
}
