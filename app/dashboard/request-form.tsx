"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/utils/supabase/client";

export default function ProRequestForm() {
  const [businessName, setBusinessName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [orderId, setOrderId] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      const supabase = createClient();

      const { data, error } = await supabase.rpc(
        "customer_submit_pro_request",
        {
          p_operation_key: crypto.randomUUID(),
          p_business_name: businessName.trim(),
          p_contact_name: contactName.trim() || null,
          p_phone: phone.trim(),
          p_related_order_id: orderId.trim() || null,
        }
      );

      if (error) throw error;

      if (data?.request_status !== "pending") {
        throw new Error("The request response was not recognized.");
      }

      window.location.reload();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to submit your request."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-4">
      <input
        required
        value={businessName}
        onChange={(e) => setBusinessName(e.target.value)}
        placeholder="Business name"
        className="w-full rounded-lg border p-3"
      />

      <input
        value={contactName}
        onChange={(e) => setContactName(e.target.value)}
        placeholder="Contact person"
        className="w-full rounded-lg border p-3"
      />

      <input
        required
        type="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="Business phone number"
        className="w-full rounded-lg border p-3"
      />

      <input
        value={orderId}
        onChange={(e) => setOrderId(e.target.value)}
        placeholder="Smart QR Pro order ID (optional)"
        className="w-full rounded-lg border p-3"
      />

      <p className="text-xs text-gray-500">
        If you have an eligible Smart QR Pro order, provide its order ID.
        Otherwise, your request may require manual identity verification.
      </p>

      <button
        type="submit"
        disabled={loading}
        className="rounded-lg bg-black px-5 py-3 text-white disabled:opacity-50"
      >
        {loading ? "Submitting..." : "Submit Pro access request"}
      </button>

      {message && <p role="alert" className="text-sm text-red-600">{message}</p>}
    </form>
  );
}