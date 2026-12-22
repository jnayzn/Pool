import { useEffect, useId, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useApi } from "@/hooks/useApi";
import { formatTnd } from "@/lib/money";
import { ORDER_STATUS_LABELS } from "@/lib/apiTypes";
import type { OrderStatus } from "@/lib/types";
import type { AdminOrderRow, Paginated } from "@/components/admin/adminTypes";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/admin/badges";
import { formatDateTime } from "@/components/admin/format";
import { Badge, DataTable, EmptyState, ErrorBox, PageHeader, Pagination, SearchInput, TableSkeleton, useDebounced } from "@/components/admin/ui";

export default function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") ?? "") as OrderStatus | "";
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  const [q, setQ] = useState(params.get("q") ?? "");
  const dq = useDebounced(q.trim());
  const statusId = useId();

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true, preventScrollReset: true });
  };

  useEffect(() => {
    if ((params.get("q") ?? "") !== dq) update({ q: dq, page: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);

  const qs = new URLSearchParams();
  if (status) qs.set("status", status);
  if (dq) qs.set("q", dq);
  if (page > 1) qs.set("page", String(page));
  const { data, error, loading, reload } = useApi<Paginated<AdminOrderRow>>(`/api/admin/orders${qs.toString() ? `?${qs}` : ""}`);
  const pageCount = data ? (data.pageCount ?? Math.max(1, Math.ceil(data.count / data.pageSize))) : 1;

  return (
    <>
      <PageHeader title="Commandes" description="Le statut de livraison et le statut d'encaissement sont suivis séparément." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={q} onChange={setQ} placeholder="N° de commande, nom, téléphone, e-mail…" label="Rechercher une commande" />
        <div>
          <label htmlFor={statusId} className="sr-only">
            Filtrer par statut
          </label>
          <select id={statusId} className="input w-auto" value={status} onChange={(e) => update({ status: e.target.value, page: "" })}>
            <option value="">Tous les statuts</option>
            {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <ErrorBox message={error.message} onRetry={reload} />}
      {loading && !data && <TableSkeleton cols={6} rows={8} />}
      {data && data.results.length === 0 && (
        <EmptyState title="Aucune commande" icon="cart">
          {status || dq ? "Aucune commande ne correspond à ces critères." : "Les commandes passées en boutique apparaîtront ici."}
        </EmptyState>
      )}
      {data && data.results.length > 0 && (
        <div aria-busy={loading} className={loading ? "opacity-60" : ""}>
          <p className="mb-2 text-sm text-muted">{data.count} commande(s)</p>
          <DataTable caption="Commandes">
            <thead>
              <tr>
                <th>N°</th>
                <th>Date</th>
                <th>Client</th>
                <th>Livraison</th>
                <th>Encaissement</th>
                <th className="text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((o) => (
                <tr key={o.id} className="hover:bg-ice/50">
                  <td>
                    <Link to={`/admin/commandes/${o.id}`} className="font-mono font-bold text-navy underline-offset-2 hover:underline">
                      {o.number}
                    </Link>
                    {o.isTest && (
                      <span className="ml-2">
                        <Badge tone="warning">Test</Badge>
                      </span>
                    )}
                  </td>
                  <td className="text-xs text-muted">{formatDateTime(o.createdAt)}</td>
                  <td>
                    {o.fullName}
                    <span className="block text-xs text-muted">
                      {o.phone} · {o.governorateName}
                    </span>
                  </td>
                  <td>
                    <OrderStatusBadge status={o.status} />
                  </td>
                  <td>
                    <PaymentStatusBadge status={o.paymentStatus} />
                  </td>
                  <td className="text-right font-semibold">{formatTnd(o.totalMillimes)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <Pagination page={data.page} pageCount={pageCount} onPage={(p) => update({ page: p > 1 ? String(p) : "" })} />
        </div>
      )}
    </>
  );
}
