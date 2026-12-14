
"use client";

import { useActionState } from "react";
import {
  generateQrArtwork,
  type GenerateQrArtworkState,
} from "./artwork-actions";

type QrBatchOption = {
  id: string;
  batch_code: string;
  planned_count: number;
};

const initialState: GenerateQrArtworkState = {
  status: "idle",
  message: "",
  generated: 0,
  previews: [],
};

export default function QrArtworkForm({
  batches,
}: {
  batches: QrBatchOption[];
}) {
  const [state, formAction, pending] = useActionState(
    generateQrArtwork,
    initialState,
  );

  const testBatches = batches.filter((batch) =>
    batch.batch_code.startsWith("RBP-TEST-"),
  );

  return (
    <div className="mt-5">
      {testBatches.length === 0 ? (
        <div className="rounded-lg border border-dashed p-5">
          <p className="font-medium">No eligible test batches</p>
          <p className="mt-1 text-sm text-gray-600">
            A batch beginning with RBP-TEST- is required for preview
            generation.
          </p>
        </div>
      ) : (
        <form action={formAction} className="space-y-4">
          <div>
            <label
              htmlFor="artworkBatchId"
              className="mb-2 block text-sm font-medium"
            >
              Select test QR batch
            </label>

            <select
              id="artworkBatchId"
              name="batchId"
              required
              defaultValue=""
              disabled={pending}
              className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"
            >
              <option value="" disabled>
                Choose a test batch
              </option>

              {testBatches.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.batch_code} · {batch.planned_count} planned QR codes
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">Temporary local preview</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Only test batches are accepted.</li>
              <li>Maximum two QR codes per request.</li>
              <li>SVG artwork previews are generated temporarily.</li>
              <li>No Storage uploads or database updates occur.</li>
              <li>QR destination begins with http://localhost:3000.</li>
              <li>
                These files are for testing only. Do not print or distribute
                them.
              </li>
            </ul>
          </div>

          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-black px-5 py-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Generating previews..." : "Generate test previews"}
          </button>
        </form>
      )}

      {state.status !== "idle" && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-5 rounded-lg border p-4 ${
            state.status === "success"
              ? "border-green-300 bg-green-50 text-green-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <p className="font-medium">
            {state.status === "success"
              ? "Preview generation completed"
              : "Preview generation failed"}
          </p>
          <p className="mt-2 break-words text-sm">{state.message}</p>
        </div>
      )}

      {state.previews.length > 0 && (
        <div className="mt-6 space-y-5">
          <h3 className="text-lg font-semibold">
            Generated QR artwork previews
          </h3>

          {state.previews.map((preview) => (
            <div
              key={preview.publicId}
              className="rounded-xl border p-4"
            >
              <div className="space-y-1">
                <p className="break-all text-sm font-medium">
                  Public ID: {preview.publicId}
                </p>

                <p className="text-sm font-medium text-gray-700">
                  Support reference: {preview.supportReference}
                </p>

                <p className="mt-2 break-all text-xs text-gray-600">
                  Encoded destination: {preview.destination}
                </p>
              </div>

              <div className="mt-4 flex justify-center rounded-lg bg-gray-100 p-3">
                {/* Generated SVG artwork is returned by our server action. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={preview.dataUrl}
                  alt={`Test QR artwork ${preview.publicId}`}
                  width={600}
                  height={760}
                  className="h-auto w-full max-w-[420px]"
                />
              </div>

              <a
                href={preview.dataUrl}
                download={`TEST-${preview.publicId}.svg`}
                className="mt-4 inline-flex rounded-lg border px-4 py-2 text-sm font-medium"
              >
                Download test SVG artwork
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
