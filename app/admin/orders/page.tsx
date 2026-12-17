
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import LogoutButton from "@/app/dashboard/logout-button";
import CreateOrderForm from "./create-order-form";
import OrderFulfilmentForm from "./order-fulfilment-form";
import type { OrderFulfilmentStatus } from "./actions";

export const instant = false;

type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  business_name: string | null;
  phone: string;
  email: string | null;
  order_date: string;
  expected_delivery_date: string | null;
  subtotal: number;
  adjustment_amount: number;
  total_amount: number;
  fulfilment_status: OrderFulfilmentStatus;
  internal_notes: string | null;
};

type OrderItem = {
  id: string;
  order_id: string;
  product_code: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
};

type SearchParams = Promise<{
  q?: string;
}>;

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await connection();

  const params = await searchParams;
  const query = (params.q ?? "").trim();

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin/login");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, account_status")
    .eq("id", user.id)
    .single();

  if (
    profileError ||
    !profile ||
    profile.role !== "admin" ||
    profile.account_status !== "active"
  ) {
    redirect("/admin/login?error=unauthorized");
  }

  const { data: orderData, error: orderError } = await supabase
    .from("orders")
    .select(
      "id, order_number, customer_name, business_name, phone, email, order_date, expected_delivery_date, subtotal, adjustment_amount, total_amount, fulfilment_status, internal_notes"
    )
    .order("order_date", { ascending: false })
    .limit(100);

  if (orderError) {
    return (
      <main className="mx-auto max-w-5xl px-5 py-12">
        <h1 className="text-2xl font-semibold">Order management</h1>
        <p className="mt-4 text-sm text-red-700">
          Unable to load orders. Database read access or schema may need review.
        </p>
        <p className="mt-2 break-all text-xs text-gray-500">
          {orderError.message}
        </p>
        <Link href="/admin" className="mt-5 inline-block underline">
          Back to admin
        </Link>
      </main>
    );
  }

  const orders = (orderData ?? []) as Order[];
  const orderIds = orders.map((order) => order.id);

  let orderItems: OrderItem[] = [];
  let itemError: string | null = null;

  if (orderIds.length > 0) {
    const { data: itemData, error } = await supabase
      .from("order_items")
      .select(
        "id, order_id, product_code, product_name, quantity, unit_price, line_total"
      )
      .in("order_id", orderIds);

    if (error) {
      itemError = error.message;
    } else {
      orderItems = (itemData ?? []) as OrderItem[];
    }
  }

  const itemsByOrder = new Map<string, OrderItem[]>();

  for (const item of orderItems) {
    const current = itemsByOrder.get(item.order_id) ?? [];
    current.push(item);
    itemsByOrder.set(item.order_id, current);
  }

  const normalizedQuery = query.toLowerCase();

  const filteredOrders = orders.filter((order) => {
    if (!normalizedQuery) return true;

    return [
      order.order_number,
      order.customer_name,
      order.business_name ?? "",
      order.phone,
      order.email ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(normalizedQuery);
  });

  const money = (value: number) =>
    `₹${Number(value ?? 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-gray-500">
            Rupam Barman · Administration
          </p>
          <h1 className="mt-1 text-3xl font-semibold">Order management</h1>
          <p className="mt-2 text-sm text-gray-600">
            Create and review manually managed customer orders.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link href="/admin" className="rounded-lg border px-4 py-2 text-sm">
            Admin panel
          </Link>
          <LogoutButton />
        </div>
      </header>

      <section className="mt-8 rounded-xl border p-5 sm:p-6">
        <h2 className="text-xl font-semibold">Create new order</h2>
        <p className="mt-1 text-sm text-gray-600">
          Record the agreed products and prices. Payment is handled separately.
        </p>
        <div className="mt-6">
          <CreateOrderForm />
        </div>
      </section>

      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Recent orders</h2>
          <span className="text-sm text-gray-500">
            Showing {filteredOrders.length} of {orders.length} recent orders
          </span>
        </div>

        <form method="GET" className="mt-5 flex gap-2">
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Search order, customer, business or phone"
            className="min-w-0 flex-1 rounded-lg border px-3 py-3 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-black px-5 py-3 text-sm text-white"
          >
            Search
          </button>
          {query && (
            <Link
              href="/admin/orders"
              className="rounded-lg border px-4 py-3 text-sm"
            >
              Clear
            </Link>
          )}
        </form>

        {itemError && (
          <p className="mt-4 rounded-lg border border-red-200 p-3 text-sm text-red-700">
            Order items could not be loaded: {itemError}
          </p>
        )}

        {filteredOrders.length === 0 ? (
          <div className="mt-5 rounded-xl border p-6">
            <p className="font-medium">No orders found</p>
            <p className="mt-1 text-sm text-gray-500">
              Create an order above or change your search.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {filteredOrders.map((order) => (
              <article key={order.id} className="rounded-xl border p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">
                      {order.order_number}
                    </h3>
                    <p className="mt-1 text-sm text-gray-600">
                      {order.customer_name}
                      {order.business_name ? ` · ${order.business_name}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      {new Date(order.order_date).toLocaleString("en-IN")}
                    </p>
                  </div>

                  <span className="rounded-full border px-3 py-1 text-xs capitalize">
                    {order.fulfilment_status.replaceAll("_", " ")}
                  </span>
                </div>

                <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-gray-500">Phone</dt>
                    <dd className="mt-1">{order.phone}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Email</dt>
                    <dd className="mt-1">{order.email || "Not provided"}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Expected delivery</dt>
                    <dd className="mt-1">
                      {order.expected_delivery_date || "Not specified"}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 border-t pt-4">
                  <h4 className="text-sm font-semibold">Items</h4>
                  <div className="mt-3 space-y-2">
                    {(itemsByOrder.get(order.id) ?? []).map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap justify-between gap-2 text-sm"
                      >
                        <span>
                          {item.product_name} × {item.quantity}
                        </span>
                        <span className="tabular-nums">
                          {money(Number(item.line_total))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-5 space-y-1 border-t pt-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Subtotal</span>
                    <span>{money(Number(order.subtotal))}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Adjustment</span>
                    <span>{money(Number(order.adjustment_amount))}</span>
                  </div>
                  <div className="flex justify-between pt-2 text-base font-semibold">
                    <span>Total</span>
                    <span>{money(Number(order.total_amount))}</span>
                  </div>
                </div>

                {order.internal_notes && (
                  <div className="mt-4 rounded-lg bg-gray-50 p-3 text-sm">
                    <p className="font-medium">Internal notes</p>
                    <p className="mt-1 whitespace-pre-wrap text-gray-600">
                      {order.internal_notes}
                    </p>
                  </div>
                )}

                <div className="mt-5 border-t pt-4">
                  <h4 className="text-sm font-semibold">Update fulfilment</h4>
                  <OrderFulfilmentForm
                    key={`${order.id}:${order.fulfilment_status}`}
                    orderId={order.id}
                    currentStatus={order.fulfilment_status}
                  />
                </div>

                <p className="mt-4 break-all border-t pt-3 font-mono text-xs text-gray-400">
                  {order.id}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
