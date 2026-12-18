import { useEffect, useId, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import { errorMessage, fieldErrors, SLUG_RE, slugify } from "./format";
import { DataTable, EmptyState, ErrorBox, Field, invalid, Modal, PageHeader, Spinner, TableSkeleton, useConfirm } from "./ui";

/** CRUD minimal pour les entités {id, name, slug, sort?} (catégories, marques). */
export function SimpleCrud<T extends { id: number; name: string; slug: string; sort?: number }>({
  title,
  description,
  endpoint,
  singular,
  withSort = false,
}: {
  title: string;
  description: string;
  endpoint: string;
  singular: string;
  withSort?: boolean;
}) {
  const { data, error, loading, reload } = useApi<T[]>(endpoint);
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const { confirm, element: confirmDialog } = useConfirm();
  const toast = useToast((s) => s.show);

  async function remove(item: T) {
    const ok = await confirm({
      title: `Supprimer « ${item.name} » ?`,
      message: "La suppression est refusée par le serveur si l'élément est encore utilisé par des produits.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (ok === null) return;
    try {
      await api(`${endpoint}/${item.id}`, { method: "DELETE" });
      toast(`${singular} supprimée.`);
    } catch (e) {
      toast(errorMessage(e), { tone: "error" });
    }
    reload();
  }

  const rows = data ? [...data].sort((a, b) => (withSort ? (a.sort ?? 0) - (b.sort ?? 0) : 0) || a.name.localeCompare(b.name, "fr")) : [];

  return (
    <>
      {confirmDialog}
      <PageHeader
        title={title}
        description={description}
        actions={
          <button type="button" className="btn-accent" onClick={() => setEditing("new")}>
            <Icon name="plus" className="h-4 w-4" /> Ajouter
          </button>
        }
      />
      {error && <ErrorBox message={error.message} onRetry={reload} />}
      {loading && !data && <TableSkeleton cols={withSort ? 4 : 3} />}
      {data && rows.length === 0 && <EmptyState title={`Aucune ${singular.toLowerCase()}`}>Ajoutez-en une avec le bouton « Ajouter ».</EmptyState>}
      {rows.length > 0 && (
        <DataTable caption={title}>
          <thead>
            <tr>
              <th>Nom</th>
              <th>Slug</th>
              {withSort && <th className="text-right">Ordre</th>}
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <tr key={item.id}>
                <td className="font-semibold text-navy">{item.name}</td>
                <td className="font-mono text-xs text-muted">{item.slug}</td>
                {withSort && <td className="text-right">{item.sort}</td>}
                <td className="text-right">
                  <div className="inline-flex gap-2">
                    <button type="button" className="btn-ghost px-3 py-1 text-xs" onClick={() => setEditing(item)} aria-label={`Modifier ${item.name}`}>
                      Modifier
                    </button>
                    <button type="button" className="btn-ghost px-3 py-1 text-xs text-red-700" onClick={() => remove(item)} aria-label={`Supprimer ${item.name}`}>
                      Supprimer
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      <Modal open={editing !== null} title={editing === "new" ? `Nouvelle ${singular.toLowerCase()}` : `Modifier ${singular.toLowerCase()}`} onClose={() => setEditing(null)}>
        {editing !== null && (
          <CrudForm
            key={editing === "new" ? "new" : editing.id}
            item={editing === "new" ? null : editing}
            endpoint={endpoint}
            withSort={withSort}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              toast("Enregistré.");
              reload();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function CrudForm({
  item,
  endpoint,
  withSort,
  onClose,
  onSaved,
}: {
  item: { id: number; name: string; slug: string; sort?: number } | null;
  endpoint: string;
  withSort: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [slug, setSlug] = useState(item?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(item));
  const [sort, setSort] = useState(String(item?.sort ?? 0));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const uid = useId();

  useEffect(() => {
    if (!slugTouched) setSlug(slugify(name));
  }, [name, slugTouched]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Le nom est obligatoire.";
    if (!slug.trim()) errs.slug = "Le slug est obligatoire.";
    else if (!SLUG_RE.test(slug)) errs.slug = "Minuscules, chiffres et tirets uniquement.";
    if (withSort && !/^-?\d+$/.test(sort.trim())) errs.sort = "Nombre entier attendu.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const body: Record<string, unknown> = { name: name.trim(), slug: slug.trim() };
    if (withSort) body.sort = Number(sort);
    setSaving(true);
    setError(null);
    try {
      if (item) await api(`${endpoint}/${item.id}`, { method: "PATCH", json: body });
      else await api(endpoint, { method: "POST", json: body });
      onSaved();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Nom" htmlFor={`${uid}-n`} error={errors.name} required>
        <input id={`${uid}-n`} className="input" value={name} autoFocus onChange={(e) => setName(e.target.value)} {...invalid(`${uid}-n`, errors.name)} />
      </Field>
      <Field label="Slug (adresse)" htmlFor={`${uid}-s`} error={errors.slug} required>
        <input
          id={`${uid}-s`}
          className="input font-mono text-sm"
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value.toLowerCase());
          }}
          {...invalid(`${uid}-s`, errors.slug)}
        />
      </Field>
      {withSort && (
        <Field label="Ordre d'affichage" htmlFor={`${uid}-o`} error={errors.sort}>
          <input id={`${uid}-o`} className="input" inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} {...invalid(`${uid}-o`, errors.sort)} />
        </Field>
      )}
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
