import { useId, useState } from "react";
import { Link } from "react-router";
import { useApi } from "@/hooks/useApi";
import { formatTnd } from "@/lib/money";
import type { ProductStatus } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { PRODUCT_STATUS_LABELS, SLOT_LABELS, type AdminProductRow } from "@/components/admin/adminTypes";
import { ProductStatusBadge } from "@/components/admin/badges";
import { formatDateTime } from "@/components/admin/format";
import { Badge, DataTable, EmptyState, ErrorBox, PageHeader, SearchInput, TableSkeleton, useDebounced } from "@/components/admin/ui";

export default function ProductsPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<ProductStatus | "">("");
  const statusId = useId();
  const dq = useDebounced(q.trim());
  const params = new URLSearchParams();
  if (dq) params.set("q", dq);
  if (status) params.set("status", status);
  const qs = params.toString();
  const { data, error, loading, reload } = useApi<AdminProductRow[]>(`/api/admin/products${qs ? `?${qs}` : ""}`);

  return (
    <>
      <PageHeader
        title="Produits"
        description="« En vente » (statut actif) et « Prêt pour la cabine » (essayage 3D) sont deux réglages indépendants."
        actions={
          <Link to="/admin/produits/nouveau" className="btn-accent">
            <Icon name="plus" className="h-4 w-4" /> Nouveau produit
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={q} onChange={setQ} placeholder="Rechercher un produit par nom…" label="Rechercher un produit" />
        <div>
          <label htmlFor={statusId} className="sr-only">
            Filtrer par statut
          </label>
          <select id={statusId} className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as ProductStatus | "")}>
            <option value="">Tous les statuts</option>
            {(Object.keys(PRODUCT_STATUS_LABELS) as ProductStatus[]).map((s) => (
              <option key={s} value={s}>
                {PRODUCT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <ErrorBox message={error.message} onRetry={reload} />}
      {loading && !data && <TableSkeleton cols={6} />}
      {data && data.length === 0 && (
        <EmptyState title="Aucun produit">
          {dq || status ? "Aucun produit ne correspond à ces filtres." : "Créez votre premier produit : il restera en brouillon tant que vous ne le publiez pas."}
        </EmptyState>
      )}
      {data && data.length > 0 && (
        <div aria-busy={loading} className={loading ? "opacity-60" : ""}>
          <DataTable caption="Liste des produits">
            <thead>
              <tr>
                <th>Produit</th>
                <th>Catégorie / marque</th>
                <th>En vente</th>
                <th>Cabine 3D</th>
                <th className="text-right">Prix dès</th>
                <th className="text-right">Disponible</th>
                <th>Modifié</th>
              </tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.id} className="hover:bg-ice/50">
                  <td>
                    <div className="flex items-center gap-3">
                      {p.image ? <img src={p.image} alt="" loading="lazy" className="photo h-12 w-12 shrink-0 rounded-[8px]" /> : <span className="h-12 w-12 shrink-0 rounded-[8px] bg-photo" />}
                      <div>
                        <Link to={`/admin/produits/${p.id}`} className="text-[15px] font-bold text-navy underline-offset-2 hover:underline">
                          {p.name}
                        </Link>
                        <span className="block text-xs text-muted">
                          {p.variantCount} variante(s){p.archivedVariantCount > 0 && `, ${p.archivedVariantCount} archivée(s)`}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="text-muted">
                    {p.category.name}
                    <span className="block text-xs">{p.brand.name}</span>
                  </td>
                  <td>
                    <ProductStatusBadge status={p.status} />
                  </td>
                  <td>
                    {p.tryOnSlot ? (
                      p.tryOnReady ? (
                        <Badge tone="accent" title="Visible dans la cabine d'essayage">
                          <Icon name="cube" className="h-3 w-3" /> Prêt · {SLOT_LABELS[p.tryOnSlot]}
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Non prêt · {SLOT_LABELS[p.tryOnSlot]}</Badge>
                      )
                    ) : (
                      <span className="text-xs text-muted">Non essayable</span>
                    )}
                  </td>
                  <td className="text-right">{p.priceFromMillimes === null ? "—" : formatTnd(p.priceFromMillimes)}</td>
                  <td className="text-right">
                    {p.variantCount === 0 ? <Badge tone="warning">Aucune variante</Badge> : p.available}
                  </td>
                  <td className="text-xs text-muted">{formatDateTime(p.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
    </>
  );
}
