import { useEffect, useId, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import type { ProductStatus, TryOnSlot } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import {
  PRODUCT_STATUS_LABELS,
  type AdminBrand,
  type AdminCategory,
  type AdminModel3D,
  type AdminProduct,
} from "@/components/admin/adminTypes";
import { ProductStatusBadge } from "@/components/admin/badges";
import { errorMessage, fieldErrors, SLUG_RE, slugify } from "@/components/admin/format";
import { ErrorBox, Field, invalid, Notice, PageHeader, Skeleton, Spinner, useConfirm } from "@/components/admin/ui";
import { VariantsSection } from "./product/VariantsSection";
import { ImagesSection } from "./product/ImagesSection";

interface FormState {
  categoryId: string;
  brandId: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  material: string;
  dimensions: string;
  care: string;
  sizeGuide: string;
  tags: string;
  status: ProductStatus;
  tryOnSlot: TryOnSlot | "";
  tryOnReady: boolean;
}

const EMPTY: FormState = {
  categoryId: "",
  brandId: "",
  name: "",
  slug: "",
  shortDescription: "",
  description: "",
  material: "",
  dimensions: "",
  care: "",
  sizeGuide: "",
  tags: "",
  status: "draft",
  tryOnSlot: "",
  tryOnReady: false,
};

/** Correspondance champs API → libellés (pour les erreurs serveur). */
const FIELD_LABELS: Record<string, keyof FormState> = {
  categoryId: "categoryId",
  brandId: "brandId",
  name: "name",
  slug: "slug",
  shortDescription: "shortDescription",
  description: "description",
  material: "material",
  dimensions: "dimensions",
  care: "care",
  sizeGuide: "sizeGuide",
  tags: "tags",
  status: "status",
  tryOnSlot: "tryOnSlot",
  tryOnReady: "tryOnReady",
};

function fromProduct(p: AdminProduct): FormState {
  return {
    categoryId: String(p.category.id),
    brandId: String(p.brand.id),
    name: p.name,
    slug: p.slug,
    shortDescription: p.shortDescription,
    description: p.description,
    material: p.material,
    dimensions: p.dimensions,
    care: p.care,
    sizeGuide: p.sizeGuide,
    tags: p.tags.join(", "),
    status: p.status as ProductStatus,
    tryOnSlot: p.tryOnSlot ?? "",
    tryOnReady: p.tryOnReady,
  };
}

export default function ProductEditorPage() {
  const { id } = useParams();
  const isNew = !id || id === "nouveau";
  const product = useApi<AdminProduct>(isNew ? null : `/api/admin/products/${id}`);
  const categories = useApi<AdminCategory[]>("/api/admin/categories");
  const brands = useApi<AdminBrand[]>("/api/admin/brands");
  const models = useApi<AdminModel3D[]>(isNew ? null : "/api/admin/models");

  if (!isNew && product.loading && !product.data) {
    return (
      <div className="space-y-4" role="status" aria-label="Chargement du produit">
        <Skeleton className="h-8 w-64" />
        <div className="card space-y-3 p-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      </div>
    );
  }
  if (!isNew && product.error) {
    return (
      <>
        <PageHeader title="Produit" />
        <ErrorBox message={product.error.message} onRetry={product.reload} />
        <Link to="/admin/produits" className="btn-ghost mt-4">
          Retour aux produits
        </Link>
      </>
    );
  }

  return (
    <>
      <Link to="/admin/produits" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-pool hover:underline">
        <Icon name="chevron" className="h-4 w-4 rotate-180" /> Produits
      </Link>
      <ProductForm
        key={product.data ? `${product.data.id}-${product.data.updatedAt ?? ""}` : "new"}
        product={product.data}
        categories={categories.data ?? []}
        brands={brands.data ?? []}
        refsError={categories.error?.message ?? brands.error?.message ?? null}
        onSaved={product.reload}
      />
      {product.data && (
        <>
          <VariantsSection product={product.data} models={models.data ?? []} modelsError={models.error?.message ?? null} onChanged={product.reload} />
          <ImagesSection product={product.data} onChanged={product.reload} />
        </>
      )}
    </>
  );
}

function ProductForm({
  product,
  categories,
  brands,
  refsError,
  onSaved,
}: {
  product: AdminProduct | null;
  categories: AdminCategory[];
  brands: AdminBrand[];
  refsError: string | null;
  onSaved: () => void;
}) {
  const navigate = useNavigate();
  const toast = useToast((s) => s.show);
  const { confirm, element: confirmDialog } = useConfirm();
  const [form, setForm] = useState<FormState>(() => (product ? fromProduct(product) : EMPTY));
  const [slugTouched, setSlugTouched] = useState(Boolean(product));
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const uid = useId();
  const fid = (k: string) => `${uid}-${k}`;

  useEffect(() => {
    if (!slugTouched) setForm((f) => ({ ...f, slug: slugify(f.name) }));
  }, [form.name, slugTouched]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const activeVariants = product?.variants.filter((v) => !v.archived) ?? [];

  function validate(f: FormState): Partial<Record<keyof FormState, string>> {
    const e: Partial<Record<keyof FormState, string>> = {};
    if (!f.name.trim()) e.name = "Le nom est obligatoire.";
    else if (f.name.trim().length > 160) e.name = "160 caractères maximum.";
    if (!f.slug.trim()) e.slug = "L'adresse (slug) est obligatoire.";
    else if (!SLUG_RE.test(f.slug)) e.slug = "Uniquement des minuscules, chiffres et tirets (ex. lunettes-aero-pro).";
    if (!f.categoryId) e.categoryId = "Choisissez une catégorie.";
    if (!f.brandId) e.brandId = "Choisissez une marque.";
    if (f.shortDescription.length > 300) e.shortDescription = "300 caractères maximum.";
    const tags = f.tags.split(",").map((t) => t.trim()).filter(Boolean);
    if (tags.length > 20) e.tags = "20 étiquettes maximum.";
    else if (tags.some((t) => t.length > 40)) e.tags = "Chaque étiquette fait 40 caractères maximum.";
    if (f.tryOnReady && !f.tryOnSlot) e.tryOnReady = "Choisissez d'abord l'emplacement d'essayage (lunettes ou bonnet).";
    if (f.status === "active") {
      if (!product) e.status = "Enregistrez d'abord le produit en brouillon, ajoutez au moins une variante, puis publiez-le.";
      else if (activeVariants.length === 0) e.status = "Ajoutez au moins une variante active avant de mettre le produit en vente.";
    }
    return e;
  }

  function payload(f: FormState) {
    return {
      categoryId: Number(f.categoryId),
      brandId: Number(f.brandId),
      name: f.name.trim(),
      slug: f.slug.trim(),
      shortDescription: f.shortDescription.trim(),
      description: f.description,
      material: f.material.trim(),
      dimensions: f.dimensions.trim(),
      care: f.care,
      sizeGuide: f.sizeGuide,
      tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
      status: f.status,
      tryOnSlot: f.tryOnSlot || null,
      tryOnReady: f.tryOnSlot ? f.tryOnReady : false,
    };
  }

  async function save(f: FormState) {
    const e = validate(f);
    setErrors(e);
    setFormError(null);
    if (Object.values(e).some(Boolean)) {
      setFormError("Corrigez les champs signalés.");
      return false;
    }
    setSaving(true);
    try {
      if (product) {
        await api<AdminProduct>(`/api/admin/products/${product.id}`, { method: "PATCH", json: payload(f) });
        toast("Produit enregistré.");
        onSaved();
      } else {
        const created = await api<AdminProduct>("/api/admin/products", { method: "POST", json: payload(f) });
        toast("Brouillon créé. Ajoutez maintenant les variantes (couleur, taille, prix, stock).");
        navigate(`/admin/produits/${created.id}`, { replace: true });
      }
      return true;
    } catch (err) {
      const fe = fieldErrors(err);
      const mapped: Partial<Record<keyof FormState, string>> = {};
      for (const [k, v] of Object.entries(fe)) {
        const key = FIELD_LABELS[k];
        if (key) mapped[key] = v;
      }
      setErrors(mapped);
      setFormError(errorMessage(err));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await save(form);
  }

  async function publish() {
    const ok = await confirm({
      title: "Mettre ce produit en vente ?",
      message: "Le produit deviendra visible dans la boutique avec ses variantes actives. Vous pourrez le repasser en brouillon à tout moment.",
      confirmLabel: "Publier",
    });
    if (ok === null) return;
    const next = { ...form, status: "active" as const };
    setForm(next);
    const saved = await save(next);
    if (!saved) setForm((f) => ({ ...f, status: product?.status ?? "draft" }));
  }

  return (
    <>
    {confirmDialog}
    <form onSubmit={onSubmit} noValidate>
      <PageHeader
        title={product ? product.name : "Nouveau produit"}
        description={
          product ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <ProductStatusBadge status={product.status} />
              {product.status === "active" && (
                <a href={`/produit/${product.slug}`} target="_blank" rel="noreferrer" className="font-semibold text-pool hover:underline">
                  Voir la fiche publique
                </a>
              )}
            </span>
          ) : (
            "Le produit est créé en brouillon : il n'apparaît pas dans la boutique tant qu'il n'est pas publié."
          )
        }
        actions={
          <>
            {product && product.status !== "active" && (
              <button type="button" className="btn-accent" onClick={publish} disabled={saving}>
                <Icon name="eye" className="h-4 w-4" /> Mettre en vente
              </button>
            )}
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? <Spinner /> : <Icon name="save" className="h-4 w-4" />}
              {product ? "Enregistrer" : "Créer le brouillon"}
            </button>
          </>
        }
      />

      {refsError && <ErrorBox message={`Impossible de charger les catégories ou marques : ${refsError}`} />}
      {formError && (
        <div className="mb-4">
          <ErrorBox message={formError} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card space-y-4 p-6 lg:col-span-2" aria-labelledby={fid("info")}>
          <h2 id={fid("info")} className="text-lg font-extrabold text-navy">
            Informations
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom" htmlFor={fid("name")} error={errors.name} required>
              <input id={fid("name")} className="input" value={form.name} onChange={(e) => set("name", e.target.value)} required {...invalid(fid("name"), errors.name)} />
            </Field>
            <Field label="Adresse (slug)" htmlFor={fid("slug")} error={errors.slug} required hint={`/produit/${form.slug || "…"}`}>
              <input
                id={fid("slug")}
                className="input font-mono text-sm"
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  set("slug", e.target.value.toLowerCase());
                }}
                required
                {...invalid(fid("slug"), errors.slug)}
              />
            </Field>
            <Field label="Catégorie" htmlFor={fid("cat")} error={errors.categoryId} required hint={<Link to="/admin/categories" className="link">Gérer les catégories</Link>}>
              <select id={fid("cat")} className="input" value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)} {...invalid(fid("cat"), errors.categoryId)}>
                <option value="">— Choisir —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Marque" htmlFor={fid("brand")} error={errors.brandId} required hint={<Link to="/admin/marques" className="link">Ajouter une marque</Link>}>
              <select id={fid("brand")} className="input" value={form.brandId} onChange={(e) => set("brandId", e.target.value)} {...invalid(fid("brand"), errors.brandId)}>
                <option value="">— Choisir —</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Description courte" htmlFor={fid("short")} error={errors.shortDescription} hint={`${form.shortDescription.length}/300 — affichée sur les cartes produit`}>
            <input id={fid("short")} className="input" maxLength={300} value={form.shortDescription} onChange={(e) => set("shortDescription", e.target.value)} {...invalid(fid("short"), errors.shortDescription)} />
          </Field>
          <Field label="Description" htmlFor={fid("desc")} error={errors.description}>
            <textarea id={fid("desc")} className="input min-h-32" value={form.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Matière" htmlFor={fid("mat")} error={errors.material}>
              <input id={fid("mat")} className="input" value={form.material} onChange={(e) => set("material", e.target.value)} />
            </Field>
            <Field label="Dimensions" htmlFor={fid("dim")} error={errors.dimensions}>
              <input id={fid("dim")} className="input" value={form.dimensions} onChange={(e) => set("dimensions", e.target.value)} />
            </Field>
          </div>
          <Field label="Entretien" htmlFor={fid("care")} error={errors.care}>
            <textarea id={fid("care")} className="input min-h-20" value={form.care} onChange={(e) => set("care", e.target.value)} />
          </Field>
          <Field label="Guide des tailles" htmlFor={fid("size")} error={errors.sizeGuide}>
            <textarea id={fid("size")} className="input min-h-20" value={form.sizeGuide} onChange={(e) => set("sizeGuide", e.target.value)} />
          </Field>
          <Field label="Étiquettes" htmlFor={fid("tags")} error={errors.tags} hint="Séparées par des virgules (ex. compétition, anti-buée)">
            <input id={fid("tags")} className="input" value={form.tags} onChange={(e) => set("tags", e.target.value)} {...invalid(fid("tags"), errors.tags)} />
          </Field>
        </section>

        <div className="space-y-6">
          <section className="card space-y-4 p-6" aria-labelledby={fid("pub")}>
            <h2 id={fid("pub")} className="text-lg font-extrabold text-navy">
              Publication
            </h2>
            <Field label="Statut" htmlFor={fid("status")} error={errors.status} hint="Brouillon : invisible. En vente : visible en boutique. Archivé : retiré, commandes passées intactes.">
              <select id={fid("status")} className="input" value={form.status} onChange={(e) => set("status", e.target.value as ProductStatus)} {...invalid(fid("status"), errors.status)}>
                {(Object.keys(PRODUCT_STATUS_LABELS) as ProductStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {PRODUCT_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            {product && activeVariants.length === 0 && (
              <Notice tone="warning">Aucune variante active : ajoutez-en au moins une (ci-dessous) pour pouvoir vendre ce produit.</Notice>
            )}
          </section>

          <section className="card space-y-4 p-6" aria-labelledby={fid("tryon")}>
            <h2 id={fid("tryon")} className="text-lg font-extrabold text-navy">
              Cabine d'essayage 3D
            </h2>
            <Field label="Emplacement d'essayage" htmlFor={fid("slot")} error={errors.tryOnSlot}>
              <select
                id={fid("slot")}
                className="input"
                value={form.tryOnSlot}
                onChange={(e) => {
                  const v = e.target.value as TryOnSlot | "";
                  set("tryOnSlot", v);
                  if (!v) set("tryOnReady", false);
                }}
              >
                <option value="">Aucun (non essayable)</option>
                <option value="goggles">Lunettes</option>
                <option value="cap">Bonnet</option>
              </select>
            </Field>
            <div>
              <label className={`flex items-start gap-3 ${form.tryOnSlot ? "" : "opacity-50"}`}>
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 accent-turquoise"
                  checked={form.tryOnReady}
                  disabled={!form.tryOnSlot}
                  onChange={(e) => set("tryOnReady", e.target.checked)}
                  aria-describedby={fid("ready-help")}
                />
                <span>
                  <span className="font-semibold text-navy">Prêt pour la cabine</span>
                  <span id={fid("ready-help")} className="block text-xs text-muted">
                    Distinct de « En vente ». Le produit n'apparaît dans la cabine que si au moins une variante est liée à un modèle 3D publié.
                  </span>
                </span>
              </label>
              {errors.tryOnReady && <p className="mt-1 text-xs font-semibold text-red-700">{errors.tryOnReady}</p>}
            </div>
          </section>
        </div>
      </div>
    </form>
    </>
  );
}
