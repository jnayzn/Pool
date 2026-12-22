import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { useAuth } from "@/store/auth";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import { AI_JOB_STATUS_LABELS, SLOT_LABELS, type AdminAiJob, type AdminModel3D, type AiCheckReport, type Id } from "@/components/admin/adminTypes";
import { errorMessage, formatDateTime } from "@/components/admin/format";
import { Badge, DataTable, EmptyState, ErrorBox, Field, invalid, Notice, PageHeader, Spinner, TableSkeleton, useConfirm } from "@/components/admin/ui";

const VIEWS: { value: string; label: string }[] = [
  { value: "face", label: "Face" },
  { value: "dos", label: "Dos" },
  { value: "gauche", label: "Gauche" },
  { value: "droite", label: "Droite" },
  { value: "dessus", label: "Dessus" },
  { value: "dessous", label: "Dessous" },
  { value: "45", label: "45°" },
];
const MIN_PHOTOS = 4;
const MAX_PHOTOS = 8;
const MAX_BYTES = 10 * 1024 * 1024;
const MIN_SIDE = 512;
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];
const ACTIVE: AdminAiJob["status"][] = ["pending", "running"];

function jobTone(s: AdminAiJob["status"]) {
  if (s === "failed") return "danger" as const;
  if (s === "succeeded") return "warning" as const;
  if (s === "validated" || s === "published") return "success" as const;
  if (s === "pending" || s === "running") return "info" as const;
  return "neutral" as const;
}

function SimulationBanner() {
  return (
    <div role="note" className="mb-6 flex items-start gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 px-5 py-4 text-amber-950">
      <Icon name="info" className="mt-0.5 h-6 w-6 shrink-0" />
      <div>
        <p className="text-base font-extrabold">Mode simulation : aucun prestataire contacté, aucune dépense</p>
        <p className="mt-1 text-sm">
          Les photos sont contrôlées puis conservées localement. Le « résultat » est un modèle déjà livré avec le site, réutilisé : ce n'est pas une
          reconstruction 3D réelle de votre produit. Il doit être positionné dans le Studio puis validé par un humain.
        </p>
      </div>
    </div>
  );
}

