
import {
  binarize,
  Decoder,
  Detector,
  grayscale,
} from "@nuintun/qrcode";
import { PNG } from "pngjs";

/**
 * Independently decodes a generated PNG and verifies its exact payload.
 * Runs server-side during QR artwork generation.
 */
export function validateQrPng(
  pngBuffer: Buffer,
  expectedContent: string,
): { valid: true } | { valid: false; reason: string } {
  if (pngBuffer.length === 0) {
    return { valid: false, reason: "PNG file is empty." };
  }

  if (!expectedContent) {
    return {
      valid: false,
      reason: "Expected QR content is empty.",
    };
  }

  let image: PNG;

  try {
    image = PNG.sync.read(pngBuffer);
  } catch {
    return {
      valid: false,
      reason: "PNG file could not be decoded.",
    };
  }

  if (image.width !== 1024 || image.height !== 1024) {
    return {
      valid: false,
      reason: "PNG dimensions do not match the required 1024 × 1024.",
    };
  }

  try {
    const imageData: ImageData = {
      data: new Uint8ClampedArray(image.data),
      width: image.width,
      height: image.height,
      colorSpace: "srgb",
    };

    const luminances = grayscale(imageData);
    const matrix = binarize(
      luminances,
      image.width,
      image.height,
    );

    const detector = new Detector();
    const decoder = new Decoder();

    const candidates = detector.detect(matrix);
    let candidate = candidates.next();

    while (!candidate.done) {
      try {
        const decoded = decoder.decode(candidate.value.matrix);

        if (decoded.content === expectedContent) {
          return { valid: true };
        }
      } catch {
        // Reject this candidate and continue searching.
      }

      // false rejects the current candidate.
      // The detector can then examine another candidate.
      candidate = candidates.next(false);
    }

    return {
      valid: false,
      reason: "No QR code decoded to the exact expected destination.",
    };
  } catch {
    return {
      valid: false,
      reason: "Independent QR image verification failed.",
    };
  }
}
