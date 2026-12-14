
"use server";

import QRCode from "qrcode";
import { createClient } from "@/utils/supabase/server";

const PREVIEW_BASE_URL = "http://localhost:3000";
const MAX_PREVIEW_COUNT = 2;

export type QrArtworkPreview = {
  publicId: string;
  supportReference: string;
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

function isValidSupportReference(value: string): boolean {
  return /^QR-[0-9A-F]{10}$/.test(value);
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => {
    const entities: Record<string, string> = {
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;",
      '"': "&quot;",
      "'": "&apos;",
    };

    return entities[character];
  });
}

function createArtworkSvg(
  qrPngDataUrl: string,
  publicId: string,
  supportReference: string,
): string {
  const safePublicId = escapeXml(publicId);
  const safeReference = escapeXml(supportReference);

  return `
<svg xmlns="http://www.w3.org/2000/svg"
     xmlns:xlink="http://www.w3.org/1999/xlink"
     width="600"
     height="760"
     viewBox="0 0 600 760">

  <rect width="600" height="760" fill="#ffffff"/>

  <rect x="18" y="18" width="564" height="724"
        rx="24" fill="none"
        stroke="#171717" stroke-width="3"/>

  <text x="300" y="82"
        text-anchor="middle"
        font-family="Arial, Helvetica, sans-serif"
        font-size="29"
        font-weight="700"
        fill="#171717">
    SCAN ME
  </text>

  <text x="300" y="119"
        text-anchor="middle"
        font-family="Arial, Helvetica, sans-serif"
        font-size="17"
        fill="#555555">
    Your business, one scan away
  </text>

  <rect x="95" y="155" width="410" height="410"
        rx="12" fill="#ffffff"
        stroke="#e5e5e5" stroke-width="2"/>

  <image x="115" y="175"
         width="370" height="370"
         preserveAspectRatio="xMidYMid meet"
         href="${qrPngDataUrl}"
         xlink:href="${qrPngDataUrl}"/>

  <text x="300" y="615"
        text-anchor="middle"
        font-family="Arial, Helvetica, sans-serif"
        font-size="15"
        fill="#666666">
    SUPPORT REFERENCE
  </text>

  <text x="300" y="657"
        text-anchor="middle"
        font-family="Arial, Helvetica, sans-serif"
        font-size="30"
        font-weight="700"
        letter-spacing="2"
        fill="#171717">
    ${safeReference}
  </text>

  <line x1="100" y1="682" x2="500" y2="682"
        stroke="#e5e5e5" stroke-width="2"/>

  <text x="300" y="713"
        text-anchor="middle"
        font-family="Arial, Helvetica, sans-serif"
        font-size="12"
        fill="#777777">
    RUPAM BARMAN | PUBLIC QR ID: ${safePublicId}
  </text>
</svg>`.trim();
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
      "id, public_id, support_reference, inventory_status, assignment_status, asset_path, asset_sha256",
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

    if (!isValidSupportReference(qr.support_reference)) {
      return initialError(
        `Invalid support reference found for ${qr.public_id}.`,
      );
    }

    const destination = `${PREVIEW_BASE_URL}/q/${qr.public_id}`;

    try {
      const qrPngDataUrl = await QRCode.toDataURL(destination, {
        errorCorrectionLevel: "Q",
        margin: 4,
        width: 1024,
        color: {
          dark: "#000000",
          light: "#FFFFFF",
        },
      });

      const artworkSvg = createArtworkSvg(
        qrPngDataUrl,
        qr.public_id,
        qr.support_reference,
      );

      const dataUrl = `data:image/svg+xml;base64,${Buffer.from(
        artworkSvg,
        "utf8",
      ).toString("base64")}`;

      previews.push({
        publicId: qr.public_id,
        supportReference: qr.support_reference,
        destination,
        dataUrl,
      });
    } catch {
      return initialError(
        `QR artwork generation failed for ${qr.public_id}.`,
      );
    }
  }

  return {
    status: "success",
    message:
      `Generated ${previews.length} temporary artwork preview(s). ` +
      "No Storage uploads or database changes were made.",
    generated: previews.length,
    previews,
  };
}
