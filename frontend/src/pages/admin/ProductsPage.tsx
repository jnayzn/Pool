import { useId, useState } from "react";
import { Link } from "react-router";
import { useApi } from "@/hooks/useApi";
import { formatTnd } from "@/lib/money";
import type { ProductStatus } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { PRODUCT_STATUS_LABELS, SLOT_LABELS, type AdminProductRow } from "@/components/admin/adminTypes";
import { ProductStatusBadge } from "@/components/admin/badges";
import { formatDateTime } from "@/components/admin/format";
import { errorMessage } from "@/components/admin/format";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { Badge, DataTable, EmptyState, ErrorBox, PageHeader, SearchInput, TableSkeleton, useConfirm, useDebounced } from "@/components/admin/ui";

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

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const toast = useToast((s) => s.show);
  const { confirm, element: confirmDialog } = useConfirm();
  const rows = (data ?? []).filter((p) => selected.has(p.id));
  const demos = (data ?? []).filter((p) => p.demo && p.status !== "archived");
  const toggle = (id: number) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  async function setStatusOfSelection(next: ProductStatus) {
    const n = rows.length;
    const archive = next === "archived";
    const ok = await confirm({
      title: `${archive ? "Archiver" : "Mettre en vente"} ${n} article${n > 1 ? "s" : ""} ?`,
      message: archive
        ? "Ils disparaissent de la boutique et de la cabine. Les commandes passées restent intactes et vous pourrez les remettre en vente."
        : "Ils deviennent visibles dans la boutique avec leurs variantes actives.",
      confirmLabel: archive ? "Archiver" : "Mettre en vente",
      danger: archive,
    });
    if (ok === null) return;
    setBusy(true);
    const failed: string[] = [];
    for (const p of rows) {
      if (!archive && p.variantCount === 0) {
        failed.push(`${p.name} : aucune variante`);
        continue;
      }
      try {
        await api(`/api/admin/products/${p.id}`, { method: "PATCH", json: { status: next } });
      } catch (e) {
        failed.push(`${p.name} : ${errorMessage(e)}`);
      }
    }
    setBusy(false);
    setSelected(new Set());
    if (failed.length) toast(`${n - failed.length} sur ${n} modifiés. ${failed.join(" ; ")}`, { tone: "error" });
    else toast(archive ? `${n} article${n > 1 ? "s archivés" : " archivé"}.` : `${n} article${n > 1 ? "s" : ""} en vente.`);
    reload();
  }

  return (
    <>
      {confirmDialog}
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
      {rows.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-[12px] bg-navy px-4 py-3 text-white" role="region" aria-label="Actions sur la sélection">
          <p className="mr-auto font-bold">{rows.length} article{rows.length > 1 ? "s" : ""} sélectionné{rows.length > 1 ? "s" : ""}</p>
          <button type="button" className="btn-ghost !min-h-10 !px-4" disabled={busy} onClick={() => setStatusOfSelection("active")}>Mettre en vente</button>
          <button type="button" className="btn-ghost !min-h-10 !px-4" disabled={busy} onClick={() => setStatusOfSelection("archived")}>Archiver</button>
          <button type="button" className="px-2 font-semibold underline underline-offset-4" onClick={() => setSelected(new Set())}>Annuler</button>
        </div>
      ) : (
        demos.length > 0 && (
          <p className="mb-4 rounded-[12px] bg-ice px-4 py-3 text-[15px] text-navy">
            {demos.length} article{demos.length > 1 ? "s" : ""} de démonstration {demos.length > 1 ? "sont" : "est"} en vente. Quand vos produits sont prêts,{" "}
            <button type="button" className="link" onClick={() => setSelected(new Set(demos.map((p) => p.id)))}>sélectionnez-les pour les retirer</button>.
          </p>
        )
      )}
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
                <th className="w-10">
                  <input type="checkbox" aria-label="Tout sélectionner" checked={rows.length === data.length} onChange={(e) => setSelected(new Set(e.target.checked ? data.map((p) => p.id) : []))} />
                </th>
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
                    <input type="checkbox" aria-label={`Sélectionner ${p.name}`} checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
                  </td>
                  <td>
                    <div className="flex items-center gap-3">
                      {p.image ? <img src={p.image} alt="" loading="lazy" className="photo h-12 w-12 shrink-0 rounded-[8px]" /> : <span className="h-12 w-12 shrink-0 rounded-[8px] bg-photo" />}
                      <div>
                        <Link to={`/admin/produits/${p.id}`} className="text-[15px] font-bold text-navy underline-offset-2 hover:underline">
                          {p.name}
                        </Link>
                        <span className="block text-xs text-muted">
                          {p.demo && "Démonstration, "}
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
