import type { OrderStatus, PaymentStatus } from "../api/types";

export function orderStatusKey(status: OrderStatus): string {
  switch (status) {
    case "PENDING":
      return "orders.statusPending";
    case "ACCEPTED":
      return "orders.statusAccepted";
    case "AWAITING_PAYMENT":
      return "orders.statusAwaitingPayment";
    case "PAID":
      return "orders.paid";
    case "READY_FOR_HANDOVER":
      return "orders.ready";
    case "COMPLETED":
      return "orders.completed";
    case "CANCELLATION_REVIEW":
      return "orders.statusCancellationReview";
    case "DISPUTED":
      return "orders.statusDisputed";
    case "REFUND_PENDING":
      return "orders.statusRefundPending";
    case "REFUNDED":
      return "orders.statusRefunded";
    case "CANCELLED":
      return "orders.cancelled";
    case "EXPIRED":
      return "orders.expired";
  }
}

export function orderStatusTone(
  status: OrderStatus,
): "neutral" | "ice" | "emerald" | "warning" | "danger" | "success" | "muted" {
  switch (status) {
    case "PENDING":
      return "ice";
    case "ACCEPTED":
    case "AWAITING_PAYMENT":
      return "warning";
    case "PAID":
    case "READY_FOR_HANDOVER":
      return "ice";
    case "COMPLETED":
      return "success";
    case "CANCELLATION_REVIEW":
    case "DISPUTED":
    case "REFUND_PENDING":
      return "warning";
    case "REFUNDED":
      return "emerald";
    case "CANCELLED":
    case "EXPIRED":
      return "muted";
  }
}

export function paymentStatusKey(status: PaymentStatus): string {
  switch (status) {
    case "INITIATED":
      return "orders.paymentInitiated";
    case "INITIATION_UNKNOWN":
      return "orders.paymentUnknown";
    case "PENDING":
      return "orders.paymentPending";
    case "VERIFIED":
      return "orders.paymentVerified";
    case "FAILED":
      return "orders.paymentFailed";
    case "LATE_SUCCESS":
      return "orders.paymentLate";
    case "REFUNDED":
      return "orders.paymentRefunded";
    case "PARTIALLY_REFUNDED":
      return "orders.paymentPartialRefund";
  }
}

export function paymentStatusTone(
  status: PaymentStatus,
): "neutral" | "ice" | "emerald" | "warning" | "danger" | "success" | "muted" {
  switch (status) {
    case "VERIFIED":
      return "success";
    case "PENDING":
    case "INITIATED":
    case "INITIATION_UNKNOWN":
    case "LATE_SUCCESS":
      return "warning";
    case "FAILED":
      return "danger";
    case "REFUNDED":
    case "PARTIALLY_REFUNDED":
      return "emerald";
  }
}

/** Payment can only be started by the buyer while the backend allows it. */
export function canBuyerPay(order: {
  status: OrderStatus;
  payment_status: PaymentStatus | null;
}): boolean {
  return (
    order.status === "AWAITING_PAYMENT" &&
    !(
      order.payment_status === "INITIATED" ||
      order.payment_status === "INITIATION_UNKNOWN" ||
      order.payment_status === "PENDING" ||
      order.payment_status === "VERIFIED"
    )
  );
}

export function canRequestCancellation(status: OrderStatus): boolean {
  return (
    status === "AWAITING_PAYMENT" ||
    status === "PAID" ||
    status === "READY_FOR_HANDOVER"
  );
}

export function canConfirmDelivery(order: {
  status: OrderStatus;
  delivery_method: string;
}): boolean {
  return order.status === "READY_FOR_HANDOVER" && order.delivery_method === "IN_PERSON";
}
