import type { Millimes } from "./money";

/* ------------------------------------------------------------------ */
/* Catalogue                                                           */
/* ------------------------------------------------------------------ */

export type ProductStatus = "draft" | "active" | "archived";
export type VariantStatus = "active" | "archived";
/** Emplacement d'essayage dans la cabine. `null` = produit non essayable. */
export type TryOnSlot = "goggles" | "cap";

export interface Category {
  id: string;
  slug: string;
  name: string;
  sort: number;
}

export interface Brand {
  id: string;
  slug: string;
  name: string;
}

export interface ProductImage {
  id: string;
  url: string;
  alt: string;
  variantId: string | null;
  sort: number;
}

export interface Variant {
  id: string;
  productId: string;
  /** Identifiant unique de la variante (SKU) : relie fiche, cabine, prix, stock et ligne de commande. */
  sku: string;
  colorName: string;
  colorHex: string;
  size: string | null;
  priceMillimes: Millimes;
  compareAtMillimes: Millimes | null;
  stockOnHand: number;
  stockReserved: number;
  status: VariantStatus;
  /** Modèle 3D partagé (même forme, plusieurs couleurs). */
  modelId: string | null;
}

export interface Product {
  id: string;
  slug: string;
  categoryId: string;
  brandId: string;
  name: string;
  shortDescription: string;
  description: string;
  material: string;
  dimensions: string;
  care: string;
  sizeGuide: string;
  status: ProductStatus;
  tryOnSlot: TryOnSlot | null;
  /** « Prêt pour la cabine » : distinct de « en vente » (status = active). */
  tryOnReady: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ProductWithDetails extends Product {
  category: Category;
  brand: Brand;
  variants: Variant[];
  images: ProductImage[];
}

export function availableStock(v: Pick<Variant, "stockOnHand" | "stockReserved">): number {
  return Math.max(0, v.stockOnHand - v.stockReserved);
}

/* ------------------------------------------------------------------ */
/* 3D                                                                   */
/* ------------------------------------------------------------------ */

export type Vec3 = [number, number, number];

/** Points nommés du nageur. Nez et oreilles réservés aux futurs accessoires. */
export type AnchorName = "eyes" | "skull" | "nose" | "ears";

export interface MaterialSetting {
  color?: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  /** Intensité des reflets de l'environnement. */
  envMapIntensity?: number;
}

/** Réglage validé d'un équipement sur un nageur donné. Unités : mètres et degrés. */
export interface FittingSettings {
  swimmerId: string;
  anchor: AnchorName;
  position: Vec3;
  rotationDeg: Vec3;
  scale: number;
  /** Réglages par emplacement de matériau (ex. frame, lens, strap, shell). */
  materials: Record<string, MaterialSetting>;
  /** Emplacement teinté par la couleur de la variante. */
  tintSlot: string | null;
}

export type ModelKind = "procedural" | "glb";
export type ModelVersionStatus = "draft" | "published" | "archived";

export interface Model3D {
  id: string;
  name: string;
  slot: TryOnSlot;
  kind: ModelKind;
  /** Clé du modèle livré avec le site (ex. "goggles:aero"). */
  proceduralKey: string | null;
  publishedVersionId: string | null;
  createdAt: string;
}

export interface ModelVersion {
  id: string;
  modelId: string;
  version: number;
  kind: ModelKind;
  /** Chemin du fichier GLB stocké (null pour un modèle livré avec le site). */
  filePath: string | null;
  fileSha256: string | null;
  fileSize: number | null;
  license: string;
  settings: FittingSettings;
  status: ModelVersionStatus;
  notes: string;
  createdBy: string;
  createdAt: string;
  /** Statistiques du contrôle d'import (triangles, textures…). */
  stats: Record<string, number | string> | null;
}

export type CompatibilityStatus = "validated" | "disabled";

export interface Compatibility {
  gogglesModelId: string;
  capModelId: string;
  status: CompatibilityStatus;
  note: string;
}

export interface TryOnVariant
  extends Pick<Variant, "id" | "sku" | "colorName" | "colorHex" | "priceMillimes" | "compareAtMillimes"> {
  available: number;
  /** Photo de la variante, ou à défaut du produit. */
  image: string | null;
  /** Seconde photo, en général l'article porté. */
  imageHover: string | null;
}

/** Données publiques nécessaires à la cabine pour un équipement. */
export interface TryOnItem {
  productId: string;
  productSlug: string;
  productName: string;
  slot: TryOnSlot;
  modelId: string;
  modelName: string;
  version: Pick<ModelVersion, "id" | "version" | "kind" | "settings"> & { fileUrl: string | null };
  proceduralKey: string | null;
  placeholder: boolean;
  variants: TryOnVariant[];
  thumbnail: string | null;
}

export interface TryOnCatalog {
  swimmerId: string;
  goggles: TryOnItem[];
  caps: TryOnItem[];
  compatibility: Compatibility[];
}

/* ------------------------------------------------------------------ */
/* Livraison et commandes                                               */
/* ------------------------------------------------------------------ */

export interface Governorate {
  code: string;
  name: string;
  /** null = aucun tarif configuré : la commande est bloquée. */
  shippingFeeMillimes: Millimes | null;
  /** Délai indicatif en jours ouvrés. */
  leadTimeDays: string | null;
}

export type OrderStatus =
  | "recue"
  | "confirmee"
  | "en_preparation"
  | "expediee"
  | "livree"
  | "annulee"
  | "retournee";

export type PaymentMethod = "cod" | "online_simulated";
export type PaymentStatus = "en_attente" | "encaisse" | "rembourse" | "echec";

export interface OrderItem {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  unitPriceMillimes: Millimes;
  quantity: number;
  lineTotalMillimes: Millimes;
}

export interface OrderCustomer {
  fullName: string;
  phone: string;
  email: string | null;
  governorateCode: string;
  city: string;
  postalCode: string;
  address: string;
}

export interface OrderStatusEvent {
  from: OrderStatus | null;
  to: OrderStatus;
  at: string;
  actor: string;
  reason: string;
}

export interface Order {
  id: string;
  number: string;
  trackingToken: string;
  userId: string | null;
  idempotencyKey: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  customer: OrderCustomer;
  governorateName: string;
  items: OrderItem[];
  subtotalMillimes: Millimes;
  discountMillimes: Millimes;
  shippingMillimes: Millimes;
  totalMillimes: Millimes;
  promoCode: string | null;
  stockReleasedAt: string | null;
  isTest: boolean;
  history: OrderStatusEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  variantId: string;
  orderId: string | null;
  type: "reserve" | "release" | "ship" | "return_restock" | "adjust";
  quantity: number;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface Promotion {
  id: string;
  code: string;
  kind: "percent" | "fixed";
  /** Pourcentage entier, ou montant fixe en millimes. */
  value: number;
  minSubtotalMillimes: Millimes;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
}

/* ------------------------------------------------------------------ */
/* Utilisateurs                                                         */
/* ------------------------------------------------------------------ */

export type Role = "customer" | "admin";

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: Role;
  createdAt: string;
}

export interface Address {
  id: string;
  userId: string;
  label: string;
  fullName: string;
  phone: string;
  governorateCode: string;
  city: string;
  postalCode: string;
  address: string;
  isDefault: boolean;
}

export interface SavedConfiguration {
  id: string;
  userId: string;
  name: string;
  gogglesVariantId: string | null;
  capVariantId: string | null;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  entity: string;
  entityId: string;
  details: Record<string, unknown>;
  at: string;
}

/* ------------------------------------------------------------------ */
/* IA (extension, simulation par défaut)                                */
/* ------------------------------------------------------------------ */

export type AiJobStatus =
  | "uploaded"
  | "checked"
  | "pending"
  | "running"
  | "succeeded"
  | "failed"
  | "validated"
  | "published";

export interface AiJob {
  id: string;
  provider: string;
  simulated: boolean;
  /** Identifiant chez le prestataire : conservé pour éviter une double facturation. */
  externalTaskId: string | null;
  status: AiJobStatus;
  progress: number;
  images: { url: string; view: string; width: number; height: number }[];
  checks: { label: string; ok: boolean; detail: string }[];
  resultModelVersionId: string | null;
  error: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}