export default function AiJobsPage() {
  const config = useAuth((s) => s.config);
  const [params, setParams] = useSearchParams();
  const selected = params.get("tache");
  const jobs = useApi<AdminAiJob[]>("/api/admin/ai/jobs");
  const models = useApi<AdminModel3D[]>("/api/admin/models");
  const [creating, setCreating] = useState(false);
  const simulated = Boolean(config?.aiSimulated) || Boolean(jobs.data?.some((j) => j.simulated));
  const modelName = (id: Id) => models.data?.find((m) => m.id === id)?.name ?? `Modèle n°${id}`;
  const select = (id: Id | null) => {
    const next = new URLSearchParams(params);
    if (id === null) next.delete("tache");
    else next.set("tache", String(id));
    setParams(next, { replace: true, preventScrollReset: true });
  };

  return (
    <>
      <PageHeader
        title="IA 3D (simulation)"
        description="Génération d'un brouillon de modèle 3D à partir de photos. Extension expérimentale : tout résultat passe par un contrôle humain dans AQUA 3D Studio."
        actions={
          !creating && (
            <button type="button" className="btn-accent" onClick={() => setCreating(true)}>
              <Icon name="plus" className="h-4 w-4" /> Nouvelle tâche
            </button>
          )
        }
      />
      {simulated && <SimulationBanner />}
      {!simulated && config && (
        <div className="mb-6">
          <Notice tone="warning">Un prestataire réel est configuré : chaque génération lancée peut être facturée.</Notice>
        </div>
      )}

      {creating && (
        <CreateJobForm
          models={models.data ?? []}
          modelsLoading={models.loading}
          modelsError={models.error?.message ?? null}
          onCancel={() => setCreating(false)}
          onCreated={(job) => {
            setCreating(false);
            jobs.reload();
            select(job.id);
          }}
        />
      )}

      {selected && <JobDetail key={selected} jobId={selected} modelName={modelName} onChanged={jobs.reload} onClose={() => select(null)} />}

      <h2 className="mb-3 mt-8 text-lg font-extrabold text-navy">Tâches</h2>
      {jobs.error && <ErrorBox message={jobs.error.message} onRetry={jobs.reload} />}
      {jobs.loading && !jobs.data && <TableSkeleton cols={5} />}
      {jobs.data && jobs.data.length === 0 && (
        <EmptyState title="Aucune tâche de génération" icon="sparkles">
          Créez une tâche en fournissant 4 à 8 photos du produit (dont une vue de face) et ses dimensions réelles.
        </EmptyState>
      )}
      {jobs.data && jobs.data.length > 0 && (
        <DataTable caption="Tâches de génération 3D">
          <thead>
            <tr>
              <th>Tâche</th>
              <th>Modèle 3D</th>
              <th>Statut</th>
              <th>Prestataire</th>
              <th>Créée</th>
            </tr>
          </thead>
          <tbody>
            {jobs.data.map((j) => (
              <tr key={j.id} className={String(j.id) === selected ? "bg-ice" : "hover:bg-ice/50"}>
                <td>
                  <button type="button" className="font-bold text-navy underline-offset-2 hover:underline" onClick={() => select(j.id)} aria-current={String(j.id) === selected || undefined}>
                    Tâche n°{j.id}
                  </button>
                  <span className="block text-xs text-muted">{j.images.length} photo(s)</span>
                </td>
                <td>{modelName(j.modelId)}</td>
                <td>
                  <Badge tone={jobTone(j.status)}>{AI_JOB_STATUS_LABELS[j.status] ?? j.status}</Badge>
                  {ACTIVE.includes(j.status) && <span className="ml-2 text-xs text-muted">{j.progress} %</span>}
                </td>
                <td>{j.simulated ? <Badge tone="warning">Simulation</Badge> : <span className="text-sm">{j.provider}</span>}</td>
                <td className="text-xs text-muted">{formatDateTime(j.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ création */

interface PhotoSlot {
  key: number;
  file: File | null;
  view: string;
  preview: string | null;
  size: { w: number; h: number } | null;
  error: string | null;
}

let slotSeq = 0;
const newSlot = (view = ""): PhotoSlot => ({ key: ++slotSeq, file: null, view, preview: null, size: null, error: null });

async function readSize(file: File): Promise<{ w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const s = { w: bmp.width, h: bmp.height };
    bmp.close();
    return s;
  } catch {
    return null;
  }
}

function CreateJobForm({
  models,
  modelsLoading,
  modelsError,
  onCancel,
  onCreated,
}: {
  models: AdminModel3D[];
  modelsLoading: boolean;
  modelsError: string | null;
  onCancel: () => void;
  onCreated: (job: AdminAiJob) => void;
}) {
  const [modelId, setModelId] = useState("");
  const [dimensions, setDimensions] = useState("");
  const [slots, setSlots] = useState<PhotoSlot[]>(() => ["face", "dos", "gauche", "droite"].map((v) => newSlot(v)));
  const [errors, setErrors] = useState<{ model?: string; dimensions?: string; photos?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [serverReport, setServerReport] = useState<AiCheckReport | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast((s) => s.show);
  const uid = useId();
  const slotsRef = useRef(slots);
  slotsRef.current = slots;

  useEffect(() => () => slotsRef.current.forEach((s) => s.preview && URL.revokeObjectURL(s.preview)), []);

  const update = (key: number, patch: Partial<PhotoSlot>) => setSlots((ss) => ss.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  async function pick(slot: PhotoSlot, file: File | null) {
    if (slot.preview) URL.revokeObjectURL(slot.preview);
    if (!file) return update(slot.key, { file: null, preview: null, size: null, error: null });
    let err: string | null = null;
    if (!ALLOWED.includes(file.type)) err = "Format refusé : JPEG, PNG ou WebP uniquement.";
    else if (file.size > MAX_BYTES) err = "Photo trop lourde (10 Mo maximum).";
    const preview = err ? null : URL.createObjectURL(file);
    update(slot.key, { file, preview, size: null, error: err });
    if (!err) {
      const size = await readSize(file);
      update(slot.key, {
        size,
        error: size && Math.min(size.w, size.h) < MIN_SIDE ? `Résolution insuffisante (${size.w}×${size.h}) : au moins ${MIN_SIDE} px de côté.` : null,
      });
    }
  }

  function validate() {
    const e: typeof errors = {};
    if (!modelId) e.model = "Choisissez le modèle 3D à alimenter (créez-le d'abord dans AQUA 3D Studio si besoin).";
    if (dimensions.trim().length < 3) e.dimensions = "Indiquez les dimensions réelles du produit (ex. largeur 16 cm, hauteur 4 cm).";
    const filled = slots.filter((s) => s.file);
    const views = filled.map((s) => s.view);
    if (filled.length < MIN_PHOTOS || filled.length > MAX_PHOTOS) e.photos = `Fournissez entre ${MIN_PHOTOS} et ${MAX_PHOTOS} photos (actuellement ${filled.length}).`;
    else if (filled.some((s) => !s.view)) e.photos = "Indiquez la vue de chaque photo.";
    else if (new Set(views).size !== views.length) e.photos = "Chaque vue ne peut être utilisée qu'une seule fois.";
    else if (!views.includes("face")) e.photos = "Ajoutez au moins une vue de face.";
    else if (filled.some((s) => s.error)) e.photos = "Corrigez les photos signalées.";
    return e;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    setServerReport(null);
    if (Object.keys(e).length) return;
    const fd = new FormData();
    fd.append("modelId", modelId);
    fd.append("dimensions", dimensions.trim());
    for (const s of slots.filter((x) => x.file)) {
      fd.append("images", s.file!);
      fd.append("views", s.view);
    }
    setSaving(true);
    setError(null);
    try {
      const job = await api<AdminAiJob>("/api/admin/ai/jobs", { method: "POST", body: fd });
      toast("Photos contrôlées : la tâche est prête à être lancée.");
      onCreated(job);
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError && err.details && typeof err.details === "object" && "checks" in err.details) {
        setServerReport(err.details.checks as AiCheckReport);
      }
    } finally {
      setSaving(false);
    }
  }

  const usedViews = new Set(slots.map((s) => s.view).filter(Boolean));

  return (
    <form onSubmit={submit} noValidate className="card mb-6 space-y-5 p-6" aria-labelledby={`${uid}-t`}>
      <h2 id={`${uid}-t`} className="text-lg font-extrabold text-navy">
        Nouvelle tâche de génération
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Modèle 3D cible" htmlFor={`${uid}-m`} error={errors.model ?? modelsError} required hint="Le brouillon généré deviendra une nouvelle version de ce modèle.">
          <select id={`${uid}-m`} className="input" value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={modelsLoading} {...invalid(`${uid}-m`, errors.model)}>
            <option value="">{modelsLoading ? "Chargement…" : "— Choisir —"}</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({SLOT_LABELS[m.slot]})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Dimensions réelles" htmlFor={`${uid}-d`} error={errors.dimensions} required hint="Mesurées sur le produit, en centimètres.">
          <textarea id={`${uid}-d`} className="input min-h-11" value={dimensions} onChange={(e) => setDimensions(e.target.value)} placeholder="ex. largeur 16 cm × hauteur 4,5 cm × profondeur 6 cm" {...invalid(`${uid}-d`, errors.dimensions)} />
        </Field>
      </div>

      <fieldset>
        <legend className="label">
          Photos ({MIN_PHOTOS} à {MAX_PHOTOS}, une vue différente chacune, dont « face »)
        </legend>
        <p className="mb-3 text-xs text-muted">JPEG, PNG ou WebP · 10 Mo maximum · au moins {MIN_SIDE} px de côté · fond neutre et produit entier conseillés.</p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {slots.map((s, i) => (
            <li key={s.key} className={`rounded-xl border p-3 ${s.error ? "border-red-300 bg-red-50/50" : "border-navy/10"}`}>
              <div className="mb-2 flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-ice">
                {s.preview ? <img src={s.preview} alt={`Aperçu de la photo ${i + 1}`} className="h-full w-full object-contain" /> : <Icon name="upload" className="h-8 w-8 text-muted" />}
              </div>
              <label htmlFor={`${uid}-v${s.key}`} className="sr-only">
                Vue de la photo {i + 1}
              </label>
              <select id={`${uid}-v${s.key}`} className="input mb-2 py-1.5 text-sm" value={s.view} onChange={(e) => update(s.key, { view: e.target.value })}>
                <option value="">Vue…</option>
                {VIEWS.map((v) => (
                  <option key={v.value} value={v.value} disabled={usedViews.has(v.value) && s.view !== v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
              <label htmlFor={`${uid}-f${s.key}`} className="sr-only">
                Fichier de la photo {i + 1}
              </label>
              <input
                id={`${uid}-f${s.key}`}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="block w-full text-xs file:mr-2 file:rounded-full file:border-0 file:bg-ice file:px-2 file:py-1 file:font-semibold file:text-navy"
                onChange={(e) => void pick(s, e.target.files?.[0] ?? null)}
              />
              {s.size && !s.error && (
                <p className="mt-1 text-xs text-muted">
                  {s.size.w}×{s.size.h} px
                </p>
              )}
              {s.error && <p className="mt-1 text-xs font-semibold text-red-700">{s.error}</p>}
              {slots.length > MIN_PHOTOS && (
                <button
                  type="button"
                  className="mt-2 text-xs font-bold text-red-700 hover:underline"
                  onClick={() => {
                    if (s.preview) URL.revokeObjectURL(s.preview);
                    setSlots((ss) => ss.filter((x) => x.key !== s.key));
                  }}
                >
                  Retirer
                </button>
              )}
            </li>
          ))}
        </ul>
        {slots.length < MAX_PHOTOS && (
          <button type="button" className="btn-ghost mt-3 px-3 py-1.5 text-sm" onClick={() => setSlots((ss) => [...ss, newSlot()])}>
            <Icon name="plus" className="h-4 w-4" /> Ajouter une photo
          </button>
        )}
        {errors.photos && (
          <p role="alert" className="mt-2 text-sm font-semibold text-red-700">
            {errors.photos}
          </p>
        )}
      </fieldset>

      {error && <ErrorBox message={error} />}
      {serverReport && <ChecksReport report={serverReport} />}

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? <Spinner /> : <Icon name="upload" className="h-4 w-4" />} Envoyer et contrôler les photos
        </button>
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  );
}

function ChecksReport({ report }: { report: AiCheckReport }) {
  return (
    <div className="rounded-xl border border-navy/10 p-4">
      <p className="mb-2 flex items-center gap-2 font-bold text-navy">
        Contrôles du serveur {report.ok ? <Badge tone="success">Conformes</Badge> : <Badge tone="danger">Non conformes</Badge>}
      </p>
      {report.errors?.length > 0 && (
        <ul className="mb-2 list-disc pl-5 text-sm text-red-800">
          {report.errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      {report.images?.length > 0 && (
        <ul className="space-y-1 text-sm">
          {report.images.map((img) => (
            <li key={img.index} className="flex flex-wrap items-start gap-2">
              <Icon name={img.ok ? "check" : "close"} className={`mt-0.5 h-4 w-4 ${img.ok ? "text-emerald-700" : "text-red-700"}`} />
              <span>
                Photo {img.index} « {img.view || "vue absente"} »{img.width && img.height ? ` — ${img.width}×${img.height} px` : ""}
                {img.problems.length > 0 && <span className="block text-red-800">{img.problems.join(" ")}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function isReport(x: unknown): x is AiCheckReport {
  return Boolean(x && typeof x === "object" && "ok" in (x as object) && "images" in (x as object));
}

/* ------------------------------------------------------------------ détail + suivi */

function JobDetail({ jobId, modelName, onChanged, onClose }: { jobId: string; modelName: (id: Id) => string; onChanged: () => void; onClose: () => void }) {
  const [job, setJob] = useState<AdminAiJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, element: confirmDialog } = useConfirm();
  const toast = useToast((s) => s.show);
  const config = useAuth((s) => s.config);
  const lastStatus = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const j = await api<AdminAiJob>(`/api/admin/ai/jobs/${jobId}`);
      setJob(j);
      setError(null);
      if (lastStatus.current && lastStatus.current !== j.status) onChanged();
      lastStatus.current = j.status;
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [jobId, onChanged]);

  useEffect(() => {
    void load();
  }, [load]);

  const polling = job ? ACTIVE.includes(job.status) : false;
  useEffect(() => {
    if (!polling) return;
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [polling, load]);

  async function start() {
    if (!job) return;
    const sim = job.simulated || config?.aiSimulated;
    const ok = await confirm({
      title: "Lancer la génération ?",
      message: sim
        ? "Mode simulation : aucun prestataire n'est contacté et rien n'est facturé. Le résultat sera un modèle déjà livré avec le site, pas une reconstruction de vos photos."
        : "Un prestataire réel va être sollicité : cette génération peut être facturée.",
      confirmLabel: "Lancer la génération",
    });
    if (ok === null) return;
    setBusy(true);
    try {
      await api(`/api/admin/ai/jobs/${job.id}/start`, { method: "POST" });
      toast(sim ? "Génération simulée lancée." : "Génération lancée.");
    } catch (e) {
      toast(errorMessage(e), { tone: "error" });
    } finally {
      setBusy(false);
      await load();
      onChanged();
    }
  }

  async function validate() {
    if (!job) return;
    const ok = await confirm({
      title: "Valider ce brouillon (contrôle humain) ?",
      message:
        "Confirmez avoir vérifié le positionnement du brouillon sur le nageur dans AQUA 3D Studio. La validation ne publie pas le modèle : la publication se fait depuis le Studio.",
      confirmLabel: "Valider",
    });
    if (ok === null) return;
    setBusy(true);
    try {
      await api(`/api/admin/ai/jobs/${job.id}/validate`, { method: "POST" });
      toast("Brouillon validé.");
    } catch (e) {
      toast(errorMessage(e), { tone: "error" });
    } finally {
      setBusy(false);
      await load();
      onChanged();
    }
  }

  return (
    <section className="card mb-6 p-6" aria-labelledby="job-title" aria-live="polite">
      {confirmDialog}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <h2 id="job-title" className="text-lg font-extrabold text-navy">
          Tâche n°{jobId}
          {job && <span className="ml-2 align-middle text-sm font-semibold text-muted">· {modelName(job.modelId)}</span>}
        </h2>
        <button type="button" className="btn-ghost px-3 py-1 text-sm" onClick={onClose}>
          Fermer
        </button>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!job && !error && (
        <p className="flex items-center gap-2 text-sm text-muted" role="status">
          <Spinner /> Chargement…
        </p>
      )}
      {job && (
        <div className="space-y-4">
          {job.simulated && (
            <Notice tone="warning">
              <strong>Simulation</strong> — {job.notice ?? "aucune photo n'est envoyée à un service externe et aucun modèle réel n'est produit."}
            </Notice>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={jobTone(job.status)}>{AI_JOB_STATUS_LABELS[job.status] ?? job.status}</Badge>
            <span className="text-sm text-muted">
              Prestataire : {job.simulated ? "simulation locale" : job.provider} · créée le {formatDateTime(job.createdAt)}
            </span>
          </div>

          {(ACTIVE.includes(job.status) || job.status === "succeeded" || job.status === "validated") && (
            <div>
              <div className="mb-1 flex justify-between text-sm">
                <span>{job.simulated ? "Progression (simulée)" : "Progression"}</span>
                <span className="font-bold">{job.progress} %</span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-ice" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress} aria-label="Progression de la génération">
                <div className="h-full rounded-full bg-turquoise transition-all" style={{ width: `${Math.min(100, Math.max(0, job.progress))}%` }} />
              </div>
              {polling && <p className="mt-1 text-xs text-muted">Actualisation automatique toutes les 2 secondes…</p>}
            </div>
          )}

          {isReport(job.checks) && <ChecksReport report={job.checks} />}

          {job.images.length > 0 && (
            <p className="text-sm text-muted">
              Vues fournies : {job.images.map((i) => VIEWS.find((v) => v.value === i.view)?.label ?? i.view).join(", ")}
            </p>
          )}

          {job.status === "failed" && <ErrorBox message={job.error ?? "La génération a échoué."} />}

          <div className="flex flex-wrap gap-2">
            {job.status === "checked" && (
              <button type="button" className="btn-accent" disabled={busy} onClick={start}>
                {busy ? <Spinner /> : <Icon name="sparkles" className="h-4 w-4" />} Lancer la génération{job.simulated ? " (simulation)" : ""}
              </button>
            )}
            {(job.status === "succeeded" || job.status === "validated" || job.status === "published") && (
              <Link to={`/admin/studio/${job.modelId}`} className="btn-primary">
                <Icon name="cube" className="h-4 w-4" /> Positionner le brouillon dans le Studio
              </Link>
            )}
            {job.status === "succeeded" && (
              <button type="button" className="btn-ghost" disabled={busy} onClick={validate}>
                <Icon name="check" className="h-4 w-4" /> Valider (contrôle humain)
              </button>
            )}
          </div>
          {job.status === "succeeded" && (
            <p className="text-xs text-muted">
              Le brouillon {job.resultVersionId ? `(version n°${job.resultVersionId}) ` : ""}n'est visible d'aucun client : ouvrez-le dans le Studio, ajustez sa position
              sur le nageur, puis validez ici.
            </p>
          )}
          {job.status === "validated" && <Notice tone="success">Brouillon validé par un administrateur. Publiez-le depuis AQUA 3D Studio pour le rendre visible en cabine.</Notice>}
        </div>
      )}
    </section>
  );
}
