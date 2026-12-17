"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  setOrderFulfilment,
  type OrderFulfilmentStatus,
} from "./actions";

type Props = {
  orderId: string;
  currentStatus: OrderFulfilmentStatus;
};

const STATUS_LABELS: Record<OrderFulfilmentStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  partially_fulfilled: "Partially fulfilled",
  fulfilled: "Fulfilled",
  cancelled: "Cancelled",
};

const NEXT_STATUSES: Record<
  OrderFulfilmentStatus,
  OrderFulfilmentStatus[]
> = {
  not_started: ["in_progress", "cancelled"],
  in_progress: ["partially_fulfilled", "fulfilled", "cancelled"],
  partially_fulfilled: ["in_progress", "fulfilled", "cancelled"],
  fulfilled: [],
  cancelled: [],
};

export default function OrderFulfilmentForm({
  orderId,
  currentStatus,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [newStatus, setNewStatus] = useState<OrderFulfilmentStatus>(
    NEXT_STATUSES[currentStatus][0] ?? currentStatus
  );
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [operationKey, setOperationKey] = useState<string | null>(null);

  const availableStatuses = NEXT_STATUSES[currentStatus];

  if (availableStatuses.length === 0) {
    return (
      <p className="mt-2 text-sm text-gray-500">
        This order has a terminal fulfilment status and cannot be changed.
      </p>
    );
  }

  const reasonRequired =
    newStatus === "partially_fulfilled" || newStatus === "cancelled";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setSuccess(false);

    const key = operationKey ?? crypto.randomUUID();
    setOperationKey(key);

    startTransition(async () => {
      try {
        const result = await setOrderFulfilment({
          operationKey: key,
          orderId,
          newStatus,
          reason,
        });

        setMessage(result.message);
        setSuccess(result.success);

        if (result.success) {
          setOperationKey(null);
          setReason("");
          router.refresh();
        }
      } catch {
        setMessage(
          "The request outcome could not be confirmed. Retry without changing the selected status or reason; the same operation key will be reused."
        );
        setSuccess(false);
      }
    });
  }

  const inputClass =
    "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900";

  return (
    <form onSubmit={submit} className="mt-3 space-y-3">
      <p className="text-xs text-gray-500">
        Current status: {STATUS_LABELS[currentStatus]}
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">
          New status
          <select
            required
            value={newStatus}
            onChange={(event) => {
              setNewStatus(event.target.value as OrderFulfilmentStatus);
              setOperationKey(null);
              setMessage("");
            }}
            disabled={pending}
            className={inputClass}
          >
            {availableStatuses.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm font-medium">
          Reason{reasonRequired ? " *" : " (optional)"}
          <input
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              setOperationKey(null);
              setMessage("");
            }}
            maxLength={1000}
            required={reasonRequired}
            placeholder={
              newStatus === "partially_fulfilled"
                ? "What is complete and what remains?"
                : newStatus === "cancelled"
                  ? "Why is this order being cancelled?"
                  : "Optional internal note"
            }
            disabled={pending}
            className={inputClass}
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending || (reasonRequired && !reason.trim())}
        className="rounded-lg bg-black px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Updating…" : "Update fulfilment status"}
      </button>

      {message && (
        <p
          role="status"
          className={`text-sm ${success ? "text-green-700" : "text-red-700"}`}
        >
          {message}
        </p>
      )}
    </form>
  );
}
