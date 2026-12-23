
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

const actionLabels: Record<string, string> = {
  mark_printed: "Confirm batch printed",
  close: "Close batch",
  set_inventory_hold: "Apply inventory hold",
  set_security_hold: "Apply security hold",
  release_hold: "Release batch hold",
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
        No further batch action is currently available.
      </p>
    );
  }

  const isPrinting = action === "mark_printed";

  const needsReason = [
    "set_inventory_hold",
    "set_security_hold",
    "release_hold",
  ].includes(action);

  const isDestructive = [
    "mark_printed",
    "close",
    "set_inventory_hold",
    "set_security_hold",
  ].includes(action);

  return (
    <form
      action={formAction}
      className="mt-4 space-y-3 border-t pt-4"
    >
      <input
        type="hidden"
        name="batchId"
        value={batchId}
      />

      <input
        type="hidden"
        name="operationKey"
        value={operationKey}
      />

      <label className="grid gap-1 text-sm">
        <span className="font-medium">
          Batch action
        </span>

        <select
          name="action"
          value={action}
          onChange={(event) =>
            setAction(event.target.value)
          }
          disabled={pending}
          className="rounded-lg border bg-transparent px-3 py-2.5"
        >
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {isPrinting && (
        <div className="space-y-3 rounded-lg border border-amber-300 p-3">
          <p className="text-sm font-medium">
            Physical printing confirmation
          </p>

          <p className="text-sm text-gray-600">
            This action will mark every remaining eligible
            print-ready QR identity in this batch as printed.
            The batch will then become eligible for commercial
            inventory, subject to the existing assignment rules.
          </p>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="physicalPrintConfirmed"
              required
              disabled={pending}
              className="mt-1"
            />

            <span>
              I confirm that the complete batch has actually
              been physically printed. I understand that this
              action changes the inventory status of the batch.
            </span>
          </label>
        </div>
      )}

      {needsReason && (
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
            placeholder="Explain why this hold action is required."
          />
        </label>
      )}

      {action === "close" && (
        <p className="rounded-lg border p-3 text-sm text-gray-600">
          Closing a batch is a terminal operation. It cannot
          be reopened through the existing batch lifecycle.
        </p>
      )}

      <button
        type="submit"
        disabled={pending || !action}
        className={`rounded-lg px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50 ${
          isDestructive
            ? "bg-red-700 hover:bg-red-800"
            : "bg-black hover:opacity-90"
        }`}
      >
        {pending
          ? "Updating batch..."
          : actionLabels[action] ?? "Apply batch action"}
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
