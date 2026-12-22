import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Millimes } from "@/lib/money";

/** Ligne de panier : une ligne par variante (quantités fusionnées). Le prix est indicatif : le serveur le relit. */
export interface CartLine {
  variantId: string;
  sku: string;
  productSlug: string;
  productName: string;
  variantLabel: string;
  image: string | null;
  unitPriceMillimes: Millimes;
  quantity: number;
}

export const MAX_QTY = 10;

interface CartState {
  lines: CartLine[];
  add: (line: Omit<CartLine, "quantity">, quantity?: number) => void;
  addMany: (lines: Omit<CartLine, "quantity">[]) => void;
  setQuantity: (variantId: string, q: number) => void;
  remove: (variantId: string) => void;
  syncPrices: (updates: { variantId: string; unitPriceMillimes: Millimes }[]) => void;
  clear: () => void;
}

function merge(lines: CartLine[], line: Omit<CartLine, "quantity">, q: number): CartLine[] {
  const existing = lines.find((l) => l.variantId === line.variantId);
  if (existing) {
    return lines.map((l) => (l.variantId === line.variantId ? { ...l, ...line, quantity: Math.min(MAX_QTY, l.quantity + q) } : l));
  }
  return [...lines, { ...line, quantity: Math.min(MAX_QTY, q) }];
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (line, quantity = 1) => set((s) => ({ lines: merge(s.lines, line, quantity) })),
      addMany: (lines) => set((s) => ({ lines: lines.reduce((acc, l) => merge(acc, l, 1), s.lines) })),
      setQuantity: (variantId, q) =>
        set((s) => ({
          lines: q <= 0 ? s.lines.filter((l) => l.variantId !== variantId) : s.lines.map((l) => (l.variantId === variantId ? { ...l, quantity: Math.min(MAX_QTY, q) } : l)),
        })),
      remove: (variantId) => set((s) => ({ lines: s.lines.filter((l) => l.variantId !== variantId) })),
      syncPrices: (updates) =>
        set((s) => ({
          lines: s.lines.map((l) => {
            const u = updates.find((x) => x.variantId === l.variantId);
            return u ? { ...l, unitPriceMillimes: u.unitPriceMillimes } : l;
          }),
        })),
      clear: () => set({ lines: [] }),
    }),
    {
      name: "aqua-cart-v1",
      version: 1,
      // Les paniers enregistrés avant les photos pointaient vers des illustrations qui n'existent plus
      migrate: (saved) => {
        const { lines = [] } = (saved ?? {}) as Partial<CartState>;
        return { lines: lines.map((l) => ({ ...l, image: l.image?.startsWith("/demo/") ? null : l.image })) } as CartState;
      },
    },
  ),
);

export const cartCount = (lines: CartLine[]) => lines.reduce((a, l) => a + l.quantity, 0);
export const cartSubtotal = (lines: CartLine[]) => lines.reduce((a, l) => a + l.unitPriceMillimes * l.quantity, 0);
