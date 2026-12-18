import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import type { AdminCustomer, Paginated } from "@/components/admin/adminTypes";
import { formatDate, formatDateTime } from "@/components/admin/format";
import { Badge, DataTable, EmptyState, ErrorBox, PageHeader, Pagination, SearchInput, TableSkeleton, useDebounced } from "@/components/admin/ui";

export default function CustomersPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q.trim());
  const qs = new URLSearchParams();
  if (dq) qs.set("q", dq);
  if (page > 1) qs.set("page", String(page));
  const { data, error, loading, reload } = useApi<Paginated<AdminCustomer>>(`/api/admin/customers${qs.toString() ? `?${qs}` : ""}`);
  const pageCount = data ? (data.pageCount ?? Math.max(1, Math.ceil(data.count / data.pageSize))) : 1;

  return (
    <>
      <PageHeader title="Clients" description="Comptes inscrits. Les commandes invité n'apparaissent pas ici (voir Commandes)." />
      <div className="mb-4 flex">
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder="Nom, e-mail ou téléphone…"
          label="Rechercher un client"
        />
      </div>
      {error && <ErrorBox message={error.message} onRetry={reload} />}
      {loading && !data && <TableSkeleton cols={5} rows={8} />}
      {data && data.results.length === 0 && <EmptyState title="Aucun client" icon="users">{dq ? "Aucun compte ne correspond à la recherche." : undefined}</EmptyState>}
      {data && data.results.length > 0 && (
        <div aria-busy={loading} className={loading ? "opacity-60" : ""}>
          <p className="mb-2 text-sm text-muted">{data.count} compte(s)</p>
          <DataTable caption="Clients">
            <thead>
              <tr>
                <th>Nom</th>
                <th>Contact</th>
                <th>Rôle</th>
                <th className="text-right">Commandes</th>
                <th>Inscription</th>
                <th>Dernière connexion</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((u) => (
                <tr key={u.id}>
                  <td className="font-semibold text-navy">
                    {u.fullName || "—"}
                    {!u.isActive && (
                      <span className="ml-2">
                        <Badge tone="danger">Désactivé</Badge>
                      </span>
                    )}
                  </td>
                  <td>
                    <span className="break-all">{u.email}</span>
                    <span className="block text-xs text-muted">{u.phone}</span>
                  </td>
                  <td>{u.role === "admin" ? <Badge tone="accent">Administrateur</Badge> : <Badge>Client</Badge>}</td>
                  <td className="text-right">{u.orderCount ?? "—"}</td>
                  <td className="text-xs text-muted">{formatDate(u.dateJoined)}</td>
                  <td className="text-xs text-muted">{formatDateTime(u.lastLogin)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <Pagination page={data.page} pageCount={pageCount} onPage={setPage} />
        </div>
      )}
    </>
  );
}
