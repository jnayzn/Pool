import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useToast } from "@/components/ui/Toast";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";

export interface StudioVersion {
  id: number;
  version: number;
  kind: "procedural" | "glb";
  fileUrl: string | null;
  settings: import("@/lib/types").FittingSettings;
  modelId: number;
  status: "draft" | "published" | "archived";
  proceduralKey: string | null;
  sha256: string | null;
  size: number | null;
  license: string;
  notes: string;
  simulated: boolean;
  stats: Record<string, unknown> | null;
  createdBy: string | null;
  createdAt: string;
  publishedAt: string | null;
}
export interface StudioModel {
  id: number;
  name: string;
  slot: "goggles" | "cap";
  kind: "procedural" | "glb";
  proceduralKey: string | null;
  publishedVersion: StudioVersion | null;
  versionCount: number;
  variantCount: number;
  createdAt: string;
  versions?: StudioVersion[];
}

export const SLOT_LABEL = { goggles: "Lunettes", cap: "Bonnet" } as const;

export default function StudioListPage() {
  const { data, error } = useApi<StudioModel[]>("/api/admin/models");
  const [name, setName] = useState("");
  const [slot, setSlot] = useState<"goggles" | "cap">("goggles");
  const navigate = useNavigate();
  const toast = useToast();
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const m = await api<StudioModel>("/api/admin/models", { method: "POST", json: { name, slot } });
      navigate(`/admin/studio/${m.id}`);
    } catch (err) {
      toast.show((err as Error).message, { tone: "error" });
    }
  };
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-navy">AQUA 3D Studio</h1>
        <p className="text-sm text-muted">Importez un GLB, positionnez-le sur le nageur de référence, enregistrez, publiez ou restaurez une version — sans modifier le code.</p>
      </div>
      {error && <p className="rounded-xl bg-red-50 p-3 text-red-800">{error.message}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-ice text-left text-navy">
            <tr><th className="p-3">Modèle</th><th className="p-3">Type</th><th className="p-3">Source</th><th className="p-3">Version publiée</th><th className="p-3">Versions</th><th className="p-3">Variantes liées</th><th /></tr>
          </thead>
          <tbody>
            {data?.map((m) => (
              <tr key={m.id} className="border-t border-navy/5">
                <td className="p-3 font-semibold text-navy">{m.name}</td>
                <td className="p-3">{SLOT_LABEL[m.slot]}</td>
                <td className="p-3">{m.publishedVersion?.kind === "glb" ? "GLB" : "Temporaire (procédural)"}</td>
                <td className="p-3">{m.publishedVersion ? `v${m.publishedVersion.version}` : <span className="text-amber-700">aucune</span>}</td>
                <td className="p-3">{m.versionCount}</td>
                <td className="p-3">{m.variantCount}</td>
                <td className="p-3 text-right"><Link className="btn-ghost !py-1.5 text-sm" to={`/admin/studio/${m.id}`} data-testid={`studio-open-${m.id}`}>Ouvrir</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form onSubmit={create} className="card flex flex-wrap items-end gap-3 p-5">
        <div className="flex-1"><label className="label" htmlFor="m-name">Nouveau modèle 3D</label><input id="m-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. Lunettes Vortex" required /></div>
        <div><label className="label" htmlFor="m-slot">Emplacement</label><select id="m-slot" className="input" value={slot} onChange={(e) => setSlot(e.target.value as "goggles" | "cap")}><option value="goggles">Lunettes (ancre yeux)</option><option value="cap">Bonnet (ancre crâne)</option></select></div>
        <button className="btn-primary">Créer</button>
      </form>
    </div>
  );
}
