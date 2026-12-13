
"use client";

import { useActionState } from "react";
import {
  createQrBatch,
  type CreateQrBatchState,
} from "./actions";

const initialState: CreateQrBatchState = {
  status: "idle",
  message: "",
  nextOperationKey: "",
};

export default function CreateQrBatchForm({
  initialOperationKey,
}: {
  initialOperationKey: string;
}) {
  const [state, formAction, isPending] = useActionState(createQrBatch, {
    ...initialState,
    nextOperationKey: initialOperationKey,
  });

  return (
    <form action={formAction} className="mt-5 grid gap-4 sm:grid-cols-2">
      <input
        type="hidden"
        name="operationKey"
        value={state.nextOperationKey}
        readOnly
      />

      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Batch code</span>
        <input
          name="batchCode"
          required
          maxLength={80}
          placeholder="e.g. RBP-QR-2026-001"
          className="min-h-11 rounded-lg border border-gray-300 bg-white px-3 text-gray-950 outline-none focus:border-gray-700"
        />
      </label>

      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Number of QR identities</span>
        <input
          name="plannedCount"
          type="number"
          min={1}
          max={500}
          step={1}
          required
          placeholder="e.g. 100"
          className="min-h-11 rounded-lg border border-gray-300 bg-white px-3 text-gray-950 outline-none focus:border-gray-700"
        />
        <span className="text-xs text-gray-500">
          Maximum 500 per batch.
        </span>
      </label>

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={isPending}
          className="min-h-11 rounded-lg bg-gray-950 px-5 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Creating batch…" : "Create QR batch"}
        </button>
      </div>

      {state.message ? (
        <div
          role="status"
          aria-live="polite"
          className={`sm:col-span-2 rounded-lg border p-4 text-sm ${
            state.status === "success"
              ? "border-green-300 bg-green-50 text-green-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <p>{state.message}</p>

          {state.batchId ? (
            <p className="mt-2 break-all font-mono text-xs">
              Batch ID: {state.batchId}
            </p>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
