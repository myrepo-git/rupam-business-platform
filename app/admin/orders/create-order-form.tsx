
"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createOrder,
  type CreateOrderInput,
  type OrderProductCode,
} from "./actions";

const PRODUCTS: {
  code: OrderProductCode;
  name: string;
  price: number;
}[] = [
  { code: "BASIC_QR", name: "Basic QR Stand", price: 399 },
  { code: "SMART_QR_PRO", name: "Smart QR Pro", price: 999 },
  { code: "CUSTOM_WEBSITE", name: "Custom Website", price: 1800 },
  { code: "WEBSITE_UPDATE", name: "Website Content Update", price: 500 },
];

type ItemRow = {
  productCode: OrderProductCode;
  quantity: number;
  unitPrice: number;
};

export default function CreateOrderForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  const [orderNumber, setOrderNumber] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [customerUserId, setCustomerUserId] = useState("");
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
  const [adjustmentAmount, setAdjustmentAmount] = useState("0");
  const [internalNotes, setInternalNotes] = useState("");

  const [items, setItems] = useState<ItemRow[]>([
    { productCode: "BASIC_QR", quantity: 1, unitPrice: 399 },
  ]);

  const subtotal = useMemo(
    () =>
      items.reduce(
        (total, item) => total + item.quantity * item.unitPrice,
        0
      ),
    [items]
  );

  const adjustment = Number(adjustmentAmount || 0);
  const estimatedTotal = subtotal + (Number.isFinite(adjustment) ? adjustment : 0);

  function updateItem(index: number, changes: Partial<ItemRow>) {
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...changes } : item
      )
    );
  }

  function changeProduct(index: number, code: OrderProductCode) {
    const product = PRODUCTS.find((item) => item.code === code);

    if (!product) return;

    updateItem(index, {
      productCode: code,
      unitPrice: product.price,
    });
  }

  function addItem() {
    if (items.length >= 20) return;

    setItems((current) => [
      ...current,
      { productCode: "BASIC_QR", quantity: 1, unitPrice: 399 },
    ]);
  }

  function removeItem(index: number) {
    setItems((current) => current.filter((_, i) => i !== index));
  }

  function submitOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setSuccess(false);

    const payload: CreateOrderInput = {
      orderNumber,
      customerName,
      businessName,
      phone,
      email,
      address,
      customerUserId,
      expectedDeliveryDate,
      adjustmentAmount: Number(adjustmentAmount),
      internalNotes,
      items,
    };

    startTransition(async () => {
      const result = await createOrder(payload);

      setMessage(result.message);
      setSuccess(result.success);

      if (result.success) {
        setOrderNumber("");
        setCustomerName("");
        setBusinessName("");
        setPhone("");
        setEmail("");
        setAddress("");
        setCustomerUserId("");
        setExpectedDeliveryDate("");
        setAdjustmentAmount("0");
        setInternalNotes("");
        setItems([
          { productCode: "BASIC_QR", quantity: 1, unitPrice: 399 },
        ]);

        router.refresh();
      }
    });
  }

  const inputClass =
    "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900";

  return (
    <form onSubmit={submitOrder} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Order number *
          <input
            required
            maxLength={80}
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="e.g. RBP-2026-001"
            className={inputClass}
          />
        </label>

        <label className="text-sm font-medium">
          Customer name *
          <input
            required
            maxLength={200}
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="text-sm font-medium">
          Business name
          <input
            maxLength={200}
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="text-sm font-medium">
          Phone *
          <input
            required
            maxLength={40}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="text-sm font-medium">
          Email
          <input
            type="email"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="text-sm font-medium">
          Expected delivery date
          <input
            type="date"
            value={expectedDeliveryDate}
            onChange={(e) => setExpectedDeliveryDate(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="text-sm font-medium sm:col-span-2">
          Address
          <textarea
            rows={2}
            maxLength={1000}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="text-sm font-medium sm:col-span-2">
          Linked customer account ID (optional)
          <input
            value={customerUserId}
            onChange={(e) => setCustomerUserId(e.target.value)}
            placeholder="Supabase customer profile UUID"
            className={inputClass}
          />
          <span className="mt-1 block text-xs font-normal text-gray-500">
            Leave blank for an offline/manual customer.
          </span>
        </label>
      </div>

      <div className="border-t pt-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold">Order items</h3>
          <button
            type="button"
            onClick={addItem}
            disabled={items.length >= 20 || pending}
            className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
          >
            Add item
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {items.map((item, index) => (
            <div
              key={index}
              className="grid gap-3 rounded-lg border p-4 sm:grid-cols-4"
            >
              <label className="text-sm font-medium sm:col-span-2">
                Product
                <select
                  value={item.productCode}
                  onChange={(e) =>
                    changeProduct(index, e.target.value as OrderProductCode)
                  }
                  className={inputClass}
                >
                  {PRODUCTS.map((product) => (
                    <option key={product.code} value={product.code}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sm font-medium">
                Quantity
                <input
                  type="number"
                  min="1"
                  max="10000"
                  step="1"
                  required
                  value={item.quantity}
                  onChange={(e) =>
                    updateItem(index, { quantity: Number(e.target.value) })
                  }
                  className={inputClass}
                />
              </label>

              <label className="text-sm font-medium">
                Unit price (₹)
                <input
                  type="number"
                  min="0"
                  max="10000000"
                  step="0.01"
                  required
                  value={item.unitPrice}
                  onChange={(e) =>
                    updateItem(index, { unitPrice: Number(e.target.value) })
                  }
                  className={inputClass}
                />
              </label>

              <div className="flex items-center justify-between text-sm sm:col-span-4">
                <span className="text-gray-500">
                  Line total: ₹
                  {(item.quantity * item.unitPrice).toLocaleString("en-IN")}
                </span>

                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeItem(index)}
                    className="text-red-700 underline"
                  >
                    Remove item
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 border-t pt-5 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Adjustment (+ charge / - discount)
          <input
            type="number"
            step="0.01"
            value={adjustmentAmount}
            onChange={(e) => setAdjustmentAmount(e.target.value)}
            className={inputClass}
          />
        </label>

        <div className="rounded-lg bg-gray-50 p-4 text-sm">
          <div className="flex justify-between">
            <span>Estimated subtotal</span>
            <span>₹{subtotal.toLocaleString("en-IN")}</span>
          </div>
          <div className="mt-2 flex justify-between">
            <span>Adjustment</span>
            <span>₹{(Number.isFinite(adjustment) ? adjustment : 0).toLocaleString("en-IN")}</span>
          </div>
          <div className="mt-3 flex justify-between border-t pt-3 font-semibold">
            <span>Estimated total</span>
            <span>₹{estimatedTotal.toLocaleString("en-IN")}</span>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Final totals are calculated by the database.
          </p>
        </div>
      </div>

      <label className="block text-sm font-medium">
        Internal notes
        <textarea
          rows={3}
          maxLength={2000}
          value={internalNotes}
          onChange={(e) => setInternalNotes(e.target.value)}
          className={inputClass}
        />
      </label>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        Creating an order does not allocate QR stock, activate a QR, record
        payment, or change fulfilment status.
      </div>

      {message && (
        <p
          role="status"
          className={`text-sm ${success ? "text-green-700" : "text-red-700"}`}
        >
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending || !items.length}
        className="rounded-lg bg-black px-6 py-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Creating order..." : "Create order"}
      </button>
    </form>
  );
}
