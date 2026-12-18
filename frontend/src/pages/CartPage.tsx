import { Link } from "react-router";
import { Icon } from "@/components/ui/Icon";
import { useQuote } from "@/hooks/useQuote";
import { formatTnd } from "@/lib/money";
import { MAX_QTY, useCart } from "@/store/cart";

export default function CartPage() {
  const { lines, setQuantity, remove, syncPrices } = useCart();
  const { quote, error, loading } = useQuote(lines, null, null);

  if (lines.length === 0) {
    return (
      <div className="container-aqua py-20 text-center">
        <h1 className="text-3xl font-extrabold text-navy">Votre panier est vide</h1>
        <p className="mt-2 text-muted">Composez votre ensemble dans la cabine 3D ou parcourez la boutique.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to="/cabine" className="btn-accent">Cabine 3D</Link>
          <Link to="/boutique" className="btn-primary">Boutique</Link>
        </div>
      </div>
    );
  }

  const lineInfo = (variantId: string) => quote?.lines.find((l) => l.variantId === variantId);
  const changed = quote?.lines.filter((l) => l.priceChanged) ?? [];
  const blocking = quote?.lines.some((l) => l.problem) ?? false;

  return (
    <div className="container-aqua py-8">
      <h1 className="text-3xl font-extrabold text-navy">Panier</h1>
      {changed.length > 0 && (
        <div role="alert" className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="font-bold">Certains prix ont changé depuis votre ajout :</p>
          <ul className="mt-1 list-inside list-disc text-sm">
            {changed.map((l) => (
              <li key={l.variantId}>
                {l.productName} ({l.variantLabel}) : {formatTnd(l.previousUnitPriceMillimes ?? 0)} → <strong>{formatTnd(l.unitPriceMillimes)}</strong>
              </li>
            ))}
          </ul>
          <button className="btn-primary mt-3 !py-2 text-sm" onClick={() => syncPrices(changed.map((l) => ({ variantId: l.variantId, unitPriceMillimes: l.unitPriceMillimes })))}>
            Accepter les nouveaux prix
          </button>
        </div>
      )}
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_360px]">
        <ul className="divide-y divide-navy/10" data-testid="cart-lines">
          {lines.map((l) => {
            const info = lineInfo(l.variantId);
            return (
              <li key={l.variantId} className="flex gap-4 py-4" data-testid={`line-${l.sku}`}>
                <img src={l.image ?? ""} alt="" className="h-24 w-24 shrink-0 rounded-2xl bg-ice object-contain p-1" />
                <div className="flex flex-1 flex-col">
                  <Link to={`/produit/${l.productSlug}`} className="font-bold text-navy hover:underline">{l.productName}</Link>
                  <span className="text-sm text-muted">{l.variantLabel} · réf. {l.sku}</span>
                  {info?.problem === "STOCK_INSUFFICIENT" && <span className="text-sm font-semibold text-red-700">Stock insuffisant : {info.available} disponible(s).</span>}
                  {info?.problem === "UNAVAILABLE" && <span className="text-sm font-semibold text-red-700">Article indisponible — retirez-le pour continuer.</span>}
                  <div className="mt-auto flex items-center gap-3 pt-2">
                    <label className="sr-only" htmlFor={`q-${l.variantId}`}>Quantité</label>
                    <select id={`q-${l.variantId}`} className="input !w-20 !py-1.5" value={l.quantity} onChange={(e) => setQuantity(l.variantId, Number(e.target.value))}>
                      {Array.from({ length: MAX_QTY }, (_, i) => i + 1).map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                    <button className="inline-flex items-center gap-1 text-sm font-semibold text-red-700 hover:underline" onClick={() => remove(l.variantId)} data-testid={`remove-${l.sku}`}>
                      <Icon name="trash" className="h-4 w-4" /> Retirer
                    </button>
                  </div>
                </div>
                <span className="font-bold text-navy">{formatTnd((info?.unitPriceMillimes ?? l.unitPriceMillimes) * l.quantity)}</span>
              </li>
            );
          })}
        </ul>
        <aside className="card h-fit p-5" aria-live="polite">
          <div className="flex justify-between text-lg">
            <span className="font-bold text-navy">Sous-total</span>
            <span className="font-extrabold text-navy" data-testid="cart-subtotal">{quote ? formatTnd(quote.subtotalMillimes) : "…"}</span>
          </div>
          <p className="mt-1 text-sm text-muted">Livraison calculée à l'étape suivante selon votre gouvernorat.</p>
          {error && <p className="mt-2 text-sm text-red-700">{error.message}</p>}
          <Link
            to="/commande"
            aria-disabled={blocking || changed.length > 0 || loading}
            className={`btn-primary mt-4 w-full !py-3 ${blocking || changed.length > 0 ? "pointer-events-none opacity-50" : ""}`}
            data-testid="go-checkout"
          >
            Commander
          </Link>
          <p className="mt-3 text-xs text-muted">Paiement à la livraison. Prix et stock vérifiés par le serveur à la confirmation.</p>
        </aside>
      </div>
    </div>
  );
}
