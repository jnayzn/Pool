import { Link } from "react-router";
import { Icon } from "@/components/ui/Icon";
import { useQuote } from "@/hooks/useQuote";
import { formatTnd } from "@/lib/money";
import { NO_PHOTO } from "@/lib/tryon";
import { MAX_QTY, useCart } from "@/store/cart";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function CartPage() {
  usePageTitle("Panier");
  const { lines, setQuantity, remove, syncPrices } = useCart();
  const { quote, error, loading } = useQuote(lines, null, null);

  if (lines.length === 0) {
    return (
      <div className="container-aqua py-24 text-center">
        <h1 className="title-1">Votre panier est vide</h1>
        <p className="mt-3 text-lg text-muted">Composez votre ensemble dans la cabine 3D ou parcourez la boutique.</p>
        <div className="mt-7 flex justify-center gap-3">
          <Link to="/boutique" className="btn-primary">Voir la boutique</Link>
          <Link to="/cabine" className="btn-ghost"><Icon name="cube" /> Cabine 3D</Link>
        </div>
      </div>
    );
  }

  const lineInfo = (variantId: string) => quote?.lines.find((l) => l.variantId === variantId);
  const changed = quote?.lines.filter((l) => l.priceChanged) ?? [];
  const blocking = quote?.lines.some((l) => l.problem) ?? false;

  return (
    <div className="container-aqua pt-8 lg:pt-12">
      <h1 className="title-1">Panier</h1>
      {changed.length > 0 && (
        <div role="alert" className="mt-4 rounded-[10px] border border-[#e5b94a] bg-[#fff7e0] p-4 text-[#5c4300]">
          <p className="font-bold">Certains prix ont changé depuis votre ajout :</p>
          <ul className="mt-1 list-inside list-disc text-sm">
            {changed.map((l) => (
              <li key={l.variantId}>
                {l.productName} ({l.variantLabel}) : {formatTnd(l.previousUnitPriceMillimes ?? 0)} → <strong>{formatTnd(l.unitPriceMillimes)}</strong>
              </li>
            ))}
          </ul>
          <button className="btn-primary mt-3" onClick={() => syncPrices(changed.map((l) => ({ variantId: l.variantId, unitPriceMillimes: l.unitPriceMillimes })))}>
            Accepter les nouveaux prix
          </button>
        </div>
      )}
      <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_380px] lg:gap-16">
        <ul className="min-w-0 divide-y divide-line border-y border-line" data-testid="cart-lines">
          {lines.map((l) => {
            const info = lineInfo(l.variantId);
            return (
              <li key={l.variantId} className="flex gap-4 py-5 sm:gap-6" data-testid={`line-${l.sku}`}>
                <img src={l.image ?? NO_PHOTO} alt="" className="photo h-28 w-28 shrink-0 rounded-[12px] sm:h-32 sm:w-32" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link to={`/produit/${l.productSlug}`} className="text-lg font-bold leading-snug text-navy hover:underline">{l.productName}</Link>
                  <span className="text-[15px] text-muted">{l.variantLabel}</span>
                  {info?.problem === "STOCK_INSUFFICIENT" && <span className="text-[15px] font-bold text-[#a32222]">Stock insuffisant : {info.available} disponible(s).</span>}
                  {info?.problem === "UNAVAILABLE" && <span className="text-[15px] font-bold text-[#a32222]">Article indisponible : retirez-le pour continuer.</span>}
                  <div className="mt-auto flex items-center gap-3 pt-2">
                    <label className="sr-only" htmlFor={`q-${l.variantId}`}>Quantité</label>
                    <select id={`q-${l.variantId}`} className="input !w-20 !py-2" value={l.quantity} onChange={(e) => setQuantity(l.variantId, Number(e.target.value))}>
                      {Array.from({ length: MAX_QTY }, (_, i) => i + 1).map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                    <button className="inline-flex min-h-11 items-center gap-1.5 px-1 text-[15px] font-bold text-navy hover:underline" onClick={() => remove(l.variantId)} data-testid={`remove-${l.sku}`}>
                      <Icon name="trash" className="h-4 w-4" /> Retirer
                    </button>
                  </div>
                </div>
                <span className="shrink-0 text-lg font-bold text-navy">{formatTnd((info?.unitPriceMillimes ?? l.unitPriceMillimes) * l.quantity)}</span>
              </li>
            );
          })}
        </ul>
        <aside className="h-fit rounded-[14px] bg-ice p-6 lg:sticky lg:top-24" aria-live="polite">
          <div className="flex items-baseline justify-between text-xl">
            <span className="font-bold text-navy">Sous-total</span>
            <span className="font-extrabold text-navy" data-testid="cart-subtotal">{quote ? formatTnd(quote.subtotalMillimes) : "…"}</span>
          </div>
          <p className="mt-2 text-[15px] text-muted">Livraison calculée à l'étape suivante selon votre gouvernorat.</p>
          {error && <p className="mt-2 text-[15px] text-[#a32222]">{error.message}</p>}
          <Link
            to="/commande"
            aria-disabled={blocking || changed.length > 0 || loading}
            className={`btn-primary mt-5 min-h-[52px] w-full !text-base ${blocking || changed.length > 0 ? "pointer-events-none opacity-50" : ""}`}
            data-testid="go-checkout"
          >
            Commander
          </Link>
          <p className="mt-4 flex items-center gap-2 text-[15px]"><Icon name="cash" className="h-5 w-5 text-turquoise-600" /> Paiement à la livraison</p>
        </aside>
      </div>
    </div>
  );
}
