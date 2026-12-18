/**
 * Contrôles de compatibilité géométrique (cahier des charges : « aucune sangle ne traverse la tête »).
 * Utilisés par les tests automatiques ET par AQUA 3D Studio (analyse de pénétration).
 */
import * as THREE from "three";
import { sdHead } from "./swimmer/anatomy";
import { CAPS, capCovers, capOuterField, type CapKey } from "./equipment/caps";
import { buildGoggles, ribbonControlPoints, type GogglesKey } from "./equipment/goggles";
import type { V3 } from "./sdf";

export interface StrapReport {
  goggles: GogglesKey;
  cap: CapKey | null;
  samples: number;
  /** Plus petite marge (m) entre la face intérieure de la sangle et la tête. */
  minHeadMargin: number;
  /** Plus petite marge (m) entre la sangle et la coque extérieure du bonnet (zone couverte). */
  minCapMargin: number | null;
  /** Points de la sangle à l'intérieur de la tête ou du bonnet. */
  penetrations: number;
  /** Hauteur moyenne de la sangle à l'arrière du crâne (repère tête). */
  backHeight: number;
  ok: boolean;
}

/** Échantillonne la surface de la sangle (sommets du ruban) et vérifie qu'aucun point n'est dans la tête ou le bonnet. */
export function checkStrap(goggles: GogglesKey, cap: CapKey | null): StrapReport {
  const parts = buildGoggles(goggles, cap);
  let minHead = Infinity;
  let minCap: number | null = cap ? Infinity : null;
  let pen = 0;
  const capDef = cap ? CAPS[cap] : null;
  const capOuter = cap ? capOuterField(cap) : null;
  const pts: V3[] = ribbonControlPoints(parts.strap).map(([p]) => p);
  for (const p of pts) {
    const dh = sdHead(p);
    minHead = Math.min(minHead, dh);
    let inside = dh < 0;
    if (capDef && minCap !== null) {
      const shellOuter = capOuter!(p);
      if (capCovers(p, capDef)) {
        minCap = Math.min(minCap, shellOuter);
        if (shellOuter < 0) inside = true;
      }
    }
    if (inside) pen++;
  }
  const back = parts.strapPath.filter((p) => p[2] < -0.06);
  const backHeight = back.reduce((a, p) => a + p[1], 0) / Math.max(1, back.length);
  return {
    goggles,
    cap,
    samples: pts.length,
    minHeadMargin: minHead,
    minCapMargin: minCap,
    penetrations: pen,
    backHeight,
    ok: pen === 0,
  };
}

export interface PenetrationReport {
  vertices: number;
  /** Sommets à l'intérieur du nageur au-delà de la tolérance. */
  inside: number;
  maxDepth: number;
  ok: boolean;
}

/**
 * Analyse générique (procédural ou GLB) : sommets de l'objet (déjà transformés dans le repère tête)
 * à l'intérieur de la tête au-delà d'une tolérance (le joint peut appuyer légèrement).
 */
export function analyzePenetration(object: THREE.Object3D, toleranceM = 0.002, maxSamples = 20000): PenetrationReport {
  object.updateWorldMatrix(true, true);
  const v = new THREE.Vector3();
  let total = 0;
  let inside = 0;
  let maxDepth = 0;
  const meshes: THREE.Mesh[] = [];
  // Seuls les maillages visibles comptent (ex. la sangle correspondant au bonnet porté)
  object.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh && !o.name.startsWith("logo")) meshes.push(o as THREE.Mesh);
  });
  const all = meshes.reduce((a, m) => a + m.geometry.getAttribute("position").count, 0);
  const stride = Math.max(1, Math.floor(all / maxSamples));
  for (const m of meshes) {
    const pos = m.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      total++;
      const d = sdHead([v.x, v.y, v.z]);
      if (d < -toleranceM) {
        inside++;
        maxDepth = Math.max(maxDepth, -d);
      }
    }
  }
  return { vertices: total, inside, maxDepth, ok: inside === 0 };
}
