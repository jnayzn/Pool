import { useId, useRef, useState, type DragEvent } from "react";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import type { AdminImage, AdminProduct } from "@/components/admin/adminTypes";
import { errorMessage } from "@/components/admin/format";
import { ErrorBox, Spinner, useConfirm } from "@/components/admin/ui";

const ALLOWED = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 15 * 1024 * 1024;

/** Une photo se lie à une couleur : toutes les tailles de cette couleur l'affichent. */
function colorsOf(product: AdminProduct) {
  const seen = new Map<string, number>();
  for (const v of product.variants) if (!v.archived && !seen.has(v.colorName)) seen.set(v.colorName, v.id);
  return [...seen].map(([name, variantId]) => ({ name, variantId }));
}

export function ImagesSection({ product, onChanged }: { product: AdminProduct; onChanged: () => void }) {
  const titleId = useId();
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [variantId, setVariantId] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const toast = useToast((s) => s.show);
  const { confirm, element: confirmDialog } = useConfirm();
  const colors = colorsOf(product);
  const colorOf = (id: number | null) => {
    const name = product.variants.find((v) => v.id === id)?.colorName;
    return String(colors.find((c) => c.name === name)?.variantId ?? id ?? "");
  };

  async function upload(files: File[]) {
    const failed: string[] = [];
    let done = 0;
    for (const [i, file] of files.entries()) {
      setProgress(`Envoi ${i + 1} sur ${files.length}`);
      if (!ALLOWED.includes(file.type)) {
        failed.push(`${file.name} : format refusé. Utilisez JPEG, PNG ou WebP (une photo iPhone HEIC doit être exportée en JPEG).`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        failed.push(`${file.name} : ${(file.size / 1024 / 1024).toFixed(1).replace(".", ",")} Mo, pour 15 Mo maximum.`);
        continue;
      }
      const color = colors.find((c) => String(c.variantId) === variantId)?.name;
      const fd = new FormData();
      fd.append("file", file);
      fd.append("alt", color ? `${product.name} ${color.toLowerCase()}` : product.name);
      if (variantId) fd.append("variantId", variantId);
      try {
        await api(`/api/admin/products/${product.id}/images`, { method: "POST", body: fd });
        done++;
      } catch (err) {
        failed.push(`${file.name} : ${errorMessage(err)}`);
      }
    }
    setProgress(null);
    setErrors(failed);
    if (fileRef.current) fileRef.current.value = "";
    if (done) {
      toast(done > 1 ? `${done} photos ajoutées.` : "Photo ajoutée.");
      onChanged();
    }
  }

  async function change(img: AdminImage, json: Record<string, unknown>, message: string) {
    try {
      await api(`/api/admin/products/${product.id}/images/${img.id}`, { method: "PATCH", json });
      toast(message);
    } catch (err) {
      toast(errorMessage(err), { tone: "error" });
    }
    onChanged();
  }

  async function remove(img: AdminImage) {
    const ok = await confirm({ title: "Supprimer cette photo ?", message: "La photo sera définitivement supprimée de la fiche produit.", confirmLabel: "Supprimer", danger: true });
    if (ok === null) return;
    try {
      await api(`/api/admin/products/${product.id}/images/${img.id}`, { method: "DELETE" });
      toast("Photo supprimée.");
    } catch (err) {
      toast(errorMessage(err), { tone: "error" });
    }
    onChanged();
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    if (!progress) void upload([...e.dataTransfer.files]);
  }

  const small = "grid h-8 w-8 place-items-center rounded-[8px] text-navy hover:bg-ice disabled:opacity-30";
  return (
    <section className="card mt-6 p-6" aria-labelledby={titleId}>
      {confirmDialog}
      <h2 id={titleId} className="text-lg font-extrabold text-navy">
        Photos
      </h2>
      <p className="mb-4 text-sm text-muted">
        La première photo représente l'article dans la boutique, la deuxième apparaît au survol. Des photos carrées sur fond clair donnent le meilleur résultat.
      </p>

      {product.images.length > 0 && (
        <ul className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5" data-testid="product-images">
          {product.images.map((img, i) => (
            <li key={img.id} className="overflow-hidden rounded-xl border border-navy/10">
              <div className="relative">
                <img src={img.url} alt={img.alt || ""} className="aspect-square w-full bg-ice object-cover" loading="lazy" />
                {i < 2 && <span className="absolute left-2 top-2 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-navy">{i === 0 ? "Principale" : "Au survol"}</span>}
              </div>
              <div className="space-y-2 p-2 text-xs">
                <input
                  key={img.alt}
                  className="input !px-2 !py-1.5 text-xs"
                  aria-label={`Description de la photo ${i + 1}`}
                  placeholder="Description"
                  maxLength={200}
                  defaultValue={img.alt}
                  onBlur={(e) => e.target.value.trim() !== img.alt && change(img, { alt: e.target.value.trim() }, "Description enregistrée.")}
                />
                {colors.length > 0 && (
                  <select className="input !px-2 !py-1.5 text-xs" aria-label={`Couleur de la photo ${i + 1}`} value={colorOf(img.variantId)} onChange={(e) => change(img, { variantId: e.target.value ? Number(e.target.value) : null }, "Couleur enregistrée.")}>
                    <option value="">Toutes les couleurs</option>
                    {colors.map((c) => (
                      <option key={c.variantId} value={c.variantId}>{c.name}</option>
                    ))}
                  </select>
                )}
                <div className="flex items-center justify-between">
                  <span className="flex">
                    <button type="button" className={small} disabled={i === 0} aria-label={`Avancer la photo ${i + 1}`} onClick={() => change(img, { position: i - 1 }, "Ordre enregistré.")}>
                      <Icon name="chevron" className="h-4 w-4 rotate-180" />
                    </button>
                    <button type="button" className={small} disabled={i === product.images.length - 1} aria-label={`Reculer la photo ${i + 1}`} onClick={() => change(img, { position: i + 1 }, "Ordre enregistré.")}>
                      <Icon name="chevron" className="h-4 w-4" />
                    </button>
                  </span>
                  <button type="button" className={`${small} !text-red-700`} aria-label={`Supprimer la photo ${i + 1}`} onClick={() => remove(img)}>
                    <Icon name="trash" className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={`flex flex-wrap items-end gap-4 rounded-2xl border border-dashed p-5 ${over ? "border-turquoise bg-ice" : "border-navy/25"}`}
      >
        {colors.length > 1 && (
          <div>
            <label className="label" htmlFor={`${uid}-v`}>Couleur montrée</label>
            <select id={`${uid}-v`} className="input" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
              <option value="">Toutes les couleurs</option>
              {colors.map((c) => (
                <option key={c.variantId} value={c.variantId}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
        <button type="button" className="btn-primary" disabled={progress !== null} onClick={() => fileRef.current?.click()}>
          {progress ? <Spinner /> : <Icon name="upload" className="h-4 w-4" />} {progress ?? "Ajouter des photos"}
        </button>
        <input ref={fileRef} type="file" multiple accept={ALLOWED.join(",")} className="sr-only" tabIndex={-1} aria-label="Fichiers photo" onChange={(e) => upload([...(e.target.files ?? [])])} />
        <p className="min-w-56 flex-1 text-sm text-muted">
          Choisissez plusieurs photos d'un coup, ou déposez-les ici. JPEG, PNG ou WebP, 15 Mo chacune. Elles sont redressées et allégées automatiquement.
        </p>
      </div>
      {errors.length > 0 && (
        <div className="mt-3 space-y-2">
          {errors.map((m) => <ErrorBox key={m} message={m} />)}
        </div>
      )}
    </section>
  );
}
