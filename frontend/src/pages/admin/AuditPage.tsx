import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import type { AdminAuditEntry, Paginated } from "@/components/admin/adminTypes";
import { formatDateTime } from "@/components/admin/format";
import { DataTable, EmptyState, ErrorBox, PageHeader, Pagination, SearchInput, TableSkeleton, useDebounced } from "@/components/admin/ui";

function summarize(changes: AdminAuditEntry["changes"]): string {
  if (!changes || typeof changes !== "object") return "";
  const parts: string[] = [];
  for (const [k, v] of Object.entries(changes)) {
    if (v && typeof v === "object" && "from" in (v as object) && "to" in (v as object)) {
      const o = v as { from: unknown; to: unknown };
      parts.push(`${k} : ${JSON.stringify(o.from)} → ${JSON.stringify(o.to)}`);
    } else {
      parts.push(`${k} : ${JSON.stringify(v)}`);
    }
  }
  return parts.join(" · ");
}

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const da = useDebounced(action.trim());
  const qs = new URLSearchParams();
  if (da) qs.set("action", da);
  if (page > 1) qs.set("page", String(page));
  const { data, error, loading, reload } = useApi<Paginated<AdminAuditEntry>>(`/api/admin/audit${qs.toString() ? `?${qs}` : ""}`);
  const pageCount = data ? (data.pageCount ?? Math.max(1, Math.ceil(data.count / data.pageSize))) : 1;

  return (
    <>
      <PageHeader title="Journal" description="Traçabilité des actions sensibles : prix, stock, statuts, publication, droits, modèles 3D." />
      <div className="mb-4 flex">
        <SearchInput
          value={action}
          onChange={(v) => {
            setAction(v);
            setPage(1);
          }}
          placeholder="Filtrer par action (ex. order, stock, product.status)…"
          label="Filtrer par action"
        />
      </div>
      {error && <ErrorBox message={error.message} onRetry={reload} />}
      {loading && !data && <TableSkeleton cols={5} rows={10} />}
      {data && data.results.length === 0 && <EmptyState title="Aucune entrée" icon="shield" />}
      {data && data.results.length > 0 && (
        <div aria-busy={loading} className={loading ? "opacity-60" : ""}>
          <DataTable caption="Journal d'audit">
            <thead>
              <tr>
                <th>Date</th>
                <th>Auteur</th>
                <th>Action</th>
                <th>Cible</th>
                <th>Détails</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap text-xs text-muted">{formatDateTime(a.createdAt)}</td>
                  <td className="text-xs">
                    {a.actor ?? "Système"}
                    {a.ip && <span className="block text-muted">{a.ip}</span>}
                  </td>
                  <td className="font-mono text-xs font-bold text-navy">{a.action}</td>
                  <td className="text-xs">
                    {a.targetLabel || "—"}
                    <span className="block text-muted">
                      {a.targetType}
                      {a.targetId !== null && a.targetId !== "" && ` #${a.targetId}`}
                    </span>
                  </td>
                  <td className="max-w-md break-words font-mono text-xs text-muted">{summarize(a.changes)}</td>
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
