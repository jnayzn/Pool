import { useId, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import type { AdminImage, AdminProduct } from "@/components/admin/adminTypes";
import { errorMessage } from "@/components/admin/format";
import { ErrorBox, Field, invalid, Spinner, useConfirm } from "@/components/admin/ui";

const ALLOWED = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

export function ImagesSection({ product, onChanged }: { product: AdminProduct; onChanged: () => void }) {
  const titleId = useId();
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [variantId, setVariantId] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const toast = useToast((s) => s.show);
  const { confirm, element: confirmDialog } = useConfirm();

  const variantLabel = (id: number | null) => {
    if (id === null) return "Toutes les variantes";
    const v = product.variants.find((x) => x.id === id);
    return v ? `${v.colorName}${v.size ? ` · ${v.size}` : ""} (${v.sku})` : `Variante n°${id}`;
  };

  function pick(f: File | null) {
    setFile(f);
    setError(null);
    if (!f) return setFileError(null);
    if (!ALLOWED.includes(f.type)) setFileError("Format refusé : PNG, JPEG ou WebP uniquement.");
    else if (f.size > MAX_BYTES) setFileError(`Image trop lourde (${(f.size / 1024 / 1024).toFixed(1).replace(".", ",")} Mo) : 5 Mo maximum.`);
    else setFileError(null);
  }

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file) return setFileError("Choisissez une image.");
    if (fileError) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("alt", alt.trim());
    if (variantId) fd.append("variantId", variantId);
    setUploading(true);
    setError(null);
    try {
      await api(`/api/admin/products/${product.id}/images`, { method: "POST", body: fd });
      toast("Image ajoutée.");
      setFile(null);
      setAlt("");
      setVariantId("");
      if (fileRef.current) fileRef.current.value = "";
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function remove(img: AdminImage) {
    const ok = await confirm({ title: "Supprimer cette image ?", message: "L'image sera définitivement supprimée de la fiche produit.", confirmLabel: "Supprimer", danger: true });
    if (ok === null) return;
    try {
      await api(`/api/admin/products/${product.id}/images/${img.id}`, { method: "DELETE" });
      toast("Image supprimée.");
    } catch (err) {
      toast(errorMessage(err), { tone: "error" });
    }
    onChanged();
  }

  return (
    <section className="card mt-6 p-6" aria-labelledby={titleId}>
      {confirmDialog}
      <h2 id={titleId} className="text-lg font-extrabold text-navy">
        Images
      </h2>
      <p className="mb-4 text-sm text-muted">PNG, JPEG ou WebP, 5 Mo maximum. Le serveur vérifie la signature réelle du fichier.</p>

      {product.images.length === 0 ? (
        <p className="mb-4 rounded-xl bg-ice px-4 py-6 text-center text-sm text-muted">Aucune image pour l'instant.</p>
      ) : (
        <ul className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {product.images.map((img) => (
            <li key={img.id} className="overflow-hidden rounded-xl border border-navy/10">
              <img src={img.url} alt={img.alt || ""} className="aspect-square w-full bg-ice object-contain" loading="lazy" />
              <div className="space-y-1 p-2 text-xs">
                <p className="truncate font-semibold text-navy" title={img.alt}>
                  {img.alt || <span className="italic text-muted">Sans texte alternatif</span>}
                </p>
                <p className="truncate text-muted">{variantLabel(img.variantId)}</p>
                <button type="button" className="inline-flex items-center gap-1 font-bold text-red-700 hover:underline" onClick={() => remove(img)}>
                  <Icon name="trash" className="h-3.5 w-3.5" /> Supprimer
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={upload} noValidate className="grid gap-3 rounded-2xl border border-dashed border-navy/20 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
        <Field label="Fichier image" htmlFor={`${uid}-f`} error={fileError} required>
          <input
            ref={fileRef}
            id={`${uid}-f`}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-ice file:px-3 file:py-2 file:font-semibold file:text-navy"
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
            {...invalid(`${uid}-f`, fileError)}
          />
        </Field>
        <Field label="Texte alternatif" htmlFor={`${uid}-a`} hint="Décrit l'image pour l'accessibilité">
          <input id={`${uid}-a`} className="input" maxLength={200} value={alt} onChange={(e) => setAlt(e.target.value)} />
        </Field>
        <Field label="Variante" htmlFor={`${uid}-v`}>
          <select id={`${uid}-v`} className="input" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
            <option value="">Toutes les variantes</option>
            {product.variants
              .filter((v) => !v.archived)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {variantLabel(v.id)}
                </option>
              ))}
          </select>
        </Field>
        <button type="submit" className="btn-primary" disabled={uploading || !file || Boolean(fileError)}>
          {uploading ? <Spinner /> : <Icon name="upload" className="h-4 w-4" />} Téléverser
        </button>
        {error && (
          <div className="sm:col-span-2 lg:col-span-4">
            <ErrorBox message={error} />
          </div>
        )}
      </form>
    </section>
  );
}
