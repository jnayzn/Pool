import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { FittingSettings, TryOnSlot } from "@/lib/types";
import { ANCHORS } from "../anchors";
import { loadGltf } from "./gltfCache";
import { applyMaterialSetting, makeSlotMaterial, tintFor } from "./materials";

export interface EquipSpec {
  slot: TryOnSlot;
  /** Identifiant d'affichage (variante + version). */
  id: string;
  url: string;
  settings: FittingSettings;
  tintHex: string | null;
  /** Pour les lunettes : clé du bonnet porté (choix de la sangle pré-calculée). */
  capKey?: string | null;
}

export type LoadState = { status: "idle" | "loading" | "ready" | "error"; url: string | null; error?: string };

const DEG = Math.PI / 180;

function instantiate(gltf: GLTF): { root: THREE.Group; materials: THREE.MeshPhysicalMaterial[] } {
  const root = gltf.scene.clone(true) as THREE.Group;
  const materials: THREE.MeshPhysicalMaterial[] = [];
  const bySlot = new Map<string, THREE.MeshPhysicalMaterial>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material as THREE.Material;
    const slot = src.name || "default";
    let m = bySlot.get(slot);
    if (!m) {
      m = makeSlotMaterial(slot, src);
      bySlot.set(slot, m);
      materials.push(m);
    }
    mesh.material = m;
    mesh.castShadow = slot !== "logo";
    mesh.receiveShadow = true;
    if (slot === "lens") mesh.renderOrder = 2;
    if (slot === "logo") mesh.renderOrder = 3;
  });
  return { root, materials };
}

/** Nœuds « strap__… » de premier niveau (three.js nomme aussi leurs sous-maillages « strap__…_1 »). */
export function strapNodes(root: THREE.Object3D): THREE.Object3D[] {
  const straps: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.name.startsWith("strap__") && !o.parent?.name.startsWith("strap__")) straps.push(o);
  });
  return straps;
}

/** Affiche uniquement la sangle correspondant au bonnet porté (une sangle ajustée par bonnet). */
function selectStrap(root: THREE.Object3D, capKey: string | null | undefined) {
  const straps = strapNodes(root);
  if (straps.length === 0) return;
  const wanted = `strap__${capKey ? capKey.replace(":", "-") : "none"}`;
  const fallback = capKey ? "strap__cap-dome" : "strap__none"; // bonnet inconnu : sangle la plus large
  const hasWanted = straps.some((s) => s.name === wanted);
  for (const s of straps) s.visible = s.name === (hasWanted ? wanted : fallback);
}

/**
 * Équipement chargé « au dernier demandé » : pendant un chargement, l'équipement précédent reste
 * affiché ; seule la dernière sélection apparaît (scénario R03) ; un échec conserve l'affichage
 * précédent et remonte l'erreur.
 */
export function Equipment({
  spec,
  onState,
}: {
  spec: EquipSpec | null;
  onState?: (s: LoadState) => void;
}) {
  const [shown, setShown] = useState<{ url: string; root: THREE.Group; materials: THREE.MeshPhysicalMaterial[] } | null>(null);
  const reqRef = useRef(0);
  const onStateRef = useRef(onState);
  onStateRef.current = onState;
  const url = spec?.url ?? null;

  useEffect(() => {
    const req = ++reqRef.current;
    if (!url) {
      setShown(null);
      onStateRef.current?.({ status: "idle", url: null });
      return;
    }
    onStateRef.current?.({ status: "loading", url });
    loadGltf(url).then(
      (g) => {
        if (req !== reqRef.current) return; // sélection dépassée : on ignore
        setShown(() => ({ url, ...instantiate(g) }));
        onStateRef.current?.({ status: "ready", url });
      },
      (err: Error) => {
        if (req !== reqRef.current) return;
        onStateRef.current?.({ status: "error", url, error: err.message });
      },
    );
  }, [url]);

  // Libération des matériaux d'une instance remplacée
  useEffect(() => {
    return () => shown?.materials.forEach((m) => m.dispose());
  }, [shown]);

  // La spécification affichée est celle du fichier réellement visible (pas celle en cours de chargement)
  const shownSpecRef = useRef<EquipSpec | null>(null);
  if (spec && shown && spec.url === shown.url) shownSpecRef.current = spec;
  if (!spec) shownSpecRef.current = null;
  const activeSpec = shown ? shownSpecRef.current : null;

  // Réglages, teinte, sangle : appliqués sans recharger le fichier, avant l'image suivante
  useLayoutEffect(() => {
    if (!shown || !spec || spec.url !== shown.url) return;
    for (const m of shown.materials) {
      applyMaterialSetting(m, spec.settings.materials[m.name], tintFor(m.name, spec.settings, spec.tintHex));
    }
    selectStrap(shown.root, spec.capKey);
  }, [shown, spec]);

  const transform = useMemo(() => {
    if (!activeSpec) return null;
    const a = ANCHORS[activeSpec.settings.anchor] ?? ANCHORS.skull;
    const p = activeSpec.settings.position;
    const r = activeSpec.settings.rotationDeg;
    return {
      position: [a[0] + p[0], a[1] + p[1], a[2] + p[2]] as [number, number, number],
      rotation: new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, "XYZ"),
      scale: activeSpec.settings.scale,
    };
  }, [activeSpec]);

  if (!shown || !transform || !activeSpec) return null;
  return (
    <group
      name={`equip-${activeSpec.slot}`}
      position={transform.position}
      rotation={transform.rotation}
      scale={transform.scale}
      userData={{ aquaUrl: shown.url }}
    >
      <primitive object={shown.root} />
    </group>
  );
}
