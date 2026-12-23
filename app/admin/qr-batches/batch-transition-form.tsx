
"use client";

import { useActionState, useState } from "react";
import {
  transitionQrBatch,
  type BatchTransitionState,
} from "./batch-actions";

type BatchActionOption = {
  value: string;
  label: string;
};

const initialState: BatchTransitionState = {
  status: "idle",
  message: "",
};

export default function QrBatchTransitionForm({
  batchId,
  operationKey,
  options,
}: {
  batchId: string;
  operationKey: string;
  options: BatchActionOption[];
}) {
  const [state, formAction, pending] = useActionState(
    transitionQrBatch,
    initialState,
  );

  const [action, setAction] = useState(
    options[0]?.value ?? "",
  );

  if (options.length === 0) {
    return (
      <p className="mt-4 text-sm text-gray-500">
        No further batch transition is available.
      </p>
    );
  }

  return (
    <form
      action={formAction}
      className="mt-4 space-y-3 border-t pt-4"
    >
      <input type="hidden" name="batchId" value={batchId} />

      <input
        type="hidden"
        name="operationKey"
        value={operationKey}
      />

      <label className="grid gap-1 text-sm">
        <span className="font-medium">Batch action</span>

        <select
          name="action"
          value={action}
          onChange={(event) => setAction(event.target.value)}
          disabled={pending}
          className="rounded-lg border bg-transparent px-3 py-2.5"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {(action === "quality_check" ||
        action === "mark_printed") && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="externalChecksConfirmed"
            required
            disabled={pending}
            className="mt-1"
          />

          <span>
            {action === "quality_check"
              ? "I confirm that I have downloaded and reviewed the generated QR PNG files and CSV manifest, scanned a sample QR using a separate phone or device, and verified that it opens the intended production URL: https://rupambarman.com/q/{public_id}."
              : "I confirm the approved batch has been physically printed and checked."}
          </span>
        </label>
      )}

      {[
        "set_inventory_hold",
        "set_security_hold",
        "release_hold",
      ].includes(action) && (
        <label className="grid gap-1 text-sm">
          <span className="font-medium">
            Reason (required)
          </span>

          <textarea
            name="reason"
            required
            maxLength={1000}
            rows={2}
            disabled={pending}
            className="rounded-lg border bg-transparent px-3 py-2.5"
            placeholder="Record why this hold is being applied or released."
          />
        </label>
      )}

      <button
        type="submit"
        disabled={pending || !action}
        className="rounded-lg bg-black px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
      >
        {pending ? "Updating batch..." : "Apply batch action"}
      </button>

      {state.status !== "idle" && (
        <p
          role="status"
          aria-live="polite"
          className={`rounded-lg border p-3 text-sm ${
            state.status === "success"
              ? "border-green-300 bg-green-50 text-green-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
