
"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

export type OrderProductCode =
  | "BASIC_QR"
  | "SMART_QR_PRO"
  | "CUSTOM_WEBSITE"
  | "WEBSITE_UPDATE";

export type OrderItemInput = {
  productCode: OrderProductCode;
  quantity: number;
  unitPrice: number;
};

export type CreateOrderInput = {
  orderNumber: string;
  customerName: string;
  businessName: string;
  phone: string;
  email: string;
  address: string;
  customerUserId: string;
  expectedDeliveryDate: string;
  adjustmentAmount: number;
  internalNotes: string;
  items: OrderItemInput[];
};

export type CreateOrderResult = {
  success: boolean;
  message: string;
  orderId?: string;
  orderNumber?: string;
  totalAmount?: number;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PRODUCTS: Record<
  OrderProductCode,
  { name: string; defaultPrice: number }
> = {
  BASIC_QR: {
    name: "Basic Google Review QR Stand",
    defaultPrice: 399,
  },
  SMART_QR_PRO: {
    name: "Smart QR Pro Stand",
    defaultPrice: 999,
  },
  CUSTOM_WEBSITE: {
    name: "Custom Business Website",
    defaultPrice: 1800,
  },
  WEBSITE_UPDATE: {
    name: "Website Content Update",
    defaultPrice: 500,
  },
};

export async function createOrder(
  input: CreateOrderInput
): Promise<CreateOrderResult> {
  const operationKey = randomUUID();

  const orderNumber = input.orderNumber.trim();
  const customerName = input.customerName.trim();
  const phone = input.phone.trim();

  if (!orderNumber || orderNumber.length > 80) {
    return {
      success: false,
      message: "Enter a valid order number (maximum 80 characters).",
    };
  }

  if (!customerName || customerName.length > 200) {
    return {
      success: false,
      message: "Enter a valid customer name.",
    };
  }

  if (!phone || phone.length > 40) {
    return {
      success: false,
      message: "Enter a valid phone number.",
    };
  }

  if (
    !Array.isArray(input.items) ||
    input.items.length < 1 ||
    input.items.length > 20
  ) {
    return {
      success: false,
      message: "An order must contain between 1 and 20 items.",
    };
  }

  if (
    !Number.isFinite(input.adjustmentAmount) ||
    Math.abs(
      input.adjustmentAmount * 100 -
        Math.round(input.adjustmentAmount * 100)
    ) > 1e-8
  ) {
    return {
      success: false,
      message: "Enter a valid adjustment amount.",
    };
  }

  const items = [];

  for (const item of input.items) {
    const product = PRODUCTS[item.productCode];

    if (!product) {
      return {
        success: false,
        message: "An unsupported product was selected.",
      };
    }

    if (
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 10000
    ) {
      return {
        success: false,
        message:
          "Each item quantity must be a whole number from 1 to 10,000.",
      };
    }

    if (
      !Number.isFinite(item.unitPrice) ||
      item.unitPrice < 0 ||
      item.unitPrice > 10000000 ||
      Math.abs(
        item.unitPrice * 100 -
          Math.round(item.unitPrice * 100)
      ) > 1e-8
    ) {
      return {
        success: false,
        message: "Enter a valid item price.",
      };
    }

    items.push({
      product_code: item.productCode,
      product_name: product.name,
      quantity: item.quantity,
      unit_price: item.unitPrice,
    });
  }

  const customerUserId = input.customerUserId.trim();

  if (customerUserId && !UUID_PATTERN.test(customerUserId)) {
    return {
      success: false,
      message: "The linked customer ID must be a valid UUID.",
    };
  }

  const expectedDate = input.expectedDeliveryDate.trim();

  if (
    expectedDate &&
    !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)
  ) {
    return {
      success: false,
      message: "Enter a valid expected delivery date.",
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      message: "Your session has expired. Please sign in again.",
    };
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
    return {
      success: false,
      message: "You are not authorized to create orders.",
    };
  }

  const { data, error } = await supabase.rpc("admin_create_order", {
    p_operation_key: operationKey,
    p_order_number: orderNumber,
    p_customer_name: customerName,
    p_business_name: input.businessName.trim() || null,
    p_phone: phone,
    p_email: input.email.trim() || null,
    p_address: input.address.trim() || null,
    p_customer_user_id: customerUserId || null,
    p_expected_delivery_date: expectedDate || null,
    p_adjustment_amount: input.adjustmentAmount,
    p_internal_notes: input.internalNotes.trim() || null,
    p_items: items,
  });

  if (error) {
    return {
      success: false,
      message: error.message,
    };
  }

  const result = data as {
    order_id?: string;
    order_number?: string;
    total_amount?: number;
  } | null;

  if (!result?.order_id || !result.order_number) {
    return {
      success: false,
      message:
        "The database returned an unexpected result. Check the order in Supabase before retrying.",
    };
  }

  revalidatePath("/admin/orders");
  revalidatePath("/admin");

  return {
    success: true,
    message: `Order ${result.order_number} created successfully.`,
    orderId: result.order_id,
    orderNumber: result.order_number,
    totalAmount: Number(result.total_amount ?? 0),
  };
}


