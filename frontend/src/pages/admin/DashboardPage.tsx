import { useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useApi } from "@/hooks/useApi";
import { formatTnd } from "@/lib/money";
import { ORDER_STATUS_LABELS } from "@/lib/apiTypes";
import type { OrderStatus } from "@/lib/types";
import type { AdminStats } from "@/components/admin/adminTypes";
import { formatDate, isoDay } from "@/components/admin/format";
import { Badge, DataTable, EmptyState, ErrorBox, Notice, PageHeader, Skeleton } from "@/components/admin/ui";

const PRESETS = [
  { days: 7, label: "7 jours" },
  { days: 30, label: "30 jours" },
  { days: 90, label: "90 jours" },
];

function rangeFor(days: number) {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - (days - 1));
  return { from: isoDay(from), to: isoDay(to) };
}

export default function DashboardPage() {
  const [range, setRange] = useState(() => rangeFor(30));
  const [preset, setPreset] = useState<number | null>(30);
  const fromId = useId();
  const toId = useId();
  const path = useMemo(() => `/api/admin/stats?from=${range.from}&to=${range.to}`, [range]);
  const { data, error, loading, reload } = useApi<AdminStats>(range.from && range.to ? path : null);

  return (
    <>
      <PageHeader title="Tableau de bord" description="Indicateurs de la boutique et de la cabine d'essayage 3D." />

      <section aria-label="Période" className="card mb-6 flex flex-wrap items-end gap-3 p-4">
        <div role="group" aria-label="Périodes prédéfinies" className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.days}
              type="button"
              aria-pressed={preset === p.days}
              className={preset === p.days ? "btn-primary px-3 py-1.5 text-sm" : "btn-ghost px-3 py-1.5 text-sm"}
              onClick={() => {
                setPreset(p.days);
                setRange(rangeFor(p.days));
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div>
          <label htmlFor={fromId} className="label">
            Du
          </label>
          <input
            id={fromId}
            type="date"
            className="input py-1.5"
            value={range.from}
            max={range.to}
            onChange={(e) => {
              setPreset(null);
              setRange((r) => ({ ...r, from: e.target.value }));
            }}
          />
        </div>
        <div>
          <label htmlFor={toId} className="label">
            Au
          </label>
          <input
            id={toId}
            type="date"
            className="input py-1.5"
            value={range.to}
            min={range.from}
            onChange={(e) => {
              setPreset(null);
              setRange((r) => ({ ...r, to: e.target.value }));
            }}
          />
        </div>
      </section>

      {error && <ErrorBox message={error.message} onRetry={reload} />}

      {loading && !data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" role="status" aria-label="Chargement des indicateurs">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card space-y-3 p-5">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-8 w-2/3" />
            </div>
          ))}
        </div>
      )}

      {data && (
        <div className={loading ? "opacity-60 transition" : "transition"} aria-busy={loading}>
          <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
            Période affichée : <strong className="text-navy">du {formatDate(data.from)} au {formatDate(data.to)}</strong>
            {data.testOrdersExcluded ? (
              <Badge tone="info">Tests internes exclus</Badge>
            ) : (
              <Badge tone="warning">Tests internes inclus</Badge>
            )}
          </p>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Commandes en attente" value={String(data.pendingOrders)} hint="Reçues, confirmées ou en préparation (toutes dates)">
              <Link to="/admin/commandes?status=recue" className="text-sm font-bold text-pool underline-offset-2 hover:underline">
                Traiter les commandes reçues
              </Link>
            </Kpi>
            <Kpi
              label="Ventes encaissées"
              value={formatTnd(data.collectedSalesMillimes)}
              hint={`${data.collectedOrders} commande(s) au statut de paiement « Encaissé » sur la période`}
            />
            <Kpi label="Commandes passées" value={String(data.ordersInPeriod)} hint="Sur la période, quel que soit leur statut" />
            <Kpi
              label="Essayages suivis d'une commande"
              value={data.tryOnConversionRate === null ? "—" : `${Math.round(data.tryOnConversionRate * 1000) / 10} %`}
              hint={`${data.tryOnSessionsWithOrder} session(s) suivie(s) d'une commande sur ${data.tryOnSessions} session(s) avec essayage`}
            />
          </div>

          {Object.keys(data.ordersByStatus).length > 0 && (
            <section className="mt-6" aria-labelledby="by-status">
              <h2 id="by-status" className="mb-2 text-lg font-extrabold text-navy">
                Commandes de la période par statut
              </h2>
              <ul className="flex flex-wrap gap-2">
                {Object.entries(data.ordersByStatus).map(([s, n]) => (
                  <li key={s} className="chip shadow-none ring-1 ring-navy/10">
                    {ORDER_STATUS_LABELS[s as OrderStatus] ?? s} : {n}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-8 grid gap-6 xl:grid-cols-2">
            <section aria-labelledby="stock-alerts">
              <h2 id="stock-alerts" className="mb-1 text-lg font-extrabold text-navy">
                Alertes de stock
              </h2>
              <p className="mb-3 text-sm text-muted">
                Variantes en vente avec un stock disponible ≤ {data.stockAlertThreshold} (disponible = physique − réservé).
              </p>
              {data.stockAlerts.length === 0 ? (
                <EmptyState title="Aucune alerte de stock" icon="check" />
              ) : (
                <DataTable caption="Alertes de stock">
                  <thead>
                    <tr>
                      <th>Référence</th>
                      <th>Produit</th>
                      <th className="text-right">Disponible</th>
                      <th className="text-right">Physique / réservé</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.stockAlerts.map((a) => (
                      <tr key={a.variantId}>
                        <td className="font-mono text-xs">{a.sku}</td>
                        <td>
                          {a.productName}
                          <span className="block text-xs text-muted">{a.label}</span>
                        </td>
                        <td className="text-right">
                          <Badge tone={a.available === 0 ? "danger" : "warning"}>{a.available}</Badge>
                        </td>
                        <td className="text-right text-muted">
                          {a.onHand} / {a.reserved}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </section>

            <section aria-labelledby="top-tried">
              <h2 id="top-tried" className="mb-1 text-lg font-extrabold text-navy">
                Références les plus essayées
              </h2>
              <p className="mb-3 text-sm text-muted">Nombre de sessions distinctes de la cabine 3D ayant affiché ou sélectionné la référence.</p>
              {data.topTriedVariants.length === 0 ? (
                <EmptyState title="Aucun essayage sur la période" icon="cube" />
              ) : (
                <DataTable caption="Références les plus essayées">
                  <thead>
                    <tr>
                      <th>Référence</th>
                      <th>Produit</th>
                      <th className="text-right">Sessions</th>
                      <th className="text-right">Événements</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topTriedVariants.map((t) => (
                      <tr key={t.variantId}>
                        <td className="font-mono text-xs">{t.sku}</td>
                        <td>{t.productName}</td>
                        <td className="text-right font-bold">{t.sessions}</td>
                        <td className="text-right text-muted">{t.events}</td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </section>
          </div>

          <div className="mt-6">
            <Notice>
              Les commandes de test internes (mode démonstration) sont exclues de ces indicateurs. « Ventes encaissées » ne compte que
              l'argent effectivement reçu (paiement à la livraison encaissé), pas les commandes livrées non encaissées.
            </Notice>
          </div>
        </div>
      )}
    </>
  );
}

function Kpi({ label, value, hint, children }: { label: string; value: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col gap-1 p-5">
      <span className="text-sm font-semibold text-muted">{label}</span>
      <span className="text-3xl font-extrabold text-navy">{value}</span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
      {children}
    </div>
  );
}
