import { useId, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { api } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { formatTnd } from "@/lib/money";
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/apiTypes";
import type { OrderStatus, PaymentStatus } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import type { AdminOrder } from "@/components/admin/adminTypes";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/admin/badges";
import { errorMessage, formatDateTime } from "@/components/admin/format";
import { Badge, DataTable, ErrorBox, Field, invalid, Notice, PageHeader, Skeleton, Spinner, useConfirm } from "@/components/admin/ui";

/** Transitions de livraison autorisées (repli si le serveur ne les fournit pas). */
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  recue: ["confirmee", "annulee"],
  confirmee: ["en_preparation", "annulee"],
  en_preparation: ["expediee", "annulee"],
  expediee: ["livree"],
  livree: ["retournee"],
  annulee: [],
  retournee: [],
};

const PAYMENT_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  en_attente: ["encaisse", "echec"],
  echec: ["en_attente", "encaisse"],
  encaisse: ["rembourse"],
  rembourse: [],
};

const ACTION_LABELS: Partial<Record<OrderStatus, string>> = {
  confirmee: "Confirmer",
  en_preparation: "Passer en préparation",
  expediee: "Marquer expédiée",
  livree: "Marquer livrée",
  annulee: "Annuler la commande",
  retournee: "Enregistrer un retour",
};

const ACTION_HELP: Partial<Record<OrderStatus, string>> = {
  annulee: "La réservation de stock sera libérée (une seule fois). Action irréversible.",
  expediee: "Le stock réservé sera sorti du stock physique.",
  retournee: "Le colis revient : la remise en stock n'aura lieu qu'après le contrôle du retour.",
};

const PAYMENT_ACTION_LABELS: Partial<Record<PaymentStatus, string>> = {
  encaisse: "Marquer encaissé",
  rembourse: "Marquer remboursé",
  echec: "Signaler un échec d'encaissement",
  en_attente: "Remettre en attente",
};

