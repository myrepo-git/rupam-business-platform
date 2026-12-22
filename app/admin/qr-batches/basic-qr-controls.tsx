
"use client";

import { useActionState } from "react";
import {
  sellBasicQr,
  setBasicQrStatus,
  type BasicQrOperationState,
} from "./basic-qr-actions";

export type BasicQrInventoryOption = {
  qrId: string;
  publicId: string;
  supportReference: string;
  batchCode: string;
};

export type ManagedBasicQrOption = {
  qrId: string;
  publicId: string;
  supportReference: string;
  batchCode: string;
  businessName: string;
  businessPhone: string | null;
  assignmentStatus: "active" | "paused";
};

const baseInputClass =
  "w-full rounded-lg border bg-transparent px-3 py-2.5 text-sm";

function OperationFeedback({
  state,
}: {
  state: BasicQrOperationState;
}) {
  if (state.status === "idle" || !state.message) {
    return null;
  }

  return (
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
  );
}

export function BasicQrSaleForm({
  availableQrs,
  initialOperationKey,
}: {
  availableQrs: BasicQrInventoryOption[];
  initialOperationKey: string;
}) {
  const initialState: BasicQrOperationState = {
    status: "idle",
    message: "",
    nextOperationKey: initialOperationKey,
  };

  const [state, formAction, pending] = useActionState(
    sellBasicQr,
    initialState
  );

  return (
    <form action={formAction} className="mt-5 space-y-4">
      <input
        type="hidden"
        name="operationKey"
        value={state.nextOperationKey}
      />

      <div>
        <h3 className="font-medium">Sell and activate Basic QR</h3>
        <p className="mt-1 text-sm text-gray-600">
          Select the exact physical stand, enter its business details,
          and verify its Google Review destination. Assignment and
          activation happen together.
        </p>
      </div>

      {availableQrs.length === 0 ? (
        <div className="rounded-lg border p-3 text-sm text-gray-600">
          No eligible printed commercial QR inventory is currently available.
        </div>
      ) : (
        <>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Physical QR stand</span>
            <select
              name="qrId"
              required
              disabled={pending}
              defaultValue=""
              className={baseInputClass}
            >
              <option value="" disabled>
                Select a printed QR stand
              </option>
              {availableQrs.map((qr) => (
                <option key={qr.qrId} value={qr.qrId}>
                  {qr.supportReference} · {qr.publicId} · {qr.batchCode}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Business name</span>
            <input
              name="businessName"
              required
              maxLength={160}
              disabled={pending}
              placeholder="Business name"
              className={baseInputClass}
            />
          </label>

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Business phone (optional)</span>
            <input
              name="businessPhone"
              type="tel"
              maxLength={40}
              disabled={pending}
              placeholder="Business contact number"
              className={baseInputClass}
            />
          </label>

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">
              Google Review destination URL
            </span>
            <input
              type="url"
              name="googleReviewUrl"
              required
              maxLength={2048}
              disabled={pending}
              placeholder="https://g.page/r/..."
              className={baseInputClass}
            />
          </label>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="manuallyOpenedAndVerified"
              required
              disabled={pending}
              className="mt-1"
            />
            <span>
              I manually opened this exact URL and verified that it
              leads to the correct business&apos;s Google Review destination.
            </span>
          </label>

          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-black px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Processing sale..." : "Sell and activate Basic QR"}
          </button>
        </>
      )}

      <OperationFeedback state={state} />
    </form>
  );
}

export function BasicQrStatusForm({
  qr,
  initialOperationKey,
}: {
  qr: ManagedBasicQrOption;
  initialOperationKey: string;
}) {
  const initialState: BasicQrOperationState = {
    status: "idle",
    message: "",
    nextOperationKey: initialOperationKey,
  };

  const [state, formAction, pending] = useActionState(
    setBasicQrStatus,
    initialState
  );

  return (
    <form action={formAction} className="mt-4 space-y-3 border-t pt-4">
      <input
        type="hidden"
        name="operationKey"
        value={state.nextOperationKey}
      />
      <input type="hidden" name="qrId" value={qr.qrId} />

      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Reason for status change</span>
        <input
          name="reason"
          required
          maxLength={500}
          disabled={pending}
          placeholder="Enter the reason"
          className={baseInputClass}
        />
      </label>

      <div className="flex flex-wrap gap-2">
        {qr.assignmentStatus === "active" ? (
          <button
            type="submit"
            name="newStatus"
            value="paused"
            disabled={pending}
            className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            Pause QR
          </button>
        ) : (
          <button
            type="submit"
            name="newStatus"
            value="active"
            disabled={pending}
            className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            Resume QR
          </button>
        )}

        <button
          type="submit"
          name="newStatus"
          value="retired"
          disabled={pending}
          className="rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 disabled:opacity-50"
        >
          Retire QR
        </button>
      </div>

      <OperationFeedback state={state} />
    </form>
  );
}
