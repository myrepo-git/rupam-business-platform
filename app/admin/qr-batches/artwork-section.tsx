
import { createClient } from "@/utils/supabase/server";
import QrArtworkForm from "./artwork-form";

type QrBatchOption = {
  id: string;
  batch_code: string;
  planned_count: number;
};

export default async function QrArtworkSection() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("qr_batches")
    .select("id, batch_code, planned_count")
    .eq("status", "generated")
    .eq("hold_level", "none")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return (
      <section className="mt-10 rounded-xl border p-5">
        <h2 className="text-xl font-semibold">QR artwork generation</h2>
        <p className="mt-2 text-sm text-red-600">
          Unable to load eligible QR batches. Please refresh the page.
        </p>
      </section>
    );
  }

  const batches = (data ?? []) as QrBatchOption[];

  return (
    <section className="mt-10 rounded-xl border p-5">
      <div>
        <h2 className="text-xl font-semibold">QR artwork generation</h2>
        <p className="mt-1 text-sm text-gray-600">
          Generate PNG artwork for QR identities in an eligible batch.
          Artwork is stored privately and registered in the inventory.
        </p>
      </div>

      <QrArtworkForm batches={batches} />
    </section>
  );
}
