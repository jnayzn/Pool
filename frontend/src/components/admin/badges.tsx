import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/apiTypes";
import type { OrderStatus, PaymentStatus, ProductStatus } from "@/lib/types";
import { Badge } from "./ui";
import { PRODUCT_STATUS_LABELS } from "./adminTypes";

const ORDER_TONES: Record<OrderStatus, "neutral" | "info" | "success" | "warning" | "danger" | "accent"> = {
  recue: "warning",
  confirmee: "info",
  en_preparation: "info",
  expediee: "accent",
  livree: "success",
  annulee: "neutral",
  retournee: "danger",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_TONES[status] ?? "neutral"}>{ORDER_STATUS_LABELS[status] ?? status}</Badge>;
}

const PAYMENT_TONES: Record<PaymentStatus, "neutral" | "success" | "warning" | "danger"> = {
  en_attente: "warning",
  encaisse: "success",
  rembourse: "neutral",
  echec: "danger",
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={PAYMENT_TONES[status] ?? "neutral"}>{PAYMENT_STATUS_LABELS[status] ?? status}</Badge>;
}

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  const tone = status === "active" ? "success" : status === "draft" ? "warning" : "neutral";
  return <Badge tone={tone}>{PRODUCT_STATUS_LABELS[status] ?? status}</Badge>;
}
