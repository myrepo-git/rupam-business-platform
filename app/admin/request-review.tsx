
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

type Props = {
  requestId: string;
};

export default function AdminRequestReview({ requestId }: Props) {
  const router = useRouter();
  const [verified, setVerified] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function reviewRequest(decision: "approve" | "reject") {
    setMessage("");

    if (!reason.trim()) {
      setMessage("Enter a reason before reviewing this request.");
      return;
    }

    if (decision === "approve" && !verified) {
      setMessage(
        "Confirm that you have manually verified the customer's identity."
      );
      return;
    }

    const confirmed = window.confirm(
      decision === "approve"
        ? "Approve this Pro access request?"
        : "Reject this Pro access request?"
    );

    if (!confirmed) return;

    setLoading(true);

    try {
      const supabase = createClient();

      const { data, error } = await supabase.rpc(
        "admin_review_pro_request",
        {
          p_operation_key: crypto.randomUUID(),
          p_request_id: requestId,
          p_decision: decision,
          p_manual_identity_verified:
            decision === "approve" ? verified : false,
          p_reason: reason.trim(),
        }
      );

      if (error) throw error;

      const result = data as {
        request_status?: string;
        request_id?: string;
      };

      if (
        result?.request_id !== requestId ||
        result?.request_status !==
          (decision === "approve" ? "approved" : "rejected")
      ) {
        throw new Error(
          "The database returned an unexpected review result."
        );
      }

      setMessage(
        decision === "approve"
          ? "Request approved. The business profile was created in draft status."
          : "Request rejected."
      );

      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to review this request."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <label
          className="block text-sm font-medium"
          htmlFor={`reason-${requestId}`}
        >
          Review reason
        </label>

        <textarea
          id={`reason-${requestId}`}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="Record the verification or rejection reason."
          className="mt-2 w-full rounded-lg border p-3 text-sm"
        />
      </div>

      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={verified}
          onChange={(event) => setVerified(event.target.checked)}
          className="mt-1"
        />

        <span>
          I have manually verified the customer&apos;s identity and business
          information.
        </span>
      </label>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={loading}
          onClick={() => reviewRequest("approve")}
          className="rounded-lg bg-black px-5 py-3 text-sm text-white disabled:opacity-50"
        >
          {loading ? "Processing..." : "Approve request"}
        </button>

        <button
          type="button"
          disabled={loading}
          onClick={() => reviewRequest("reject")}
          className="rounded-lg border px-5 py-3 text-sm disabled:opacity-50"
        >
          Reject request
        </button>
      </div>

      {message && (
        <p role="status" className="text-sm text-gray-700">
          {message}
        </p>
      )}
    </div>
  );
}
