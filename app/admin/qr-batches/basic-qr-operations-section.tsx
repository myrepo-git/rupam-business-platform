
import { randomUUID } from "node:crypto";
import { createClient } from "@/utils/supabase/server";
import {
  BasicQrActivationForm,
  BasicQrAssignmentForm,
  type AssignedBasicQrOption,
  type BasicQrInventoryOption,
  type BasicQrOrderItemOption,
} from "./basic-qr-controls";

type RecentOrder = {
  id: string;
  order_number: string;
  customer_name: string;
  fulfilment_status: string;
};

type BasicOrderItem = {
  id: string;
  order_id: string;
  product_name: string;
  quantity: number;
  created_at: string;
};

type QrInventoryRow = {
  id: string;
  public_id: string;
  batch_id: string;
};

type AssignedQrRow = {
  id: string;
  public_id: string;
  batch_id: string;
  current_order_id: string | null;
};

type BatchRow = {
  id: string;
  batch_code: string;
  status: string;
  hold_level: string;
};

type OrderLabel = {
  id: string;
  order_number: string;
  customer_name: string;
};

export default async function BasicQrOperationsSection() {
  const supabase = await createClient();

  const [
    { data: recentOrderData, error: recentOrderError },
    { data: inventoryData, error: inventoryError },
    { data: assignedData, error: assignedError },
  ] = await Promise.all([
    supabase
      .from("orders")
      .select("id, order_number, customer_name, fulfilment_status")
      .neq("fulfilment_status", "cancelled")
      .order("order_date", { ascending: false })
      .limit(100),

    supabase
      .from("qr_codes")
      .select("id, public_id, batch_id")
      .eq("inventory_status", "printed")
      .eq("assignment_status", "unassigned")
      .limit(500),

    supabase
      .from("qr_codes")
      .select("id, public_id, batch_id, current_order_id")
      .eq("product_mode", "basic")
      .eq("assignment_status", "assigned")
      .not("current_order_id", "is", null)
      .limit(500),
  ]);

  const initialErrors = [
    recentOrderError?.message,
    inventoryError?.message,
    assignedError?.message,
  ].filter(Boolean);

  if (initialErrors.length > 0) {
    return (
      <section className="mt-10 rounded-xl border p-5">
        <h2 className="text-xl font-semibold">
          Basic QR assignment and activation
        </h2>

        <p className="mt-2 text-sm text-red-700">
          Basic QR operations could not be loaded. No changes were made.
        </p>

        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-gray-500">
          {initialErrors.map((message, index) => (
            <li key={index}>{message}</li>
          ))}
        </ul>
      </section>
    );
  }

  const recentOrders = (recentOrderData ?? []) as RecentOrder[];
  const inventoryRows = (inventoryData ?? []) as QrInventoryRow[];
  const assignedRows = (assignedData ?? []) as AssignedQrRow[];

  const recentOrderIds = recentOrders.map((order) => order.id);

  let orderItems: BasicOrderItem[] = [];

  if (recentOrderIds.length > 0) {
    const { data, error } = await supabase
      .from("order_items")
      .select("id, order_id, product_name, quantity, created_at")
      .in("order_id", recentOrderIds)
      .eq("product_code", "BASIC_QR")
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) {
      return (
        <section className="mt-10 rounded-xl border p-5">
          <h2 className="text-xl font-semibold">
            Basic QR assignment and activation
          </h2>

          <p className="mt-2 text-sm text-red-700">
            Basic QR order items could not be loaded. No changes were made.
          </p>

          <p className="mt-2 break-all text-xs text-gray-500">
            {error.message}
          </p>
        </section>
      );
    }

    orderItems = (data ?? []) as BasicOrderItem[];
  }

  const itemIds = orderItems.map((item) => item.id);
  const allocatedByItem = new Map<string, number>();

  if (itemIds.length > 0) {
    const { data, error } = await supabase
      .from("qr_codes")
      .select("current_order_item_id")
      .in("current_order_item_id", itemIds)
      .limit(5000);

    if (error) {
      return (
        <section className="mt-10 rounded-xl border p-5">
          <h2 className="text-xl font-semibold">
            Basic QR assignment and activation
          </h2>

          <p className="mt-2 text-sm text-red-700">
            Existing QR allocations could not be checked. Assignment is
            disabled to avoid showing incorrect remaining quantities.
          </p>

          <p className="mt-2 break-all text-xs text-gray-500">
            {error.message}
          </p>
        </section>
      );
    }

    for (const row of data ?? []) {
      const itemId = row.current_order_item_id as string | null;

      if (itemId) {
        allocatedByItem.set(
          itemId,
          (allocatedByItem.get(itemId) ?? 0) + 1,
        );
      }
    }
  }

  const orderById = new Map(
    recentOrders.map((order) => [order.id, order]),
  );

  const orderItemOptions: BasicQrOrderItemOption[] = orderItems
    .flatMap((item) => {
      const order = orderById.get(item.order_id);

      if (!order || order.fulfilment_status === "cancelled") {
        return [];
      }

      const allocatedCount =
        allocatedByItem.get(item.id) ?? 0;

      const remainingCount = Math.max(
        0,
        item.quantity - allocatedCount,
      );

      if (remainingCount <= 0) {
        return [];
      }

      return [
        {
          orderId: item.order_id,
          orderItemId: item.id,
          orderNumber: order.order_number,
          customerName: order.customer_name,
          quantity: item.quantity,
          allocatedCount,
          remainingCount,
        },
      ];
    });

  const allBatchIds = Array.from(
    new Set([
      ...inventoryRows.map((qr) => qr.batch_id),
      ...assignedRows.map((qr) => qr.batch_id),
    ]),
  );

  let batches: BatchRow[] = [];

  if (allBatchIds.length > 0) {
    const { data, error } = await supabase
      .from("qr_batches")
      .select("id, batch_code, status, hold_level")
      .in("id", allBatchIds);

    if (error) {
      return (
        <section className="mt-10 rounded-xl border p-5">
          <h2 className="text-xl font-semibold">
            Basic QR assignment and activation
          </h2>

          <p className="mt-2 text-sm text-red-700">
            QR batch eligibility could not be verified. Assignment and
            activation are disabled.
          </p>

          <p className="mt-2 break-all text-xs text-gray-500">
            {error.message}
          </p>
        </section>
      );
    }

    batches = (data ?? []) as BatchRow[];
  }

  const batchById = new Map(
    batches.map((batch) => [batch.id, batch]),
  );

  const availableQrs: BasicQrInventoryOption[] =
    inventoryRows.flatMap((qr) => {
      const batch = batchById.get(qr.batch_id);

      if (
        !batch ||
        !["printed", "closed"].includes(batch.status) ||
        batch.hold_level !== "none"
      ) {
        return [];
      }

      return [
        {
          qrId: qr.id,
          publicId: qr.public_id,
          batchCode: batch.batch_code,
        },
      ];
    });

  const assignedOrderIds = Array.from(
    new Set(
      assignedRows
        .map((qr) => qr.current_order_id)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const assignedOrderById = new Map<string, OrderLabel>();

  if (assignedOrderIds.length > 0) {
    const { data, error } = await supabase
      .from("orders")
      .select("id, order_number, customer_name")
      .in("id", assignedOrderIds);

    if (error) {
      return (
        <section className="mt-10 rounded-xl border p-5">
          <h2 className="text-xl font-semibold">
            Basic QR assignment and activation
          </h2>

          <p className="mt-2 text-sm text-red-700">
            Assigned QR order details could not be loaded. Activation
            controls are disabled.
          </p>

          <p className="mt-2 break-all text-xs text-gray-500">
            {error.message}
          </p>
        </section>
      );
    }

    for (const order of (data ?? []) as OrderLabel[]) {
      assignedOrderById.set(order.id, order);
    }
  }

  const assignedBasicQrs: AssignedBasicQrOption[] =
    assignedRows.flatMap((qr) => {
      const batch = batchById.get(qr.batch_id);
      const order = qr.current_order_id
        ? assignedOrderById.get(qr.current_order_id)
        : undefined;

      if (
        !batch ||
        !order ||
        !["printed", "closed"].includes(batch.status) ||
        batch.hold_level !== "none"
      ) {
        return [];
      }

      return [
        {
          qrId: qr.id,
          publicId: qr.public_id,
          batchCode: batch.batch_code,
          orderNumber: order.order_number,
          customerName: order.customer_name,
        },
      ];
    });

  return (
    <section className="mt-10 rounded-xl border p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-semibold">
          Basic QR assignment and activation
        </h2>

        <p className="mt-1 text-sm text-gray-600">
          Allocate printed QR inventory to purchased Basic QR orders,
          then activate each QR after manually verifying its Google
          Review destination.
        </p>

        <p className="mt-2 text-xs text-gray-500">
          Lists show up to 100 recent orders, 500 available QR records,
          and 500 assigned Basic QR records. The database validates
          every operation again when submitted.
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border p-4">
          <h3 className="font-semibold">
            1. Assign Basic QR
          </h3>

          <p className="mt-1 text-sm text-gray-600">
            Eligible order items: {orderItemOptions.length}
          </p>

          <p className="mt-1 text-sm text-gray-600">
            Eligible printed QR codes: {availableQrs.length}
          </p>

          <BasicQrAssignmentForm
            orderItems={orderItemOptions}
            availableQrs={availableQrs}
            initialOperationKey={randomUUID()}
          />
        </div>

        <div className="rounded-lg border p-4">
          <h3 className="font-semibold">
            2. Activate assigned Basic QR
          </h3>

          <p className="mt-1 text-sm text-gray-600">
            Eligible assigned QR codes: {assignedBasicQrs.length}
          </p>

          {assignedBasicQrs.length === 0 ? (
            <p className="mt-4 rounded-lg border p-3 text-sm text-gray-600">
              No assigned Basic QR codes are currently eligible for
              activation.
            </p>
          ) : (
            <div className="mt-4 space-y-5">
              {assignedBasicQrs.map((qr) => (
                <article
                  key={qr.qrId}
                  className="rounded-lg border p-3"
                >
                  <div>
                    <p className="font-medium">{qr.publicId}</p>

                    <p className="mt-1 text-xs text-gray-500">
                      Batch: {qr.batchCode}
                    </p>
                  </div>

                  <BasicQrActivationForm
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
