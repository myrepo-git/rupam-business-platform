
"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  generateQrArtwork,
  type GenerateQrArtworkState,
} from "./artwork-actions";
import {
  generateProductionQrChunk,
  type ProductionArtworkState,
} from "./production-actions";

type QrBatchOption = {
  id: string;
  batch_code: string;
  planned_count: number;
};

const initialTestState: GenerateQrArtworkState = {
  status: "idle",
  message: "",
  generated: 0,
  previews: [],
};

const initialProductionState: ProductionArtworkState = {
  status: "idle",
  message: "",
  batchId: "",
  processed: 0,
  total: 0,
  remaining: 0,
};

function ResultMessage({
  status,
  message,
}: {
  status: "idle" | "success" | "error";
  message: string;
}) {
  if (status === "idle" || !message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mt-4 rounded-lg border p-4 ${
        status === "success"
          ? "border-green-300 bg-green-50 text-green-900"
          : "border-red-300 bg-red-50 text-red-900"
      }`}
    >
      <p className="font-medium">
        {status === "success" ? "Operation completed" : "Operation failed"}
      </p>
      <p className="mt-2 break-words text-sm">{message}</p>
    </div>
  );
}

export default function QrArtworkForm({
  batches,
}: {
  batches: QrBatchOption[];
}) {
  const [testState, testFormAction, testPending] = useActionState(
    generateQrArtwork,
    initialTestState,
  );

  const [
    productionState,
    productionFormAction,
    productionPending,
  ] = useActionState(
    generateProductionQrChunk,
    initialProductionState,
  );

  const testBatches = batches.filter((batch) =>
    batch.batch_code.startsWith("RBP-TEST-"),
  );

  const productionBatches = batches.filter(
    (batch) => !batch.batch_code.startsWith("RBP-TEST-"),
  );

  const [selectedProductionBatch, setSelectedProductionBatch] =
    useState("");

  const showingCurrentProductionResult =
    productionState.batchId !== "" &&
    productionState.batchId === selectedProductionBatch;

  const productionComplete =
    showingCurrentProductionResult &&
    productionState.status === "success" &&
    productionState.remaining === 0;

  return (
    <div className="mt-6 space-y-8">
      {/* Production QR generation */}
      <section className="rounded-xl border border-blue-200 p-5">
        <div>
          <h3 className="text-lg font-semibold">
            Production QR asset generation
          </h3>
          <p className="mt-1 text-sm text-gray-600">
            Generate permanent QR PNG files for real business inventory.
            Each run processes up to five QR codes.
          </p>
        </div>

        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Production safeguards</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Test batches cannot enter this workflow.</li>
            <li>
              The final public HTTPS origin must be configured as
              QR_PUBLIC_BASE_URL on the server.
            </li>
            <li>
              Every generated PNG is independently decoded and verified.
            </li>
            <li>
              Assets and the CSV manifest are stored in private Supabase
              Storage.
            </li>
            <li>
              Generation does not approve printing or change the batch
              production status.
            </li>
          </ul>
        </div>

        {productionBatches.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed p-4">
            <p className="font-medium">
              No eligible production batches
            </p>
            <p className="mt-1 text-sm text-gray-600">
              Create a non-test QR batch first. It must be in generated
              status with no active hold.
            </p>
          </div>
        ) : (
          <form action={productionFormAction} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="productionBatchId"
                className="mb-2 block text-sm font-medium"
              >
                Select production QR batch
              </label>

              <select
                id="productionBatchId"
                name="batchId"
                required
                value={selectedProductionBatch}
                onChange={(event) =>
                  setSelectedProductionBatch(event.target.value)
                }
                disabled={productionPending}
                className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"
              >
                <option value="" disabled>
                  Choose a production batch
                </option>

                {productionBatches.map((batch) => (
                  <option key={batch.id} value={batch.id}>
                    {batch.batch_code} · {batch.planned_count} planned QR
                    codes
                  </option>
                ))}
              </select>
            </div>

            {showingCurrentProductionResult ? (
              <div className="rounded-lg bg-gray-50 p-4">
                <p className="text-sm font-medium">
                  Generation progress
                </p>

                <div className="mt-3 grid grid-cols-3 gap-3 text-center">
                  <div>
                    <p className="text-xs text-gray-500">Processed</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">
                      {productionState.processed}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-500">Total</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">
                      {productionState.total}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-500">Remaining</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">
                      {productionState.remaining}
                    </p>
                  </div>
                </div>

                {productionState.total > 0 ? (
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-200">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{
                        width: `${
                          Math.min(
                            100,
                            (productionState.processed /
                              productionState.total) *
                              100,
                          )
                        }%`,
                      }}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={
                productionPending ||
                !selectedProductionBatch ||
                productionComplete
              }
              className="min-h-11 rounded-lg bg-black px-5 py-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {productionPending
                ? "Generating and verifying..."
                : productionComplete
                  ? "Generation completed"
                  : showingCurrentProductionResult &&
                      productionState.status === "success" &&
                      productionState.remaining > 0
                    ? "Generate next 5 QR assets"
                    : "Start production generation"}
            </button>
          </form>
        )}

        {showingCurrentProductionResult ? (
          <>
            <ResultMessage
              status={productionState.status}
              message={productionState.message}
            />

            {productionState.manifestPath ? (
              <div className="mt-4 rounded-lg border p-4">
                <p className="font-semibold text-sm">
                  Private CSV manifest
                </p>

                <p className="mt-2 break-all text-xs text-gray-600">
                  Storage path: {productionState.manifestPath}
                </p>

                {productionState.manifestSha256 ? (
                  <p className="mt-2 break-all text-xs text-gray-600">
                    SHA-256: {productionState.manifestSha256}
                  </p>
                ) : null}

                <p className="mt-3 text-sm text-gray-600">
                  To download the verified CSV manifest and individual QR PNG
                  files, open QR stock lookup and search using this batch code.
                </p>

                <Link
                  href="/admin/qr-stock"
                  className="mt-3 inline-flex rounded-lg bg-black px-4 py-2 text-sm font-medium text-white"
                >
                  Open QR stock lookup
                </Link>
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      {/* Existing test preview workflow */}
      <section className="rounded-xl border p-5">
        <div>
          <h3 className="text-lg font-semibold">
            Test QR artwork preview
          </h3>
          <p className="mt-1 text-sm text-gray-600">
            This separate workflow remains temporary and does not modify
            production inventory.
          </p>
        </div>

        {testBatches.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed p-4">
            <p className="font-medium">No eligible test batches</p>
            <p className="mt-1 text-sm text-gray-600">
              A batch beginning with RBP-TEST- is required for preview
              generation.
            </p>
          </div>
        ) : (
          <form action={testFormAction} className="mt-4 space-y-4">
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
                disabled={testPending}
                className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"
              >
                <option value="" disabled>
                  Choose a test batch
                </option>

                {testBatches.map((batch) => (
                  <option key={batch.id} value={batch.id}>
                    {batch.batch_code} · {batch.planned_count} planned QR
                    codes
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
                <li>Never print or distribute these preview files.</li>
              </ul>
            </div>

            <button
              type="submit"
              disabled={testPending}
              className="min-h-11 rounded-lg bg-black px-5 py-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {testPending
                ? "Generating previews..."
                : "Generate test previews"}
            </button>
          </form>
        )}

        <ResultMessage
          status={testState.status}
          message={testState.message}
        />

        {testState.previews.length > 0 ? (
          <div className="mt-6 space-y-5">
            <h4 className="text-lg font-semibold">
              Generated QR artwork previews
            </h4>

            {testState.previews.map((preview) => (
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
        ) : null}
      </section>
    </div>
  );
}
