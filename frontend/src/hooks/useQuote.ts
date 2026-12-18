import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Quote } from "@/lib/apiTypes";
import type { CartLine } from "@/store/cart";

/** Devis serveur (prix, stock, livraison, promo) recalculé à chaque changement du panier. */
export function useQuote(lines: CartLine[], governorateCode: string | null, promoCode: string | null) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  const req = useRef(0);
  const key = JSON.stringify([lines.map((l) => [l.variantId, l.quantity, l.unitPriceMillimes]), governorateCode, promoCode]);
  useEffect(() => {
    if (lines.length === 0) {
      setQuote(null);
      return;
    }
    const id = ++req.current;
    setLoading(true);
    const t = setTimeout(() => {
      api<Quote>("/api/cart/quote", {
        method: "POST",
        json: {
          items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, expectedUnitPriceMillimes: l.unitPriceMillimes })),
          governorateCode,
          promoCode: promoCode || null,
        },
      }).then(
        (q) => {
          if (id !== req.current) return;
          setQuote(q);
          setError(null);
          setLoading(false);
        },
        (e: ApiError) => {
          if (id !== req.current) return;
          setError(e);
          setLoading(false);
        },
      );
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { quote, error, loading, setQuote };
}
