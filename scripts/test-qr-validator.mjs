
import assert from "node:assert/strict";
import QRCode from "qrcode";
import { validateQrPng } from "../utils/qr/validate-png.ts";

const payload =
  "https://example.com/q/0123456789ABCDEFGHJKMNPQRS";

console.log("Generating a real 1024 × 1024 QR PNG...");

const pngBuffer = await QRCode.toBuffer(payload, {
  type: "png",
  width: 1024,
  margin: 4,
  errorCorrectionLevel: "H",
});

console.log("PNG generated:", pngBuffer.length, "bytes");

// Test 1: Correct payload must pass.
const correctResult = validateQrPng(pngBuffer, payload);

assert.equal(
  correctResult.valid,
  true,
  `Correct QR payload should pass. Reason: ${
    correctResult.valid ? "" : correctResult.reason
  }`,
);

console.log("PASS 1: Correct QR payload accepted.");

// Test 2: Different expected payload must fail.
const wrongResult = validateQrPng(
  pngBuffer,
  "https://example.com/q/DIFFERENT012345678901234",
);

assert.equal(
  wrongResult.valid,
  false,
  "Incorrect expected payload must be rejected.",
);

console.log("PASS 2: Incorrect expected payload rejected.");

// Test 3: Invalid PNG data must fail.
const invalidResult = validateQrPng(
  Buffer.from("this is not a PNG"),
  payload,
);

assert.equal(
  invalidResult.valid,
  false,
  "Invalid PNG data must be rejected.",
);

console.log("PASS 3: Invalid PNG rejected.");

console.log("\nALL 3 QR VALIDATION TESTS PASSED.");
