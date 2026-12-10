
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setBusinessStatus } from "./actions";

type Props = {
  businessProfileId: string;
  currentStatus: string;
};

export default function BusinessStatusControl({
  businessProfileId,
  currentStatus,
}: Props) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  const actions =
    currentStatus === "draft"
      ? [{ status: "retired" as const, label: "Retire business" }]
      : currentStatus === "active"
        ? [
            { status: "paused" as const, label: "Pause business" },
            { status: "retired" as const, label: "Retire business" },
          ]
        : currentStatus === "paused"
          ? [{ status: "retired" as const, label: "Retire business" }]
          : [];

  function handleAction(newStatus: "paused" | "retired") {
    const cleanReason = reason.trim();

    if (!cleanReason) {
      setMessage("Please provide a reason before continuing.");
      return;
    }

    if (
      newStatus === "retired" &&
      !window.confirm(
        "Retirement is permanent. This business cannot be reactivated. Continue?"
      )
    ) {
      return;
    }

    setMessage("");

    startTransition(async () => {
      const result = await setBusinessStatus({
        businessProfileId,
        newStatus,
        reason: cleanReason,
        operationKey: crypto.randomUUID(),
      });

      setMessage(result.message);

      if (result.success) {
        setReason("");
        router.refresh();
      }
    });
  }

  if (actions.length === 0) {
    return (
      <p className="text-sm text-gray-500">
        This business is retired. No further status changes are available.
      </p>
    );
  }

  return (
    <div className="mt-5 border-t pt-4">
      <h4 className="text-sm font-semibold">Business status controls</h4>

      <label className="mt-3 block text-sm text-gray-600">
        Reason for status change
      </label>

      <textarea
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        maxLength={500}
        rows={2}
        placeholder="Enter a clear administrative reason..."
        className="mt-2 w-full rounded-lg border p-3 text-sm"
        disabled={isPending}
      />

      <div className="mt-3 flex flex-wrap gap-2">
        {actions.map((action) => (
          <button
            key={action.status}
            type="button"
            disabled={isPending || !reason.trim()}
            onClick={() => handleAction(action.status)}
            className="rounded-lg border px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? "Processing..." : action.label}
          </button>
        ))}
      </div>

      {message && (
        <p
          role="status"
          className="mt-3 text-sm text-gray-700"
        >
          {message}
        </p>
      )}

      {currentStatus === "paused" && (
        <p className="mt-3 text-xs text-gray-500">
          Reactivation will be available after the public business page
          readiness workflow is implemented.
        </p>
      )}
    </div>
  );
}
