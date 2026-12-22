/**
 * Formes des réponses de l'API d'administration (`/api/admin/...`).
 * Alignées sur le contrat docs/API.md et sur l'implémentation Django (identifiants entiers).
 */
import type { Millimes } from "@/lib/money";
import type { OrderStatus, PaymentStatus, ProductStatus, TryOnSlot } from "@/lib/types";

export type Id = number;

export interface Paginated<T> {
  count: number;
  page: number;
  pageSize: number;
  pageCount?: number;
  results: T[];
}

export interface AdminStats {
  from: string;
  to: string;
  testOrdersExcluded: boolean;
  pendingOrders: number;
  ordersInPeriod: number;
  ordersByStatus: Partial<Record<OrderStatus, number>>;
  collectedSalesMillimes: Millimes;
  collectedOrders: number;
  stockAlertThreshold: number;
  stockAlerts: { variantId: Id; sku: string; productName: string; label: string; available: number; onHand: number; reserved: number }[];
  topTriedVariants: { variantId: Id; sku: string; productName: string; sessions: number; events: number }[];
  tryOnSessions: number;
  tryOnSessionsWithOrder: number;
  tryOnConversionRate: number | null;
}

export interface AdminCategory { id: Id; slug: string; name: string; sort: number }
export interface AdminBrand { id: Id; slug: string; name: string }

export interface AdminPromotion {
  id: Id;
  code: string;
  label: string;
  kind: "percent" | "fixed";
  /** Pourcentage entier, ou montant fixe en millimes. */
  value: number;
  minSubtotalMillimes: Millimes;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export interface AdminProductRow {
  id: Id;
  slug: string;
  name: string;
  status: ProductStatus;
  category: { id: Id; name: string };
  brand: { id: Id; name: string };
  tryOnSlot: TryOnSlot | null;
  tryOnReady: boolean;
  image: string | null;
  variantCount: number;
  archivedVariantCount: number;
  priceFromMillimes: Millimes | null;
  available: number;
  updatedAt: string;
  /** Article fictif de la démonstration. */
  demo: boolean;
}

export interface AdminVariant {
  id: Id;
  productId: Id;
  sku: string;
  colorName: string;
  colorHex: string;
  size: string | null;
  priceMillimes: Millimes;
  compareAtMillimes: Millimes | null;
  stockOnHand: number;
  stockReserved: number;
  available: number;
  modelId: Id | null;
  sort: number;
  archived: boolean;
  archivedAt: string | null;
}

export interface AdminImage { id: Id; url: string; alt: string; variantId: Id | null; sort: number }

export interface AdminProduct {
  id: Id;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  material: string;
  dimensions: string;
  care: string;
  sizeGuide: string;
  status: ProductStatus;
  category: { id: Id; slug: string; name: string };
  brand: { id: Id; slug: string; name: string };
  tryOnSlot: TryOnSlot | null;
  tryOnReady: boolean;
  tags: string[];
  variants: AdminVariant[];
  images: AdminImage[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminModel3D {
  id: Id;
  name: string;
  slot: TryOnSlot;
  kind: "procedural" | "glb";
  proceduralKey: string | null;
  publishedVersion: { id: Id; version: number } | null;
  versionCount: number;
  variantCount: number;
  createdAt: string;
}

export interface AdminOrderRow {
  id: Id;
  number: string;
  status: OrderStatus;
  statusLabel: string;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  fullName: string;
  phone: string;
  governorateName: string;
  totalMillimes: Millimes;
  isTest: boolean;
  userId: Id | null;
  createdAt: string;
  allowedTransitions: OrderStatus[];
}

export interface AdminOrder extends AdminOrderRow {
  customer: { fullName: string; phone: string; email: string | null; governorateCode: string; city: string; postalCode: string; address: string };
  items: { variantId: Id | null; sku: string; productName: string; variantLabel: string; unitPriceMillimes: Millimes; quantity: number; lineTotalMillimes: Millimes }[];
  promoCode: string | null;
  subtotalMillimes: Millimes;
  discountMillimes: Millimes;
  shippingMillimes: Millimes;
  history: { from: OrderStatus | null; to: OrderStatus; at: string; reason: string; actor?: string | null }[];
  paymentReference?: string | null;
  tryonSessionId?: string | null;
  stockReleasedAt?: string | null;
  shippedAt?: string | null;
  returnInspectedAt?: string | null;
  returnRestocked?: boolean | null;
  allowedPaymentTransitions?: PaymentStatus[];
}

export interface AdminCustomer {
  id: Id;
  email: string;
  fullName: string;
  phone: string;
  role: "customer" | "admin";
  isActive: boolean;
  orderCount: number | null;
  dateJoined: string;
  lastLogin: string | null;
}

export interface AdminGovernorate { code: string; name: string; shippingFeeMillimes: Millimes | null; leadTimeDays: string | null }

export interface AdminAuditEntry {
  id: Id;
  action: string;
  targetType: string;
  targetId: string | number | null;
  targetLabel: string;
  changes: Record<string, unknown> | null;
  actor: string | null;
  ip: string | null;
  createdAt: string;
}

export type AiJobStatus = "uploaded" | "checked" | "pending" | "running" | "succeeded" | "failed" | "validated" | "published";

export interface AiCheckReport {
  ok: boolean;
  errors: string[];
  images: { index: number; name: string; view: string; mime: string | null; width: number | null; height: number | null; size: number; ok: boolean; problems: string[] }[];
}

export interface AdminAiJob {
  id: Id;
  modelId: Id;
  status: AiJobStatus;
  progress: number;
  provider: string;
  simulated: boolean;
  proceduralKey: string | null;
  externalTaskId: string | null;
  images: { view: string; mime?: string; width?: number; height?: number; size?: number; sha256?: string }[];
  checks: AiCheckReport | Record<string, unknown> | null;
  error: string | null;
  resultVersionId: Id | null;
  notice: string | null;
  createdAt: string;
  updatedAt: string;
}

export const AI_JOB_STATUS_LABELS: Record<AiJobStatus, string> = {
  uploaded: "Photos reçues",
  checked: "Photos contrôlées",
  pending: "En file d'attente",
  running: "En cours",
  succeeded: "Terminé (à valider)",
  failed: "Échec",
  validated: "Validé par un administrateur",
  published: "Publié",
};

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  draft: "Brouillon",
  active: "En vente",
  archived: "Archivé",
};

export const SLOT_LABELS: Record<TryOnSlot, string> = { goggles: "Lunettes", cap: "Bonnet" };
