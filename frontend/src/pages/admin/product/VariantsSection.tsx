import { useId, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { formatTnd, type Millimes } from "@/lib/money";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import { SLOT_LABELS, type AdminModel3D, type AdminProduct, type AdminVariant } from "@/components/admin/adminTypes";
import { errorMessage, fullErrorMessage, millimesToInput, readTnd } from "@/components/admin/format";
import { Badge, ErrorBox, Field, invalid, Modal, Notice, Spinner, useConfirm } from "@/components/admin/ui";

const SKU_RE = /^[A-Za-z0-9-]{3,64}$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

interface Draft {
  sku: string;
  colorName: string;
  colorHex: string;
  size: string;
  price: string;
  compareAt: string;
  modelId: string;
  initialStock: string;
}

const API_LABELS: Record<string, string> = {
  sku: "SKU",
  colorName: "Couleur",
  colorHex: "Code couleur",
  size: "Taille",
  priceMillimes: "Prix",
  compareAtMillimes: "Prix barré",
  modelId: "Modèle 3D",
  initialStock: "Stock initial",
};

function toDraft(v?: AdminVariant): Draft {
  return {
    sku: v?.sku ?? "",
    colorName: v?.colorName ?? "",
    colorHex: v?.colorHex ?? "#00B8C4",
    size: v?.size ?? "",
    price: millimesToInput(v?.priceMillimes),
    compareAt: millimesToInput(v?.compareAtMillimes),
    modelId: v?.modelId ? String(v.modelId) : "",
    initialStock: "0",
  };
}

type DraftErrors = Partial<Record<keyof Draft, string>>;

function validateDraft(d: Draft, others: AdminVariant[], isNew: boolean): { errors: DraftErrors; body: Record<string, unknown> | null } {
  const errors: DraftErrors = {};
  const sku = d.sku.trim().toUpperCase();
  if (!sku) errors.sku = "SKU obligatoire.";
  else if (!SKU_RE.test(sku)) errors.sku = "3 à 64 caractères : lettres, chiffres et tirets.";
  else if (others.some((o) => o.sku.toUpperCase() === sku)) errors.sku = "Ce SKU est déjà utilisé par une autre variante.";
  if (!d.colorName.trim()) errors.colorName = "Nom de couleur obligatoire.";
  if (!HEX_RE.test(d.colorHex)) errors.colorHex = "Format #RRGGBB attendu.";
  const price = readTnd(d.price);
  let priceM: Millimes | null = null;
  if (price.error) errors.price = price.error;
  else if (price.value === null) errors.price = "Prix obligatoire.";
  else if (price.value <= 0) errors.price = "Le prix doit être supérieur à 0.";
  else priceM = price.value;
  const cmp = readTnd(d.compareAt);
  if (cmp.error) errors.compareAt = cmp.error;
  else if (cmp.value !== null && priceM !== null && cmp.value <= priceM) errors.compareAt = "Le prix barré doit être supérieur au prix.";
  let initial = 0;
  if (isNew) {
    if (!/^\d{1,6}$/.test(d.initialStock.trim() || "0")) errors.initialStock = "Entier positif ou nul.";
    else initial = Number(d.initialStock.trim() || "0");
  }
  if (Object.keys(errors).length) return { errors, body: null };
  const body: Record<string, unknown> = {
    sku,
    colorName: d.colorName.trim(),
    colorHex: d.colorHex.toUpperCase(),
    size: d.size.trim() || null,
    priceMillimes: priceM,
    compareAtMillimes: cmp.value,
    modelId: d.modelId ? Number(d.modelId) : null,
  };
  if (isNew && initial > 0) body.initialStock = initial;
  return { errors, body };
}

export function VariantsSection({
  product,
  models,
  modelsError,
  onChanged,
}: {
  product: AdminProduct;
  models: AdminModel3D[];
  modelsError: string | null;
  onChanged: () => void;
}) {
  const titleId = useId();
  const [adding, setAdding] = useState(false);
  /** Variante recopiée : mêmes couleur, prix et modèle, il ne reste que la taille et la référence. */
  const [template, setTemplate] = useState<AdminVariant | null>(null);
  const openEditor = (from: AdminVariant | null) => {
    setTemplate(from);
    setAdding(true);
  };
  const [stockFor, setStockFor] = useState<AdminVariant | null>(null);
  const { confirm, element: confirmDialog } = useConfirm();
  const toast = useToast((s) => s.show);
  const slotModels = product.tryOnSlot ? models.filter((m) => m.slot === product.tryOnSlot) : [];
  const active = product.variants.filter((v) => !v.archived);
  const archived = product.variants.filter((v) => v.archived);

  async function archive(v: AdminVariant, restore = false) {
    const ok = await confirm(
      restore
        ? { title: `Réactiver la variante ${v.sku} ?`, message: "Elle redeviendra visible dans le catalogue si le produit est en vente.", confirmLabel: "Réactiver" }
        : {
            title: `Archiver la variante ${v.sku} ?`,
            message: "La variante sera retirée du catalogue (boutique et cabine). Les anciennes commandes restent intactes, avec leurs prix figés.",
            confirmLabel: "Archiver",
            danger: true,
          },
    );
    if (ok === null) return;
    try {
      await api(`/api/admin/variants/${v.id}/archive`, { method: "POST", json: restore ? { restore: true } : {} });
      toast(restore ? "Variante réactivée." : "Variante archivée.");
    } catch (e) {
      toast(errorMessage(e), { tone: "error" });
    }
    onChanged();
  }

  return (
    <section className="card mt-6 p-6" aria-labelledby={titleId}>
      {confirmDialog}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id={titleId} className="text-lg font-extrabold text-navy">
            Variantes
          </h2>
          <p className="text-sm text-muted">
            Chaque variante (couleur × taille) a son SKU, son prix et son stock. Le stock ne se modifie que par un mouvement tracé (« Ajuster le stock »).
          </p>
        </div>
        {!adding && (
          <button type="button" className="btn-accent" onClick={() => openEditor(null)}>
            <Icon name="plus" className="h-4 w-4" /> Ajouter une variante
          </button>
        )}
      </div>

      {modelsError && <ErrorBox message={`Modèles 3D indisponibles : ${modelsError}`} />}
      {product.tryOnSlot && slotModels.length === 0 && !modelsError && (
        <Notice>
          Aucun modèle 3D « {SLOT_LABELS[product.tryOnSlot]} » n'existe encore. Créez-le dans AQUA 3D Studio pour lier les variantes à la cabine.
        </Notice>
      )}

      {adding && (
        <VariantEditor
          key={`new-${template?.id ?? ""}`}
          isNew
          template={template ?? undefined}
          others={product.variants}
          productId={product.id}
          slotModels={slotModels}
          tryOnSlot={product.tryOnSlot}
          onCancel={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            onChanged();
          }}
        />
      )}

      {active.length === 0 && !adding && (
        <p className="rounded-xl bg-ice px-4 py-6 text-center text-sm text-muted">Aucune variante active. Ajoutez-en une pour pouvoir vendre ce produit.</p>
      )}

      <div className="space-y-3">
        {active.map((v) => (
          <VariantEditor
            key={`${v.id}-${v.priceMillimes}-${v.sku}-${v.modelId}-${v.stockOnHand}`}
            variant={v}
            others={product.variants.filter((o) => o.id !== v.id)}
            productId={product.id}
            slotModels={slotModels}
            tryOnSlot={product.tryOnSlot}
            onSaved={onChanged}
            onStock={() => setStockFor(v)}
            onArchive={() => archive(v)}
            onDuplicate={() => openEditor(v)}
          />
        ))}
      </div>

      {archived.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-bold text-navy">Variantes archivées ({archived.length})</summary>
          <ul className="mt-3 divide-y divide-navy/5 rounded-xl border border-navy/10">
            {archived.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="h-4 w-4 rounded-full ring-1 ring-navy/20" style={{ background: v.colorHex }} aria-hidden="true" />
                <span className="font-mono text-xs">{v.sku}</span>
                <span>
                  {v.colorName}
                  {v.size && ` · ${v.size}`}
                </span>
                <span className="text-muted">{formatTnd(v.priceMillimes)}</span>
                <Badge>Archivée</Badge>
                <button type="button" className="ml-auto btn-ghost px-3 py-1 text-xs" onClick={() => archive(v, true)}>
                  Réactiver
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <StockDialog
        variant={stockFor}
        onClose={() => setStockFor(null)}
        onDone={() => {
          setStockFor(null);
          onChanged();
        }}
      />
    </section>
  );
}

function VariantEditor({
  variant,
  template,
  isNew = false,
  others,
  productId,
  slotModels,
  tryOnSlot,
  onSaved,
  onCancel,
  onStock,
  onArchive,
  onDuplicate,
}: {
  variant?: AdminVariant;
  template?: AdminVariant;
  isNew?: boolean;
  others: AdminVariant[];
  productId: number;
  slotModels: AdminModel3D[];
  tryOnSlot: AdminProduct["tryOnSlot"];
  onSaved: () => void;
  onCancel?: () => void;
  onStock?: () => void;
  onArchive?: () => void;
  onDuplicate?: () => void;
}) {
  const initial = template ? { ...toDraft(template), size: "" } : toDraft(variant);
  const [d, setD] = useState<Draft>(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast((s) => s.show);
  const uid = useId();
  const fid = (k: string) => `${uid}-${k}`;
  const dirty = isNew || (Object.keys(initial) as (keyof Draft)[]).some((k) => k !== "initialStock" && initial[k] !== d[k]);
  const set = (k: keyof Draft, v: string) => {
    setD((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { errors: errs, body } = validateDraft(d, others, isNew);
    setErrors(errs);
    if (!body) return;
    setSaving(true);
    setError(null);
    try {
      if (isNew) {
        await api(`/api/admin/products/${productId}/variants`, { method: "POST", json: body });
        toast("Variante ajoutée.");
      } else {
        await api(`/api/admin/products/${productId}/variants/${variant!.id}`, { method: "PATCH", json: body });
        toast("Variante enregistrée.");
      }
      onSaved();
    } catch (err) {
      setError(fullErrorMessage(err, API_LABELS));
    } finally {
      setSaving(false);
    }
  }

  const models = slotModels;
  const currentModelMissing = d.modelId && !models.some((m) => String(m.id) === d.modelId);

  return (
    <form onSubmit={submit} noValidate className={`rounded-2xl border p-4 ${isNew ? "border-turquoise bg-turquoise-50/40" : "border-navy/10"}`} aria-label={isNew ? "Nouvelle variante" : `Variante ${variant?.sku}`}>
      {isNew && <p className="mb-3 font-bold text-navy">{template ? `Nouvelle variante d'après ${template.sku} : changez la taille et la référence` : "Nouvelle variante"}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="SKU" htmlFor={fid("sku")} error={errors.sku} required>
          <input id={fid("sku")} className="input font-mono text-sm uppercase" value={d.sku} onChange={(e) => set("sku", e.target.value)} {...invalid(fid("sku"), errors.sku)} />
        </Field>
        <Field label="Couleur" htmlFor={fid("color")} error={errors.colorName} required>
          <input id={fid("color")} className="input" value={d.colorName} onChange={(e) => set("colorName", e.target.value)} {...invalid(fid("color"), errors.colorName)} />
        </Field>
        <Field label="Code couleur" htmlFor={fid("hex")} error={errors.colorHex} required>
          <div className="flex gap-2">
            <input
              type="color"
              aria-label="Sélecteur de couleur"
              className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-navy/15 bg-white p-1"
              value={HEX_RE.test(d.colorHex) ? d.colorHex : "#000000"}
              onChange={(e) => set("colorHex", e.target.value.toUpperCase())}
            />
            <input id={fid("hex")} className="input font-mono text-sm" value={d.colorHex} onChange={(e) => set("colorHex", e.target.value)} {...invalid(fid("hex"), errors.colorHex)} />
          </div>
        </Field>
        <Field label="Taille" htmlFor={fid("size")} hint="Vide si taille unique">
          <input id={fid("size")} className="input" value={d.size} onChange={(e) => set("size", e.target.value)} />
        </Field>
        <Field label="Prix (DT)" htmlFor={fid("price")} error={errors.price} required hint={readTnd(d.price).value ? formatTnd(readTnd(d.price).value!) : "ex. 89,500"}>
          <input id={fid("price")} className="input" inputMode="decimal" value={d.price} onChange={(e) => set("price", e.target.value)} {...invalid(fid("price"), errors.price)} />
        </Field>
        <Field label="Prix barré (DT)" htmlFor={fid("cmp")} error={errors.compareAt} hint="Optionnel">
          <input id={fid("cmp")} className="input" inputMode="decimal" value={d.compareAt} onChange={(e) => set("compareAt", e.target.value)} {...invalid(fid("cmp"), errors.compareAt)} />
        </Field>
        <Field label="Modèle 3D" htmlFor={fid("model")} className="lg:col-span-2" hint={tryOnSlot ? `Modèles « ${SLOT_LABELS[tryOnSlot]} » uniquement` : "Produit non essayable : choisissez un emplacement d'essayage"}>
          <select id={fid("model")} className="input" value={d.modelId} disabled={!tryOnSlot} onChange={(e) => set("modelId", e.target.value)}>
            <option value="">Aucun modèle</option>
            {currentModelMissing && <option value={d.modelId}>Modèle n°{d.modelId}</option>}
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.publishedVersion ? ` (v${m.publishedVersion.version} publiée)` : " (non publié)"}
              </option>
            ))}
          </select>
        </Field>
        {isNew ? (
          <Field label="Stock initial" htmlFor={fid("stock")} error={errors.initialStock} hint="Enregistré comme mouvement « Stock initial »">
            <input id={fid("stock")} className="input" inputMode="numeric" value={d.initialStock} onChange={(e) => set("initialStock", e.target.value)} {...invalid(fid("stock"), errors.initialStock)} />
          </Field>
        ) : (
          variant && (
            <div className="lg:col-span-2">
              <span className="label">Stock</span>
              <p className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <Badge tone={variant.available === 0 ? "danger" : variant.available <= 3 ? "warning" : "success"}>{variant.available} disponible(s)</Badge>
                <span className="text-muted">
                  physique {variant.stockOnHand} · réservé {variant.stockReserved}
                </span>
              </p>
            </div>
          )
        )}
      </div>
      {error && (
        <div className="mt-3">
          <ErrorBox message={error} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" className="btn-primary px-4 py-2 text-sm" disabled={saving || !dirty}>
          {saving && <Spinner />} {isNew ? "Ajouter la variante" : "Enregistrer"}
        </button>
        {isNew && (
          <button type="button" className="btn-ghost px-4 py-2 text-sm" onClick={onCancel}>
            Annuler
          </button>
        )}
        {!isNew && dirty && (
          <button type="button" className="btn-ghost px-4 py-2 text-sm" onClick={() => setD(initial)}>
            Annuler les modifications
          </button>
        )}
        {!isNew && (
          <>
            <button type="button" className="btn-ghost px-4 py-2 text-sm" onClick={onStock}>
              Ajuster le stock
            </button>
            <button type="button" className="btn-ghost px-4 py-2 text-sm" onClick={onDuplicate}>
              Dupliquer
            </button>
            <button type="button" className="btn-ghost px-4 py-2 text-sm text-red-700" onClick={onArchive}>
              <Icon name="trash" className="h-4 w-4" /> Archiver
            </button>
          </>
        )}
      </div>
    </form>
  );
}

function StockDialog({ variant, onClose, onDone }: { variant: AdminVariant | null; onClose: () => void; onDone: () => void }) {
  return (
    <Modal open={variant !== null} title={variant ? `Ajuster le stock — ${variant.sku}` : ""} onClose={onClose}>
      {variant && <StockForm key={variant.id} variant={variant} onClose={onClose} onDone={onDone} />}
    </Modal>
  );
}

function StockForm({ variant, onClose, onDone }: { variant: AdminVariant; onClose: () => void; onDone: () => void }) {
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ delta?: string; reason?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast((s) => s.show);
  const uid = useId();
  const n = /^[+-]?\d{1,6}$/.test(delta.trim()) ? Number(delta.trim()) : null;
  const after = n === null ? null : variant.stockOnHand + n;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (n === null) errs.delta = "Saisissez un entier (ex. 10 pour une entrée, -2 pour une sortie).";
    else if (n === 0) errs.delta = "La variation ne peut pas être nulle.";
    else if (after! < variant.stockReserved) errs.delta = `Le stock physique ne peut pas descendre sous les ${variant.stockReserved} unité(s) réservée(s).`;
    if (reason.trim().length < 3) errs.reason = "Indiquez un motif (3 caractères minimum).";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setError(null);
    try {
      await api(`/api/admin/variants/${variant.id}/stock`, { method: "POST", json: { delta: n, reason: reason.trim() } });
      toast("Stock ajusté.");
      onDone();
    } catch (err) {
      setError(fullErrorMessage(err, { delta: "Variation", reason: "Motif" }));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="text-sm text-muted">
        Stock physique actuel : <strong className="text-navy">{variant.stockOnHand}</strong> · réservé par des commandes : {variant.stockReserved} · disponible :{" "}
        {variant.available}
      </p>
      <Field label="Variation (+ entrée / − sortie)" htmlFor={`${uid}-d`} error={errors.delta} required hint={after !== null && n !== 0 ? `Stock physique après ajustement : ${after}` : undefined}>
        <input id={`${uid}-d`} className="input" inputMode="numeric" value={delta} autoFocus onChange={(e) => setDelta(e.target.value)} {...invalid(`${uid}-d`, errors.delta)} />
      </Field>
      <Field label="Motif" htmlFor={`${uid}-r`} error={errors.reason} required hint="Ex. réception fournisseur, inventaire, casse">
        <input id={`${uid}-r`} className="input" value={reason} onChange={(e) => setReason(e.target.value)} {...invalid(`${uid}-r`, errors.reason)} />
      </Field>
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>
          Annuler
        </button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving && <Spinner />} Enregistrer le mouvement
        </button>
      </div>
    </form>
  );
}
