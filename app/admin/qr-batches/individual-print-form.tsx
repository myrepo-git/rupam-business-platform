"use client";

import { useActionState } from "react";
import {
  markIndividualQrPrinted,
  type IndividualPrintState,
} from "./individual-print-actions";

export default function IndividualPrintForm({
  qrId,
  operationKey,
  supportReference,
}: {
  qrId: string;
  operationKey: string;
  supportReference: string;
}) {
  const initialState: IndividualPrintState = {
    status: "idle",
    message: "",
    nextOperationKey: operationKey,
  };

  const [state, formAction, pending] = useActionState(
    markIndividualQrPrinted,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-2 rounded-lg border p-3">
      <input
        type="hidden"
        name="qrId"
        value={qrId}
      />

      <input
        type="hidden"
        name="operationKey"
        value={state.nextOperationKey}
      />

      <p className="text-sm font-medium">
        {supportReference}
      </p>

      <label className="flex items-start gap-2 text-xs text-gray-600">
        <input
          type="checkbox"
          name="physicalPrintConfirmed"
          required
          disabled={pending}
          className="mt-0.5"
        />
        <span>
          I confirm this exact physical stand has been printed and
          checked.
        </span>
      </label>

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-50"
      >
        {pending ? "Confirming..." : "Mark this QR printed"}
      </button>

      {state.status !== "idle" && (
        <p
          role="status"
          aria-live="polite"
          className={`text-xs ${
            state.status === "success"
              ? "text-green-700"
              : "text-red-700"
          }`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}