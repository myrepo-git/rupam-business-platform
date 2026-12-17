
"use client";

import { useActionState } from "react";
import {
  activateBasicQr,
  assignBasicQr,
  type BasicQrOperationState,
} from "./basic-qr-actions";

export type BasicQrOrderItemOption = {
  orderId: string;
  orderItemId: string;
  orderNumber: string;
  customerName: string;
  quantity: number;
  allocatedCount: number;
  remainingCount: number;
};

export type BasicQrInventoryOption = {
  qrId: string;
  publicId: string;
  batchCode: string;
};

export type AssignedBasicQrOption = {
  qrId: string;
  publicId: string;
  batchCode: string;
  orderNumber: string;
  customerName: string;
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

export function BasicQrAssignmentForm({
  orderItems,
  availableQrs,
  initialOperationKey,
}: {
  orderItems: BasicQrOrderItemOption[];
  availableQrs: BasicQrInventoryOption[];
  initialOperationKey: string;
}) {
  const initialState: BasicQrOperationState = {
    status: "idle",
    message: "",
    nextOperationKey: initialOperationKey,
  };

  const [state, formAction, pending] = useActionState(
    assignBasicQr,
    initialState,
  );

  const canAssign =
    orderItems.length > 0 && availableQrs.length > 0;

  return (
    <form action={formAction} className="mt-5 space-y-4">
      <input
        type="hidden"
        name="operationKey"
        value={state.nextOperationKey}
      />

      <div>
        <h3 className="font-medium">
          Assign a printed Basic QR
        </h3>

        <p className="mt-1 text-sm text-gray-600">
          Select a purchased Basic QR order item and an eligible
          printed, unassigned QR from a batch without holds.
        </p>
      </div>

      {!canAssign && (
        <div className="rounded-lg border p-3 text-sm text-gray-600">
          {orderItems.length === 0
            ? "No Basic QR order items currently have unallocated purchased quantity."
            : "No eligible printed and unassigned QR inventory is currently available."}
        </div>
      )}

      {canAssign && (
        <>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">
              Purchased Basic QR order item
            </span>

            <select
              name="orderItemId"
              required
              disabled={pending}
              defaultValue=""
              className={baseInputClass}
            >
              <option value="" disabled>
                Select an order item
              </option>

              {orderItems.map((item) => (
                <option
                  key={item.orderItemId}
                  value={item.orderItemId}
                >
                  {item.orderNumber} · {item.customerName} ·{" "}
                  {item.remainingCount} of {item.quantity} remaining
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">
              Printed QR inventory
            </span>

            <select
              name="qrId"
              required
              disabled={pending}
              defaultValue=""
              className={baseInputClass}
            >
              <option value="" disabled>
                Select a printed QR
              </option>

              {availableQrs.map((qr) => (
                <option key={qr.qrId} value={qr.qrId}>
                  {qr.publicId} · {qr.batchCode}
                </option>
              ))}
            </select>
          </label>

          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-black px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Assigning QR..." : "Assign Basic QR"}
          </button>
        </>
      )}

      <OperationFeedback state={state} />
    </form>
  );
}

export function BasicQrActivationForm({
  qr,
  initialOperationKey,
}: {
  qr: AssignedBasicQrOption;
  initialOperationKey: string;
}) {
  const initialState: BasicQrOperationState = {
    status: "idle",
    message: "",
    nextOperationKey: initialOperationKey,
  };

  const [state, formAction, pending] = useActionState(
    activateBasicQr,
    initialState,
  );

  return (
    <form
      action={formAction}
      className="mt-4 space-y-3 border-t pt-4"
    >
      <input
        type="hidden"
        name="operationKey"
        value={state.nextOperationKey}
      />

      <input
        type="hidden"
        name="qrId"
        value={qr.qrId}
      />

      <div className="grid gap-1 text-sm sm:grid-cols-2">
        <p>
          <span className="text-gray-500">Order:</span>{" "}
          <span className="font-medium">{qr.orderNumber}</span>
        </p>

        <p>
          <span className="text-gray-500">Customer:</span>{" "}
          <span className="font-medium">{qr.customerName}</span>
        </p>
      </div>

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
          I manually opened this exact Google Review URL and
          verified that it leads to the correct business review
          destination.
        </span>
      </label>

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-black px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Activating QR..." : "Activate Basic QR"}
      </button>

      <OperationFeedback state={state} />
    </form>
  );
}