export default function OrderDetailPage() {
  const { id } = useParams();
  const { data: order, error, loading, reload } = useApi<AdminOrder>(`/api/admin/orders/${id}`);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { confirm, element: confirmDialog } = useConfirm();
  const toast = useToast((s) => s.show);

  if (loading && !order) {
    return (
      <div className="space-y-4" role="status" aria-label="Chargement de la commande">
        <Skeleton className="h-8 w-72" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }
  if (error && !order) {
    return (
      <>
        <PageHeader title="Commande" />
        <ErrorBox message={error.message} onRetry={reload} />
      </>
    );
  }
  if (!order) return null;

  const transitions = order.allowedTransitions ?? TRANSITIONS[order.status];
  const paymentTransitions = order.allowedPaymentTransitions ?? PAYMENT_TRANSITIONS[order.paymentStatus];

  async function changeStatus(to: OrderStatus) {
    const reason = await confirm({
      title: `${ACTION_LABELS[to] ?? ORDER_STATUS_LABELS[to]} — ${order!.number}`,
      message: (
        <>
          Statut de livraison : {ORDER_STATUS_LABELS[order!.status]} → <strong>{ORDER_STATUS_LABELS[to]}</strong>.
          {ACTION_HELP[to] && <span className="mt-2 block">{ACTION_HELP[to]}</span>}
        </>
      ),
      reason: true,
      reasonRequired: to === "annulee" || to === "retournee",
      reasonLabel: to === "annulee" || to === "retournee" ? "Motif (obligatoire)" : "Motif / commentaire",
      confirmLabel: ACTION_LABELS[to] ?? "Confirmer",
      danger: to === "annulee",
    });
    if (reason === null) return;
    setBusy(true);
    setActionError(null);
    try {
      await api(`/api/admin/orders/${order!.id}/status`, { method: "POST", json: { to, reason } });
      toast(`Commande ${order!.number} : ${ORDER_STATUS_LABELS[to]}.`);
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(false);
      reload();
    }
  }

  async function changePayment(status: PaymentStatus) {
    const ok = await confirm({
      title: PAYMENT_ACTION_LABELS[status] ?? PAYMENT_STATUS_LABELS[status],
      message: (
        <>
          Encaissement : {PAYMENT_STATUS_LABELS[order!.paymentStatus]} → <strong>{PAYMENT_STATUS_LABELS[status]}</strong>
          {status === "encaisse" && <span className="mt-2 block">Confirmez que le montant de {formatTnd(order!.totalMillimes)} a bien été reçu.</span>}
          {status === "rembourse" && <span className="mt-2 block">Confirmez que le client a été remboursé.</span>}
        </>
      ),
      confirmLabel: "Confirmer",
    });
    if (ok === null) return;
    setBusy(true);
    setActionError(null);
    try {
      await api(`/api/admin/orders/${order!.id}/payment`, { method: "POST", json: { status } });
      toast(`Encaissement : ${PAYMENT_STATUS_LABELS[status]}.`);
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(false);
      reload();
    }
  }

  const c = order.customer;

  return (
    <>
      {confirmDialog}
      <Link to="/admin/commandes" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-pool hover:underline">
        <Icon name="chevron" className="h-4 w-4 rotate-180" /> Commandes
      </Link>
      <PageHeader
        title={`Commande ${order.number}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            Passée le {formatDateTime(order.createdAt)}
            {order.isTest && <Badge tone="warning">Commande de test (exclue des statistiques)</Badge>}
          </span>
        }
      />
      {actionError && (
        <div className="mb-4">
          <ErrorBox message={actionError} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Livraison et encaissement : deux statuts distincts */}
          <div className="grid gap-4 sm:grid-cols-2">
            <section className="card p-5" aria-labelledby="ship-title">
              <h2 id="ship-title" className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted">
                <Icon name="truck" className="h-4 w-4" /> Livraison
              </h2>
              <div className="mt-2">
                <OrderStatusBadge status={order.status} />
              </div>
              {order.shippedAt && <p className="mt-2 text-xs text-muted">Expédiée le {formatDateTime(order.shippedAt)}</p>}
              {order.stockReleasedAt && <p className="mt-1 text-xs text-muted">Réservation libérée le {formatDateTime(order.stockReleasedAt)}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {transitions.length === 0 && <p className="text-sm text-muted">Aucune transition possible : statut final.</p>}
                {transitions.map((to) => (
                  <button
                    key={to}
                    type="button"
                    disabled={busy}
                    className={to === "annulee" ? "btn bg-red-50 px-3 py-1.5 text-sm text-red-800 ring-1 ring-red-200 hover:bg-red-100" : "btn-primary px-3 py-1.5 text-sm"}
                    onClick={() => changeStatus(to)}
                  >
                    {ACTION_LABELS[to] ?? ORDER_STATUS_LABELS[to]}
                  </button>
                ))}
              </div>
            </section>
            <section className="card p-5" aria-labelledby="pay-title">
              <h2 id="pay-title" className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted">
                <Icon name="check" className="h-4 w-4" /> Encaissement
              </h2>
              <div className="mt-2">
                <PaymentStatusBadge status={order.paymentStatus} />
              </div>
              <p className="mt-2 text-xs text-muted">
                Mode : {order.paymentMethod === "cod" ? "paiement à la livraison" : order.paymentMethod === "online_simulated" ? "paiement en ligne (simulé)" : order.paymentMethod}
                {order.paymentReference && ` · réf. ${order.paymentReference}`}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {paymentTransitions.length === 0 && <p className="text-sm text-muted">Aucun changement possible.</p>}
                {paymentTransitions.map((s) => (
                  <button key={s} type="button" disabled={busy} className={s === "encaisse" ? "btn-accent px-3 py-1.5 text-sm" : "btn-ghost px-3 py-1.5 text-sm"} onClick={() => changePayment(s)}>
                    {PAYMENT_ACTION_LABELS[s] ?? PAYMENT_STATUS_LABELS[s]}
                  </button>
                ))}
              </div>
            </section>
          </div>

          {order.status === "retournee" && <ReturnInspection order={order} onDone={reload} />}

          <section aria-labelledby="items-title">
            <h2 id="items-title" className="mb-2 text-lg font-extrabold text-navy">
              Articles
            </h2>
            <p className="mb-2 text-xs text-muted">Prix figés au moment de la commande : une modification ultérieure du catalogue ne les change pas.</p>
            <DataTable caption="Articles de la commande">
              <thead>
                <tr>
                  <th>Article</th>
                  <th>SKU</th>
                  <th className="text-right">Prix unitaire</th>
                  <th className="text-right">Qté</th>
                  <th className="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((it, i) => (
                  <tr key={`${it.sku}-${i}`}>
                    <td>
                      {it.productName}
                      <span className="block text-xs text-muted">{it.variantLabel}</span>
                    </td>
                    <td className="font-mono text-xs">{it.sku}</td>
                    <td className="text-right">{formatTnd(it.unitPriceMillimes)}</td>
                    <td className="text-right">{it.quantity}</td>
                    <td className="text-right font-semibold">{formatTnd(it.lineTotalMillimes)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="text-sm [&_td]:px-4 [&_td]:py-2">
                <tr className="border-t border-navy/10">
                  <td colSpan={4} className="text-right text-muted">
                    Sous-total
                  </td>
                  <td className="text-right">{formatTnd(order.subtotalMillimes)}</td>
                </tr>
                {order.discountMillimes > 0 && (
                  <tr>
                    <td colSpan={4} className="text-right text-muted">
                      Remise{order.promoCode && ` (${order.promoCode})`}
                    </td>
                    <td className="text-right">−{formatTnd(order.discountMillimes)}</td>
                  </tr>
                )}
                <tr>
                  <td colSpan={4} className="text-right text-muted">
                    Livraison ({order.governorateName})
                  </td>
                  <td className="text-right">{formatTnd(order.shippingMillimes)}</td>
                </tr>
                <tr>
                  <td colSpan={4} className="text-right font-bold text-navy">
                    Total
                  </td>
                  <td className="text-right text-lg font-extrabold text-navy">{formatTnd(order.totalMillimes)}</td>
                </tr>
              </tfoot>
            </DataTable>
          </section>
        </div>

        <div className="space-y-6">
          <section className="card p-5" aria-labelledby="cust-title">
            <h2 id="cust-title" className="mb-3 text-lg font-extrabold text-navy">
              Client
            </h2>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-muted">Nom</dt>
                <dd className="font-semibold">{c.fullName}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Téléphone</dt>
                <dd>
                  <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="text-pool hover:underline">
                    {c.phone}
                  </a>
                </dd>
              </div>
              {c.email && (
                <div>
                  <dt className="text-xs text-muted">E-mail</dt>
                  <dd className="break-all">{c.email}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-muted">Adresse de livraison</dt>
                <dd>
                  {c.address}
                  <br />
                  {c.postalCode} {c.city}
                  <br />
                  {order.governorateName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Compte</dt>
                <dd>{order.userId ? `Client inscrit (n°${order.userId})` : "Commande invité"}</dd>
              </div>
              {order.tryonSessionId && (
                <div>
                  <dt className="text-xs text-muted">Cabine 3D</dt>
                  <dd>Commande précédée d'un essayage</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="card p-5" aria-labelledby="hist-title">
            <h2 id="hist-title" className="mb-3 text-lg font-extrabold text-navy">
              Historique
            </h2>
            {order.history.length === 0 ? (
              <p className="text-sm text-muted">Aucun événement.</p>
            ) : (
              <ol className="relative space-y-4 border-l-2 border-turquoise/40 pl-5">
                {order.history.map((h, i) => (
                  <li key={i} className="relative">
                    <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full bg-turquoise ring-4 ring-white" aria-hidden="true" />
                    <p className="text-sm font-semibold text-navy">
                      {h.from ? `${ORDER_STATUS_LABELS[h.from]} → ` : ""}
                      {ORDER_STATUS_LABELS[h.to] ?? h.to}
                    </p>
                    <p className="text-xs text-muted">
                      {formatDateTime(h.at)}
                      {h.actor && ` · ${h.actor}`}
                    </p>
                    {h.reason && <p className="mt-1 text-sm">« {h.reason} »</p>}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function ReturnInspection({ order, onDone }: { order: AdminOrder; onDone: () => void }) {
  const [restock, setRestock] = useState<"" | "yes" | "no">("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ restock?: string; reason?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast((s) => s.show);
  const uid = useId();

  if (order.returnInspectedAt) {
    return (
      <Notice tone="success">
        Retour contrôlé le {formatDateTime(order.returnInspectedAt)} —{" "}
        {order.returnRestocked ? "articles remis en stock." : "articles non remis en stock."}
      </Notice>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!restock) errs.restock = "Indiquez si les articles peuvent être remis en stock.";
    if (reason.trim().length < 3) errs.reason = "Décrivez le résultat du contrôle (3 caractères minimum).";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setError(null);
    try {
      await api(`/api/admin/orders/${order.id}/return-inspection`, { method: "POST", json: { restock: restock === "yes", reason: reason.trim() } });
      toast("Contrôle du retour enregistré.");
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card border-2 border-amber-300 p-5" aria-labelledby={`${uid}-t`}>
      <h2 id={`${uid}-t`} className="text-lg font-extrabold text-navy">
        Contrôle du retour
      </h2>
      <p className="mb-4 text-sm text-muted">Les articles ne sont remis en stock qu'après ce contrôle. Choix définitif.</p>
      <form onSubmit={submit} noValidate className="space-y-4">
        <fieldset aria-describedby={errors.restock ? `${uid}-rs-error` : undefined}>
          <legend className="label">Remise en stock</legend>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name={`${uid}-rs`} className="accent-turquoise" checked={restock === "yes"} onChange={() => setRestock("yes")} /> Oui, articles revendables
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name={`${uid}-rs`} className="accent-turquoise" checked={restock === "no"} onChange={() => setRestock("no")} /> Non (abîmés, hygiène…)
            </label>
          </div>
          {errors.restock && (
            <p id={`${uid}-rs-error`} className="mt-1 text-xs font-semibold text-red-700">
              {errors.restock}
            </p>
          )}
        </fieldset>
        <Field label="Motif / constat" htmlFor={`${uid}-r`} error={errors.reason} required>
          <textarea id={`${uid}-r`} className="input min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} {...invalid(`${uid}-r`, errors.reason)} />
        </Field>
        {error && <ErrorBox message={error} />}
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving && <Spinner />} Enregistrer le contrôle
        </button>
      </form>
    </section>
  );
}
