import { useId, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { formatTnd } from "@/lib/money";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import type { AdminPromotion } from "@/components/admin/adminTypes";
import { errorMessage, fieldErrors, formatDateTime, millimesToInput, readTnd } from "@/components/admin/format";
import { Badge, DataTable, EmptyState, ErrorBox, Field, invalid, Modal, PageHeader, Spinner, TableSkeleton, useConfirm } from "@/components/admin/ui";

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function promoState(p: AdminPromotion): { label: string; tone: "success" | "neutral" | "warning" } {
  if (!p.active) return { label: "Désactivée", tone: "neutral" };
  const now = Date.now();
  if (p.startsAt && new Date(p.startsAt).getTime() > now) return { label: "Programmée", tone: "warning" };
  if (p.endsAt && new Date(p.endsAt).getTime() < now) return { label: "Expirée", tone: "neutral" };
  return { label: "Active", tone: "success" };
}

export default function PromotionsPage() {
  const { data, error, loading, reload } = useApi<AdminPromotion[]>("/api/admin/promotions");
  const [editing, setEditing] = useState<AdminPromotion | "new" | null>(null);
  const { confirm, element: confirmDialog } = useConfirm();
  const toast = useToast((s) => s.show);

  async function remove(p: AdminPromotion) {
    const ok = await confirm({
      title: `Supprimer le code ${p.code} ?`,
      message: "Les commandes passées gardent la remise appliquée. Pour simplement suspendre le code, décochez plutôt « Active ».",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (ok === null) return;
    try {
      await api(`/api/admin/promotions/${p.id}`, { method: "DELETE" });
      toast("Promotion supprimée.");
    } catch (e) {
      toast(errorMessage(e), { tone: "error" });
    }
    reload();
  }

  return (
    <>
      {confirmDialog}
      <PageHeader
        title="Promotions"
        description="Codes promo saisis par les clients au panier. La remise est recalculée par le serveur à chaque commande."
        actions={
          <button type="button" className="btn-accent" onClick={() => setEditing("new")}>
            <Icon name="plus" className="h-4 w-4" /> Nouveau code
          </button>
        }
      />
      {error && <ErrorBox message={error.message} onRetry={reload} />}
      {loading && !data && <TableSkeleton cols={6} />}
      {data && data.length === 0 && <EmptyState title="Aucune promotion" icon="tag" />}
      {data && data.length > 0 && (
        <DataTable caption="Promotions">
          <thead>
            <tr>
              <th>Code</th>
              <th>Remise</th>
              <th>Minimum d'achat</th>
              <th>Validité</th>
              <th>État</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.map((p) => {
              const st = promoState(p);
              return (
                <tr key={p.id}>
                  <td>
                    <span className="font-mono font-bold text-navy">{p.code}</span>
                    {p.label && <span className="block text-xs text-muted">{p.label}</span>}
                  </td>
                  <td>{p.kind === "percent" ? `${p.value} %` : formatTnd(p.value)}</td>
                  <td>{p.minSubtotalMillimes ? formatTnd(p.minSubtotalMillimes) : "—"}</td>
                  <td className="text-xs text-muted">
                    {p.startsAt ? `Du ${formatDateTime(p.startsAt)}` : "Dès maintenant"}
                    <br />
                    {p.endsAt ? `au ${formatDateTime(p.endsAt)}` : "sans fin"}
                  </td>
                  <td>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </td>
                  <td className="text-right">
                    <div className="inline-flex gap-2">
                      <button type="button" className="btn-ghost px-3 py-1 text-xs" onClick={() => setEditing(p)} aria-label={`Modifier ${p.code}`}>
                        Modifier
                      </button>
                      <button type="button" className="btn-ghost px-3 py-1 text-xs text-red-700" onClick={() => remove(p)} aria-label={`Supprimer ${p.code}`}>
                        Supprimer
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}
      <Modal open={editing !== null} title={editing === "new" ? "Nouveau code promo" : "Modifier le code promo"} onClose={() => setEditing(null)} wide>
        {editing !== null && (
          <PromoForm
            key={editing === "new" ? "new" : editing.id}
            promo={editing === "new" ? null : editing}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              toast("Promotion enregistrée.");
              reload();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function PromoForm({ promo, onClose, onSaved }: { promo: AdminPromotion | null; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(promo?.code ?? "");
  const [label, setLabel] = useState(promo?.label ?? "");
  const [kind, setKind] = useState<"percent" | "fixed">(promo?.kind ?? "percent");
  const [value, setValue] = useState(promo ? (promo.kind === "percent" ? String(promo.value) : millimesToInput(promo.value)) : "");
  const [minSubtotal, setMinSubtotal] = useState(promo?.minSubtotalMillimes ? millimesToInput(promo.minSubtotalMillimes) : "");
  const [startsAt, setStartsAt] = useState(toLocalInput(promo?.startsAt ?? null));
  const [endsAt, setEndsAt] = useState(toLocalInput(promo?.endsAt ?? null));
  const [active, setActive] = useState(promo?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const uid = useId();
  const id = (k: string) => `${uid}-${k}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const c = code.trim().toUpperCase();
    if (!c) errs.code = "Le code est obligatoire.";
    else if (!/^[A-Z0-9_-]{3,40}$/.test(c)) errs.code = "3 à 40 caractères : lettres, chiffres, tiret ou soulignement.";
    let v: number | null = null;
    if (kind === "percent") {
      if (!/^\d{1,3}$/.test(value.trim()) || Number(value) < 1 || Number(value) > 100) errs.value = "Pourcentage entier entre 1 et 100.";
      else v = Number(value);
    } else {
      const r = readTnd(value);
      if (r.error) errs.value = r.error;
      else if (!r.value) errs.value = "Montant de la remise obligatoire (en DT).";
      else v = r.value;
    }
    const ms = readTnd(minSubtotal);
    if (ms.error) errs.minSubtotal = ms.error;
    const s = fromLocalInput(startsAt);
    const en = fromLocalInput(endsAt);
    if (s && en && new Date(en) <= new Date(s)) errs.endsAt = "La fin doit être postérieure au début.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const body = { code: c, label: label.trim(), kind, value: v, minSubtotalMillimes: ms.value ?? 0, startsAt: s, endsAt: en, active };
    setSaving(true);
    setError(null);
    try {
      if (promo) await api(`/api/admin/promotions/${promo.id}`, { method: "PATCH", json: body });
      else await api("/api/admin/promotions", { method: "POST", json: body });
      onSaved();
    } catch (err) {
      const fe = fieldErrors(err);
      setErrors({ ...fe, minSubtotal: fe.minSubtotalMillimes ?? "", endsAt: fe.endsAt ?? "", startsAt: fe.startsAt ?? "" });
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" htmlFor={id("code")} error={errors.code} required>
          <input id={id("code")} className="input font-mono uppercase" value={code} autoFocus onChange={(e) => setCode(e.target.value)} {...invalid(id("code"), errors.code)} />
        </Field>
        <Field label="Libellé" htmlFor={id("label")} hint="Affiché au client (ex. « Été −10 % »)">
          <input id={id("label")} className="input" maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <fieldset>
          <legend className="label">Type de remise</legend>
          <div className="flex gap-4 py-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name={id("kind")} className="accent-turquoise" checked={kind === "percent"} onChange={() => setKind("percent")} /> Pourcentage
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name={id("kind")} className="accent-turquoise" checked={kind === "fixed"} onChange={() => setKind("fixed")} /> Montant fixe (DT)
            </label>
          </div>
        </fieldset>
        <Field label={kind === "percent" ? "Remise (%)" : "Remise (DT)"} htmlFor={id("value")} error={errors.value} required>
          <input id={id("value")} className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} {...invalid(id("value"), errors.value)} />
        </Field>
        <Field label="Minimum d'achat (DT)" htmlFor={id("min")} error={errors.minSubtotal} hint="Sous-total minimum, vide = aucun">
          <input id={id("min")} className="input" inputMode="decimal" value={minSubtotal} onChange={(e) => setMinSubtotal(e.target.value)} {...invalid(id("min"), errors.minSubtotal)} />
        </Field>
        <div className="flex items-end pb-2">
          <label className="flex items-center gap-2 text-sm font-semibold text-navy">
            <input type="checkbox" className="h-5 w-5 accent-turquoise" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active
          </label>
        </div>
        <Field label="Début" htmlFor={id("start")} error={errors.startsAt} hint="Vide = immédiatement">
          <input id={id("start")} type="datetime-local" className="input" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </Field>
        <Field label="Fin" htmlFor={id("end")} error={errors.endsAt} hint="Vide = sans limite">
          <input id={id("end")} type="datetime-local" className="input" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} {...invalid(id("end"), errors.endsAt)} />
        </Field>
      </div>
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>
          Annuler
        </button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving && <Spinner />} Enregistrer
        </button>
      </div>
    </form>
  );
}
