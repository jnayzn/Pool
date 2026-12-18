import type { OrderPublic } from "@/lib/apiTypes";
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";

const STEPS = ["recue", "confirmee", "en_preparation", "expediee", "livree"] as const;

export function OrderView({ order }: { order: OrderPublic }) {
  const idx = STEPS.indexOf(order.status as (typeof STEPS)[number]);
  return (
    <div className="space-y-6">
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-lg font-extrabold text-navy">Commande {order.number}</p>
          <span className="rounded-full bg-turquoise-50 px-3 py-1 text-sm font-bold text-turquoise-600" data-testid="order-status">{order.statusLabel || ORDER_STATUS_LABELS[order.status]}</span>
        </div>
        {idx >= 0 && (
          <ol className="mt-4 grid grid-cols-5 gap-1 text-center text-[11px] font-semibold sm:text-xs" aria-label="Suivi de livraison">
            {STEPS.map((s, i) => (
              <li key={s} className={i <= idx ? "text-navy" : "text-muted"}>
                <span className={`mx-auto mb-1 block h-2 rounded-full ${i <= idx ? "bg-turquoise" : "bg-navy/10"}`} />
                {ORDER_STATUS_LABELS[s]}
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-sm text-muted">Paiement : {PAYMENT_STATUS_LABELS[order.paymentStatus]} — à la livraison.</p>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="card p-5 text-sm">
          <p className="font-bold text-navy">Livraison</p>
          <p className="mt-2">{order.customer.fullName}<br />{order.customer.phone}<br />{order.customer.address}<br />{order.customer.postalCode} {order.customer.city}, {order.governorateName}</p>
        </div>
        <div className="card p-5 text-sm">
          <ul className="space-y-1.5">
            {order.items.map((i) => (
              <li key={i.sku} className="flex justify-between gap-2"><span>{i.quantity} × {i.productName} <span className="text-muted">({i.variantLabel})</span></span><span>{formatTnd(i.lineTotalMillimes)}</span></li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-navy/10 pt-2">
            <div className="flex justify-between"><dt>Sous-total</dt><dd>{formatTnd(order.subtotalMillimes)}</dd></div>
            {order.discountMillimes > 0 && <div className="flex justify-between"><dt>Remise</dt><dd>−{formatTnd(order.discountMillimes)}</dd></div>}
            <div className="flex justify-between"><dt>Livraison</dt><dd>{formatTnd(order.shippingMillimes)}</dd></div>
            <div className="flex justify-between text-base font-extrabold text-navy"><dt>Total</dt><dd data-testid="order-total">{formatTnd(order.totalMillimes)}</dd></div>
          </dl>
        </div>
      </div>
      {order.history.length > 0 && (
        <div className="card p-5 text-sm">
          <p className="font-bold text-navy">Historique</p>
          <ul className="mt-2 space-y-1">
            {order.history.map((h, i) => (
              <li key={i}>{new Date(h.at).toLocaleString("fr-TN")} — {ORDER_STATUS_LABELS[h.to]}{h.reason ? ` (${h.reason})` : ""}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
