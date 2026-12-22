import type { Millimes } from "./money";
import type { OrderStatus, PaymentStatus, TryOnSlot } from "./types";

export interface AppConfig {
  demoMode: boolean;
  environment: string;
  aiSimulated: boolean;
  onlinePaymentSimulated: boolean;
  currency: "TND";
}

/** `image` : photo de l'article le plus récent de la catégorie. */
export interface CategoryDto { id: string; slug: string; name: string; sort: number; productCount?: number; image?: string | null }
export interface BrandDto { id: string; slug: string; name: string }

export interface ProductCard {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  category: { slug: string; name: string };
  brand: { slug: string; name: string };
  priceFromMillimes: Millimes;
  compareAtMillimes: Millimes | null;
  colors: { name: string; hex: string }[];
  image: string | null;
  /** Seconde photo (porté), affichée au survol. */
  imageHover: string | null;
  tryOnReady: boolean;
  tryOnSlot: TryOnSlot | null;
  inStock: boolean;
}

export interface ProductList {
  count: number;
  page: number;
  pageSize: number;
  pageCount: number;
  results: ProductCard[];
  facets: {
    brands: { slug: string; name: string; count: number }[];
    colors: { name: string; hex: string; count: number }[];
    sizes: string[];
    price: { min: Millimes | null; max: Millimes | null };
  };
}

export interface VariantDto {
  id: string;
  sku: string;
  colorName: string;
  colorHex: string;
  size: string | null;
  priceMillimes: Millimes;
  compareAtMillimes: Millimes | null;
  available: number;
  modelId: string | null;
}

export interface ProductDetail {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  material: string;
  dimensions: string;
  care: string;
  sizeGuide: string;
  status: string;
  category: CategoryDto;
  brand: BrandDto;
  tryOnSlot: TryOnSlot | null;
  tryOnReady: boolean;
  tags: string[];
  variants: VariantDto[];
  images: { id: string; url: string; alt: string; variantId: string | null; sort: number }[];
}

export interface GovernorateDto { code: string; name: string; shippingFeeMillimes: Millimes | null; leadTimeDays: string | null }

export interface QuoteLine {
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  unitPriceMillimes: Millimes;
  quantity: number;
  lineTotalMillimes: Millimes;
  available: number;
  priceChanged: boolean;
  previousUnitPriceMillimes: Millimes | null;
  problem: null | "STOCK_INSUFFICIENT" | "UNAVAILABLE";
}

export interface Quote {
  lines: QuoteLine[];
  subtotalMillimes: Millimes;
  discountMillimes: Millimes;
  shippingMillimes: Millimes | null;
  totalMillimes: Millimes | null;
  shippingAvailable: boolean;
  promo: null | { code: string; label: string };
  errors: { code: string; message: string }[];
}

export interface OrderPublic {
  number: string;
  trackingToken: string;
  status: OrderStatus;
  statusLabel: string;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  customer: { fullName: string; phone: string; email: string | null; governorateCode: string; city: string; postalCode: string; address: string };
  governorateName: string;
  items: { sku: string; productName: string; variantLabel: string; unitPriceMillimes: Millimes; quantity: number; lineTotalMillimes: Millimes }[];
  subtotalMillimes: Millimes;
  discountMillimes: Millimes;
  shippingMillimes: Millimes;
  totalMillimes: Millimes;
  history: { from: OrderStatus | null; to: OrderStatus; at: string; reason: string }[];
  createdAt: string;
}

export interface Me { id: string; email: string; fullName: string; phone: string; role: "customer" | "admin" }

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  recue: "Reçue",
  confirmee: "Confirmée",
  en_preparation: "En préparation",
  expediee: "Expédiée",
  livree: "Livrée",
  annulee: "Annulée",
  retournee: "Retournée",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  en_attente: "En attente",
  encaisse: "Encaissé",
  rembourse: "Remboursé",
  echec: "Échec",
};
