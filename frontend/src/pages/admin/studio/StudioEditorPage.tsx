import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { TryOnViewer } from "@/components/tryon/TryOnViewer";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { useApi } from "@/hooks/useApi";
import { api, ApiError } from "@/lib/api";
import type { AnchorName, FittingSettings, MaterialSetting, TryOnCatalog, Vec3 } from "@/lib/types";
import type { EquipSpec } from "@/three/runtime/Equipment";
import { builtinUrl } from "@/three/runtime/gltfCache";
import { StudioGizmo, StudioProbe, type GizmoMode, type StudioProbeApi } from "@/three/runtime/StudioHelpers";
import { ANCHORS } from "@/three/anchors";
import type { PenetrationReport } from "@/three/clearance";
import { itemUrl } from "@/pages/CabinPage";
import { SLOT_LABEL, type StudioModel, type StudioVersion } from "./StudioListPage";

const DEFAULT_SLOTS = { goggles: ["frame", "lens", "gasket", "strap", "clip", "logo"], cap: ["shell", "inner", "logo"] } as const;
const STATUS_LABEL = { draft: "Brouillon", published: "Publiée", archived: "Archivée" } as const;
const DEG = 180 / Math.PI;

/** Contrôle rapide d'un GLB avant envoi (le serveur refait tous les contrôles). */
async function precheckGlb(file: File): Promise<string | null> {
  if (!/\.glb$/i.test(file.name)) return "Le fichier doit avoir l'extension .glb (glTF binaire). Pour un .gltf, empaquetez d'abord ses dépendances en un GLB autonome.";
  if (file.size > 15 * 1024 * 1024) return `Fichier trop volumineux (${(file.size / 1048576).toFixed(1)} Mo, maximum 15 Mo). Compressez la géométrie et les textures.`;
  const head = new DataView(await file.slice(0, 12).arrayBuffer());
  if (head.byteLength < 12 || head.getUint32(0, true) !== 0x46546c67) return "Signature invalide : ce fichier n'est pas un GLB.";
  if (head.getUint32(4, true) !== 2) return "Version glTF non prise en charge (2.0 attendue).";
  return null;
}