export type OrderFulfilmentStatus =
  | "not_started"
  | "in_progress"
  | "partially_fulfilled"
  | "fulfilled"
  | "cancelled";

export type SetOrderFulfilmentInput = {
  operationKey: string;
  orderId: string;
  newStatus: OrderFulfilmentStatus;
  reason: string;
};

export type SetOrderFulfilmentResult = {
  success: boolean;
  message: string;
};

export async function setOrderFulfilment(
  input: SetOrderFulfilmentInput
): Promise<SetOrderFulfilmentResult> {
  if (!input || typeof input !== "object") {
    return {
      success: false,
      message: "Invalid fulfilment request.",
    };
  }

  if (
    typeof input.operationKey !== "string" ||
    typeof input.orderId !== "string" ||
    !UUID_PATTERN.test(input.operationKey) ||
    !UUID_PATTERN.test(input.orderId)
  ) {
    return {
      success: false,
      message: "Invalid operation or order identifier.",
    };
  }

  const allowedStatuses: OrderFulfilmentStatus[] = [
    "not_started",
    "in_progress",
    "partially_fulfilled",
    "fulfilled",
    "cancelled",
  ];

  if (!allowedStatuses.includes(input.newStatus)) {
    return {
      success: false,
      message: "Unsupported fulfilment status.",
    };
  }

  if (typeof input.reason !== "string") {
    return {
      success: false,
      message: "Enter a valid reason.",
    };
  }

  const reason = input.reason.trim();

  if (reason.length > 1000) {
    return {
      success: false,
      message: "The reason must be 1,000 characters or fewer.",
    };
  }

  if (
    (input.newStatus === "partially_fulfilled" ||
      input.newStatus === "cancelled") &&
    !reason
  ) {
    return {
      success: false,
      message:
        input.newStatus === "cancelled"
          ? "A cancellation reason is required."
          : "Explain what has been completed and what remains before marking the order partially fulfilled.",
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      message: "Your session has expired. Please sign in again.",
    };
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
    return {
      success: false,
      message: "You are not authorized to update order fulfilment.",
    };
  }

  const { data, error } = await supabase.rpc("admin_set_order_fulfilment", {
    p_operation_key: input.operationKey,
    p_order_id: input.orderId,
    p_new_status: input.newStatus,
    p_reason: reason || null,
  });

  if (error) {
    return {
      success: false,
      message: error.message,
    };
  }

  const result = data as {
    order_id?: string;
    fulfilment_status?: string;
  } | null;

  if (
    !result ||
    result.order_id !== input.orderId ||
    result.fulfilment_status !== input.newStatus
  ) {
    return {
      success: false,
      message:
        "The database returned an unexpected result. Refresh the order list and verify its current status before trying again.",
    };
  }

  revalidatePath("/admin/orders");
  revalidatePath("/admin");

  return {
    success: true,
    message: `Order fulfilment updated to ${input.newStatus.replaceAll("_", " ")}.`,
  };
}
