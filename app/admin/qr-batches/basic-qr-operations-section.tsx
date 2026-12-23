
import { randomUUID } from "node:crypto";
import { createClient } from "@/utils/supabase/server";
import {
  BasicQrSaleForm,
  BasicQrStatusForm,
  type BasicQrInventoryOption,
  type ManagedBasicQrOption,
} from "./basic-qr-controls";

type QrInventoryRow = {
  id: string;
  public_id: string;
  support_reference: string;
  batch_id: string;
};

type ManagedQrRow = {
  id: string;
  public_id: string;
  support_reference: string;
  batch_id: string;
  basic_business_name: string | null;
  basic_business_phone: string | null;
  assignment_status: "active" | "paused";
};

type BatchRow = {
  id: string;
  batch_code: string;
  status: string;
  hold_level: string;
  is_test: boolean;
};

function isTestBatch(batch: BatchRow): boolean {
  return (
    batch.is_test === true ||
    batch.batch_code.toUpperCase().startsWith("RBP-TEST-")
  );
}

function isEligibleCommercialBatch(batch: BatchRow): boolean {
  return (
    !isTestBatch(batch) &&
    batch.hold_level === "none" &&
    ["print_approved", "printed", "closed"].includes(batch.status)
  );
}

function LoadError({ messages }: { messages: string[] }) {
  return (
    <section className="mt-10 rounded-xl border p-5">
      <h2 className="text-xl font-semibold">
        Basic QR sales and management
      </h2>

      <p className="mt-2 text-sm text-red-700">
        Basic QR information could not be loaded. No changes were made.
      </p>

      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-gray-500">
        {messages.map((message, index) => (
          <li key={index}>{message}</li>
        ))}
      </ul>
    </section>
  );
}

export default async function BasicQrOperationsSection() {
  const supabase = await createClient();

  const [
    { data: inventoryData, error: inventoryError },
    { data: managedData, error: managedError },
  ] = await Promise.all([
    supabase
      .from("qr_codes")
      .select("id, public_id, support_reference, batch_id")
      .eq("inventory_status", "printed")
      .eq("assignment_status", "unassigned")
      .is("product_mode", null)
      .limit(1000),

    supabase
      .from("qr_codes")
      .select(
        "id, public_id, support_reference, batch_id, basic_business_name, basic_business_phone, assignment_status",
      )
      .eq("product_mode", "basic")
      .in("assignment_status", ["active", "paused"])
      .order("updated_at", { ascending: false })
      .limit(500),
  ]);

  const initialErrors = [
    inventoryError?.message,
    managedError?.message,
  ].filter((message): message is string => Boolean(message));

  if (initialErrors.length > 0) {
    return <LoadError messages={initialErrors} />;
  }

  const inventoryRows = (inventoryData ?? []) as QrInventoryRow[];
  const managedRows = (managedData ?? []) as ManagedQrRow[];

  const batchIds = Array.from(
    new Set([
      ...inventoryRows.map((qr) => qr.batch_id),
      ...managedRows.map((qr) => qr.batch_id),
    ]),
  );

  let batches: BatchRow[] = [];

  if (batchIds.length > 0) {
    const { data, error } = await supabase
      .from("qr_batches")
      .select("id, batch_code, status, hold_level, is_test")
      .in("id", batchIds);

    if (error || !data) {
      return (
        <LoadError
          messages={[
            error?.message ?? "Unable to load QR batch information.",
          ]}
        />
      );
    }

    batches = data as BatchRow[];
  }

  const batchById = new Map(
    batches.map((batch) => [batch.id, batch]),
  );

  // Commercial sale inventory:
  // physically printed + unassigned + no product mode
  // + production batch + no hold.
  const availableQrs: BasicQrInventoryOption[] =
    inventoryRows.flatMap((qr) => {
      const batch = batchById.get(qr.batch_id);

      if (!batch || !isEligibleCommercialBatch(batch)) {
        return [];
      }

      return [
        {
          qrId: qr.id,
          publicId: qr.public_id,
          supportReference: qr.support_reference,
          batchCode: batch.batch_code,
        },
      ];
    });

  // Existing commercial Basic QR identities remain manageable.
  // Test-batch identities are never presented as customers.
  const managedQrs: ManagedBasicQrOption[] =
    managedRows.flatMap((qr) => {
      const batch = batchById.get(qr.batch_id);

      if (!batch || isTestBatch(batch)) {
        return [];
      }

      return [
        {
          qrId: qr.id,
          publicId: qr.public_id,
          supportReference: qr.support_reference,
          batchCode: batch.batch_code,
          businessName:
            qr.basic_business_name ??
            "Business name unavailable",
          businessPhone: qr.basic_business_phone,
          assignmentStatus: qr.assignment_status,
        },
      ];
    });

  return (
    <section className="mt-10 rounded-xl border p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-semibold">
          Basic QR sales and management
        </h2>

        <p className="mt-1 text-sm text-gray-600">
          Sell a printed physical QR stand directly to a business.
          No customer account or order entry is required.
        </p>

        <p className="mt-2 text-xs text-gray-500">
          Available stock includes only printed, unassigned,
          non-test QR identities in eligible batches without
          an active hold. The database validates every sale
          again when submitted.
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border p-4">
          <h3 className="font-semibold">
            1. Sell a Basic QR
          </h3>

          <p className="mt-1 text-sm text-gray-600">
            Available physical QR stands: {availableQrs.length}
          </p>

          <BasicQrSaleForm
            availableQrs={availableQrs}
            initialOperationKey={randomUUID()}
          />
        </div>

        <div className="rounded-lg border p-4">
          <h3 className="font-semibold">
            2. Manage Basic QR
          </h3>

          <p className="mt-1 text-sm text-gray-600">
            Active or paused Basic QR identities: {managedQrs.length}
          </p>

          {managedQrs.length === 0 ? (
            <p className="mt-4 rounded-lg border p-3 text-sm text-gray-600">
              No active or paused Basic QR identities were found.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {managedQrs.map((qr) => (
                <article
                  key={qr.qrId}
                  className="rounded-lg border p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">
                        {qr.businessName}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        {qr.supportReference} · {qr.publicId}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        Batch: {qr.batchCode}
                      </p>

                      {qr.businessPhone && (
                        <p className="mt-1 text-xs text-gray-500">
                          Phone: {qr.businessPhone}
                        </p>
                      )}
                    </div>

                    <span className="rounded-full border px-2.5 py-1 text-xs">
                      {qr.assignmentStatus}
                    </span>
                  </div>

                  <BasicQrStatusForm
                    qr={qr}
                    initialOperationKey={randomUUID()}
                  />
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
