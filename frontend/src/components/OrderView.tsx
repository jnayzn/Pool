import type { OrderPublic } from "@/lib/apiTypes";
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";

const STEPS = ["recue", "confirmee", "en_preparation", "expediee", "livree"] as const;

export function OrderView({ order }: { order: OrderPublic }) {
  const idx = STEPS.indexOf(order.status as (typeof STEPS)[number]);
  return (
    <div className="space-y-8">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="title-2">Commande {order.number}</p>
          <span className="rounded-full bg-turquoise-50 px-4 py-1.5 text-[15px] font-bold text-turquoise-600" data-testid="order-status">{order.statusLabel || ORDER_STATUS_LABELS[order.status]}</span>
        </div>
        {idx >= 0 && (
          <ol className="mt-5 grid grid-cols-5 gap-1.5 text-xs font-bold leading-tight sm:text-[15px]" aria-label="Suivi de livraison">
            {STEPS.map((s, i) => (
              <li key={s} className={i <= idx ? "text-navy" : "text-muted"}>
                <span className={`mb-2 block h-2.5 rounded-full ${i <= idx ? "bg-turquoise" : "bg-line"}`} />
                {ORDER_STATUS_LABELS[s]}
              </li>
            ))}
          </ol>
        )}
        <p className="mt-5 text-[15px] text-muted">Paiement à la livraison : {PAYMENT_STATUS_LABELS[order.paymentStatus].toLowerCase()}.</p>
      </div>
      <div className="grid gap-8 border-t border-line pt-6 text-[15px] md:grid-cols-2 md:gap-14">
        <div>
          <p className="title-3">Livraison</p>
          <p className="mt-2">{order.customer.fullName}<br />{order.customer.phone}<br />{order.customer.address}<br />{order.customer.postalCode} {order.customer.city}, {order.governorateName}</p>
        </div>
        <div>
          <p className="title-3">Articles</p>
          <ul className="mt-2 space-y-2">
            {order.items.map((i) => (
              <li key={i.sku} className="flex justify-between gap-2"><span>{i.quantity} × {i.productName} <span className="text-muted">({i.variantLabel})</span></span><span>{formatTnd(i.lineTotalMillimes)}</span></li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-line pt-3">
            <div className="flex justify-between"><dt>Sous-total</dt><dd>{formatTnd(order.subtotalMillimes)}</dd></div>
            {order.discountMillimes > 0 && <div className="flex justify-between"><dt>Remise</dt><dd>−{formatTnd(order.discountMillimes)}</dd></div>}
            <div className="flex justify-between"><dt>Livraison</dt><dd>{formatTnd(order.shippingMillimes)}</dd></div>
            <div className="flex justify-between pt-1 text-xl font-extrabold text-navy"><dt>Total</dt><dd data-testid="order-total">{formatTnd(order.totalMillimes)}</dd></div>
          </dl>
        </div>
      </div>
      {order.history.length > 0 && (
        <div className="border-t border-line pt-6 text-[15px]">
          <p className="title-3">Historique</p>
          <ul className="mt-2 space-y-1">
            {order.history.map((h, i) => (
              <li key={i}><span className="mr-4 text-muted">{new Date(h.at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</span>{ORDER_STATUS_LABELS[h.to]}{h.reason ? ` (${h.reason})` : ""}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