export default function StudioEditorPage() {
  const { modelId } = useParams();
  const { data: model, reload, error } = useApi<StudioModel>(`/api/admin/models/${modelId}`);
  const { data: catalog } = useApi<TryOnCatalog>("/api/tryon/catalog");
  const toast = useToast();
  const [versionId, setVersionId] = useState<number | null>(null);
  const [settings, setSettings] = useState<FittingSettings | null>(null);
  const [notes, setNotes] = useState("");
  const [past, setPast] = useState<FittingSettings[]>([]);
  const [future, setFuture] = useState<FittingSettings[]>([]);
  const [mode, setMode] = useState<GizmoMode>("translate");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [partnerId, setPartnerId] = useState<string>("");
  const [tint, setTint] = useState<string>("");
  const [report, setReport] = useState<PenetrationReport | null>(null);
  const [slots, setSlots] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadReport, setUploadReport] = useState<{ ok: boolean; errors: string[]; warnings: string[]; stats: Record<string, unknown> } | null>(null);
  const probe = useRef<StudioProbeApi | null>(null);

  const versions = model?.versions ?? [];
  const version = versions.find((v) => v.id === versionId) ?? null;
  const editable = version?.status === "draft";

  // Version affichée par défaut : brouillon le plus récent, sinon la publiée
  useEffect(() => {
    if (!model || versionId) return;
    const v = model.versions?.find((x) => x.status === "draft") ?? model.publishedVersion ?? model.versions?.[0];
    if (v) setVersionId(v.id);
  }, [model, versionId]);
  useEffect(() => {
    if (!version) return;
    setSettings(structuredClone(version.settings));
    setNotes(version.notes);
    setPast([]);
    setFuture([]);
    setReport(null);
  }, [version?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback(
    (next: FittingSettings) => {
      if (!settings || !editable) return;
      setPast((p) => [...p.slice(-49), settings]);
      setFuture([]);
      setSettings(next);
      setReport(null);
    },
    [settings, editable],
  );
  const undo = () => {
    if (!past.length || !settings) return;
    setFuture((f) => [settings, ...f]);
    setSettings(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
  };
  const redo = () => {
    if (!future.length || !settings) return;
    setPast((p) => [...p, settings]);
    setSettings(future[0]);
    setFuture((f) => f.slice(1));
  };
  const resetInitial = () => version && update(structuredClone(version.settings));

  // Équipement partenaire (autre emplacement) pour vérifier la compatibilité
  const partners = model ? (model.slot === "goggles" ? catalog?.caps : catalog?.goggles) ?? [] : [];
  const partner = partners.find((p) => String(p.productId) === partnerId) ?? null;

  const url = version ? version.fileUrl ?? (version.proceduralKey ? builtinUrl(version.proceduralKey) : model?.proceduralKey ? builtinUrl(model.proceduralKey) : "") : "";
  const editedSpec: EquipSpec | null =
    model && version && settings && url
      ? { slot: model.slot, id: `studio-${version.id}`, url, settings, tintHex: tint || null, capKey: model.slot === "goggles" ? partner?.proceduralKey ?? null : null }
      : null;
  const partnerSpec: EquipSpec | null = partner
    ? {
        slot: partner.slot,
        id: `partner-${partner.productId}`,
        url: itemUrl(partner),
        settings: partner.version.settings,
        tintHex: partner.variants[0]?.colorHex ?? null,
        capKey: partner.slot === "goggles" ? model?.proceduralKey ?? null : null,
      }
    : null;
  const goggles = model?.slot === "goggles" ? editedSpec : partnerSpec;
  const cap = model?.slot === "cap" ? editedSpec : partnerSpec;

  const materialSlots = useMemo(() => {
    const set = new Set<string>([...(model ? DEFAULT_SLOTS[model.slot] : []), ...slots, ...Object.keys(settings?.materials ?? {})]);
    return [...set];
  }, [model, slots, settings]);

  if (error) return <p className="rounded-xl bg-red-50 p-4 text-red-800">{error.message}</p>;
  if (!model) return <div className="h-96 animate-pulse rounded-2xl bg-ice" />;

  const vec = (key: "position" | "rotationDeg", i: number, value: number) => {
    if (!settings) return;
    const v = [...settings[key]] as Vec3;
    v[i] = key === "position" ? value / 1000 : value;
    update({ ...settings, [key]: v });
  };
  const setMat = (slot: string, patch: MaterialSetting) => settings && update({ ...settings, materials: { ...settings.materials, [slot]: { ...settings.materials[slot], ...patch } } });

  const save = async () => {
    if (!version || !settings) return;
    try {
      await api(`/api/admin/model-versions/${version.id}`, { method: "PATCH", json: { settings, notes } });
      toast.show(`Version v${version.version} enregistrée.`);
      reload();
    } catch (e) {
      toast.show((e as ApiError).message, { tone: "error" });
    }
  };
  const action = async (path: string, ok: string, json?: unknown) => {
    try {
      const v = await api<StudioVersion>(path, { method: "POST", json: json ?? {} });
      toast.show(ok);
      setVersionId(v.id);
      reload();
    } catch (e) {
      toast.show((e as ApiError).message, { tone: "error" });
    }
  };
  const upload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("file") as File | null;
    setUploadReport(null);
    if (!file || file.size === 0) return;
    const pre = await precheckGlb(file);
    if (pre) {
      setUploadReport({ ok: false, errors: [pre], warnings: [], stats: {} });
      return;
    }
    setUploading(true);
    try {
      const res = await api<{ version: StudioVersion; report: { ok: boolean; errors: string[]; warnings: string[]; stats: Record<string, unknown> } }>(`/api/admin/models/${model.id}/versions`, { method: "POST", body: form });
      setUploadReport(res.report);
      setVersionId(res.version.id);
      reload();
      toast.show(`Version v${res.version.version} importée en brouillon.`);
    } catch (err) {
      const ex = err as ApiError;
      const d = ex.details as { errors?: string[]; warnings?: string[]; stats?: Record<string, unknown> };
      setUploadReport({ ok: false, errors: d?.errors?.length ? d.errors : [ex.message], warnings: d?.warnings ?? [], stats: d?.stats ?? {} });
    } finally {
      setUploading(false);
    }
  };
  const analyze = () => {
    const r = probe.current?.analyze() ?? null;
    setReport(r);
    if (probe.current) setSlots(probe.current.materialSlots());
  };

  const numberField = (label: string, value: number, onChange: (v: number) => void, step = 0.5, testid?: string) => (
    <label className="block text-xs font-semibold text-navy">
      {label}
      <input type="number" step={step} className="input !px-2 !py-1 text-sm" value={Number(value.toFixed(3))} disabled={!editable} onChange={(e) => onChange(Number(e.target.value))} data-testid={testid} />
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/admin/studio" className="inline-flex items-center gap-1 text-[15px] font-bold text-navy hover:underline"><Icon name="chevron" className="h-4 w-4 rotate-180" /> AQUA 3D Studio</Link>
          <h1 className="title-2 mt-1">{model.name} <span className="text-base font-semibold tracking-normal text-muted">{SLOT_LABEL[model.slot]}</span></h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={`btn-ghost !py-1.5 text-sm ${device === "desktop" ? "!bg-navy !text-white" : ""}`} onClick={() => setDevice("desktop")}>Ordinateur</button>
          <button className={`btn-ghost !py-1.5 text-sm ${device === "mobile" ? "!bg-navy !text-white" : ""}`} onClick={() => setDevice("mobile")}>Téléphone</button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <div className="flex justify-center rounded-2xl bg-navy/5 p-2">
          <div className={device === "mobile" ? "h-[700px] w-[390px] overflow-hidden rounded-[2rem] border-8 border-navy" : "h-[640px] w-full overflow-hidden rounded-xl"}>
            <TryOnViewer className="h-full w-full" goggles={goggles} cap={cap} fallback={<p className="p-4">WebGL requis pour le studio.</p>}>
              <StudioGizmo
                slot={model.slot}
                mode={mode}
                enabled={Boolean(editable)}
                onChange={({ position, rotation, scale }) => {
                  if (!settings) return;
                  const a = ANCHORS[settings.anchor];
                  update({
                    ...settings,
                    position: [position.x - a[0], position.y - a[1], position.z - a[2]],
                    rotationDeg: [rotation.x * DEG, rotation.y * DEG, rotation.z * DEG],
                    scale: Number(scale.toFixed(4)),
                  });
                }}
              />
              <StudioProbe slot={model.slot} onReady={(p) => (probe.current = p)} />
            </TryOnViewer>
          </div>
        </div>

        <aside className="space-y-4">
          <section className="card p-4">
            <p className="font-bold text-navy">Versions</p>
            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm">
              {versions.map((v) => (
                <li key={v.id}>
                  <button className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left ${v.id === versionId ? "bg-turquoise-50" : "hover:bg-ice"}`} onClick={() => setVersionId(v.id)} data-testid={`version-${v.version}`}>
                    <span>v{v.version}, {v.kind === "glb" ? "GLB importé" : "livré avec le site"}{v.simulated ? " (simulation IA)" : ""}</span>
                    <span className={`rounded-full px-2 text-xs font-bold ${v.status === "published" ? "bg-emerald-100 text-emerald-800" : v.status === "draft" ? "bg-amber-100 text-amber-800" : "bg-navy/10 text-navy"}`}>{STATUS_LABEL[v.status]}</span>
                  </button>
                </li>
              ))}
            </ul>
            {version && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-ghost !py-1.5 text-sm" onClick={() => action(`/api/admin/models/${model.id}/versions/duplicate`, "Nouveau brouillon créé avec les mêmes réglages.", { fromVersionId: version.id })} data-testid="duplicate">Dupliquer en brouillon</button>
                {version.status === "draft" && <button className="btn-accent !py-1.5 text-sm" onClick={() => action(`/api/admin/model-versions/${version.id}/publish`, `v${version.version} publiée : la cabine l'affiche désormais.`)} data-testid="publish">Publier</button>}
                {version.status === "archived" && <button className="btn-ghost !py-1.5 text-sm" onClick={() => action(`/api/admin/model-versions/${version.id}/restore`, `v${version.version} restaurée avec ses réglages.`)} data-testid="restore">Restaurer</button>}
              </div>
            )}
            {version && <p className="mt-2 text-xs text-muted">Licence : {version.license || "non renseignée"}{version.sha256 ? `, empreinte ${version.sha256.slice(0, 12)}…` : ""}</p>}
          </section>

          <section className="card p-4">
            <div className="flex items-center justify-between">
              <p className="font-bold text-navy">Positionnement</p>
              <div className="flex gap-1">
                <button className="btn-ghost !p-1.5" onClick={undo} disabled={!past.length} aria-label="Annuler" title="Annuler"><Icon name="undo" className="h-4 w-4" /></button>
                <button className="btn-ghost !p-1.5" onClick={redo} disabled={!future.length} aria-label="Rétablir" title="Rétablir"><Icon name="redo" className="h-4 w-4" /></button>
                <button className="btn-ghost !px-2 !py-1 text-xs" onClick={resetInitial} disabled={!editable}>Valeurs initiales</button>
              </div>
            </div>
            {!editable && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Cette version n'est pas un brouillon : dupliquez-la pour modifier ses réglages.</p>}
            {settings && (
              <div className="mt-3 space-y-3">
                <div className="flex gap-1" role="group" aria-label="Poignée">
                  {(["translate", "rotate", "scale"] as const).map((m) => (
                    <button key={m} className={`btn-ghost flex-1 !py-1 text-xs ${mode === m ? "!bg-navy !text-white" : ""}`} onClick={() => setMode(m)}>{m === "translate" ? "Déplacer" : m === "rotate" ? "Pivoter" : "Échelle"}</button>
                  ))}
                </div>
                <label className="block text-xs font-semibold text-navy">
                  Point d'ancrage
                  <select className="input !py-1 text-sm" value={settings.anchor} disabled={!editable} onChange={(e) => update({ ...settings, anchor: e.target.value as AnchorName })}>
                    <option value="eyes">Yeux</option><option value="skull">Crâne</option><option value="nose">Nez (réservé)</option><option value="ears">Oreilles (réservé)</option>
                  </select>
                </label>
                <p className="text-xs font-semibold text-muted">Position (mm, relative à l'ancre)</p>
                <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => numberField("XYZ"[i], settings.position[i] * 1000, (v) => vec("position", i, v), 0.5, `pos-${"xyz"[i]}`))}</div>
                <p className="text-xs font-semibold text-muted">Rotation (degrés)</p>
                <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => numberField("XYZ"[i], settings.rotationDeg[i], (v) => vec("rotationDeg", i, v), 0.5))}</div>
                {numberField("Échelle", settings.scale, (v) => update({ ...settings, scale: Math.min(10, Math.max(0.1, v || 1)) }), 0.01, "scale")}
              </div>
            )}
          </section>

          {settings && (
            <section className="card p-4">
              <p className="font-bold text-navy">Matériaux</p>
              <label className="mt-2 block text-xs font-semibold text-navy">
                Emplacement teinté par la couleur de la variante
                <select className="input !py-1 text-sm" value={settings.tintSlot ?? ""} disabled={!editable} onChange={(e) => update({ ...settings, tintSlot: e.target.value || null })}>
                  <option value="">Aucun</option>
                  {materialSlots.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
              <label className="mt-2 block text-xs font-semibold text-navy">Couleur d'aperçu de variante <input type="color" value={tint || "#00b8c4"} onChange={(e) => setTint(e.target.value)} className="ml-2 align-middle" /> <button className="text-xs underline" onClick={() => setTint("")}>aucune</button></label>
              <div className="mt-3 space-y-3">
                {materialSlots.map((slot) => {
                  const m = settings.materials[slot] ?? {};
                  const slider = (k: keyof MaterialSetting, label: string, max = 1) => (
                    <label className="flex items-center gap-2 text-xs">
                      <span className="w-20">{label}</span>
                      <input type="range" min={0} max={max} step={0.01} value={(m[k] as number | undefined) ?? (k === "opacity" ? 1 : k === "envMapIntensity" ? 1 : 0.5)} disabled={!editable} onChange={(e) => setMat(slot, { [k]: Number(e.target.value) })} className="flex-1" />
                      <span className="w-8 text-right tabular-nums">{((m[k] as number | undefined) ?? 0).toFixed(2)}</span>
                    </label>
                  );
                  return (
                    <details key={slot} className="rounded-lg border border-navy/10 p-2" open={slot === "lens" || slot === "shell"}>
                      <summary className="cursor-pointer text-sm font-semibold text-navy">{slot}{slot === "lens" ? " (verres)" : ""}</summary>
                      <div className="mt-2 space-y-1.5">
                        <label className="flex items-center gap-2 text-xs"><span className="w-20">Couleur</span><input type="color" value={m.color ?? "#ffffff"} disabled={!editable} onChange={(e) => setMat(slot, { color: e.target.value })} /></label>
                        {slider("roughness", "Rugosité")}
                        {slider("metalness", "Métal")}
                        {slider("opacity", slot === "lens" ? "Transparence" : "Opacité")}
                        {slider("envMapIntensity", "Reflets", 3)}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          )}

          <section className="card p-4">
            <p className="font-bold text-navy">Contrôle de compatibilité</p>
            <label className="mt-2 block text-xs font-semibold text-navy">
              Porter avec
              <select className="input !py-1 text-sm" value={partnerId} onChange={(e) => setPartnerId(e.target.value)}>
                <option value="">Rien</option>
                {partners.map((p) => <option key={p.productId} value={String(p.productId)}>{p.productName}</option>)}
              </select>
            </label>
            <button className="btn-ghost mt-2 w-full !py-1.5 text-sm" onClick={analyze} data-testid="analyze">Analyser la pénétration dans la tête</button>
            {report && (
              <p className={`mt-2 rounded-lg p-2 text-xs ${report.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`} data-testid="analyze-result">
                {report.ok ? `Aucun sommet dans la tête au-delà de 2 mm (${report.vertices} sommets analysés).` : `${report.inside} sommets pénètrent la tête (jusqu'à ${(report.maxDepth * 1000).toFixed(1)} mm). Corrigez la position ou la géométrie.`}
              </p>
            )}
            <p className="mt-2 text-xs text-muted">Vérifiez aussi visuellement le nez, les tempes et l'arrière du crâne avec les vues Face / Profil / Dos.</p>
            <CompatibilityEditor model={model} />
          </section>

          <section className="card p-4">
            <p className="font-bold text-navy">Notes de version</p>
            <textarea className="input mt-2 text-sm" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!editable} />
            <button className="btn-primary mt-3 w-full" onClick={save} disabled={!editable} data-testid="save-settings"><Icon name="save" /> Enregistrer le brouillon</button>
          </section>

          <section className="card p-4">
            <p className="font-bold text-navy">Importer un GLB</p>
            <p className="mt-1 text-xs text-muted">Convention : mètres, +Y haut, +Z avant, origine sur l'ancre ; noms de matériaux = emplacements (frame, lens, strap…). Chaque import crée une nouvelle version en brouillon.</p>
            <form onSubmit={upload} className="mt-2 space-y-2">
              <input type="file" name="file" accept=".glb,model/gltf-binary" className="block w-full text-sm" required data-testid="glb-file" />
              <textarea name="license" className="input text-sm" rows={2} placeholder="Licence / droits (obligatoire) : fournisseur, référence du contrat…" required />
              <input name="notes" className="input text-sm" placeholder="Notes (facultatif)" />
              <button className="btn-accent w-full" disabled={uploading}><Icon name="upload" /> {uploading ? "Contrôle en cours…" : "Importer"}</button>
            </form>
            {uploadReport && (
              <div className={`mt-2 rounded-lg p-2 text-xs ${uploadReport.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900"}`} data-testid="upload-report">
                <p className="font-bold">{uploadReport.ok ? "Fichier accepté" : "Fichier refusé"}</p>
                <ul className="list-inside list-disc">{uploadReport.errors.map((e) => <li key={e}>{e}</li>)}{uploadReport.warnings.map((w) => <li key={w}>⚠ {w}</li>)}</ul>
                {Object.keys(uploadReport.stats).length > 0 && <p className="mt-1">{Object.entries(uploadReport.stats).map(([k, v]) => `${k} : ${String(v)}`).join(" · ")}</p>}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

interface CompatRow { gogglesModelId: number; capModelId: number; status: "validated" | "disabled"; note: string }

function CompatibilityEditor({ model }: { model: StudioModel }) {
  const { data, reload } = useApi<CompatRow[]>("/api/admin/compatibility");
  const { data: models } = useApi<StudioModel[]>("/api/admin/models");
  const toast = useToast();
  const rows = (data ?? []).filter((r) => (model.slot === "goggles" ? r.gogglesModelId === model.id : r.capModelId === model.id));
  const name = (id: number) => models?.find((m) => m.id === id)?.name ?? `#${id}`;
  const toggle = async (r: CompatRow) => {
    const status = r.status === "validated" ? "disabled" : "validated";
    try {
      await api("/api/admin/compatibility", { method: "PUT", json: [{ ...r, status }] });
      reload();
    } catch (e) {
      toast.show((e as Error).message, { tone: "error" });
    }
  };
  if (!rows.length) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold text-navy">Combinaisons</p>
      <ul className="mt-1 space-y-1 text-xs">
        {rows.map((r) => (
          <li key={`${r.gogglesModelId}-${r.capModelId}`} className="flex items-center justify-between">
            <span>{name(model.slot === "goggles" ? r.capModelId : r.gogglesModelId)}</span>
            <button className={`rounded-full px-2 py-0.5 font-bold ${r.status === "validated" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`} onClick={() => toggle(r)}>
              {r.status === "validated" ? "Validée" : "Désactivée"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

