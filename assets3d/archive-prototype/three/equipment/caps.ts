/**
 * Bonnets TEMPORAIRES procéduraux : coque décalée de la surface du crâne + bourrelet de bord.
 * Construits dans le repère de la tête (ancre « skull » = origine).
 */
import * as THREE from "three";
import { sdHeadRaw } from "../swimmer/anatomy";
import { clamp, gradient, rayExit, sdCapsule, type Sdf, type V3 } from "../sdf";

export type CapKey = "cap:hydro" | "cap:dome" | "cap:lycra";

export interface CapDef {
  key: CapKey;
  label: string;
  /** Épaisseur de coque (m) en fonction de la direction (dôme = plus épais au sommet). */
  thickness: (dir: V3) => number;
  /** Rayon du bourrelet de bord. */
  rimRadius: number;
  /** Décalage du bord (m) : positif = bonnet plus enveloppant. */
  edgeDrop: number;
  /** Couture centrale (bonnet tissu). */
  seam: boolean;
  /** Plis légers (tissu). */
  wrinkle: number;
}

export const CAPS: Record<CapKey, CapDef> = {
  "cap:hydro": {
    key: "cap:hydro",
    label: "Hydro silicone",
    thickness: () => 0.0032,
    rimRadius: 0.0026,
    edgeDrop: 0,
    seam: false,
    wrinkle: 0,
  },
  "cap:dome": {
    key: "cap:dome",
    label: "Dôme Pro",
    thickness: (d) => 0.0042 + 0.0075 * Math.pow(clamp(d[1], 0, 1), 2.2) + 0.002 * clamp(-d[2], 0, 1),
    rimRadius: 0.0034,
    edgeDrop: 0.004,
    seam: false,
    wrinkle: 0,
  },
  "cap:lycra": {
    key: "cap:lycra",
    label: "Confort Lycra",
    thickness: () => 0.0018,
    rimRadius: 0.0022,
    edgeDrop: -0.004,
    seam: true,
    wrinkle: 0.0005,
  },
};

/** Le bonnet couvre le point p (surface du crâne) si p est au-dessus de son bord. */
export function capCovers(p: V3, def: CapDef): boolean {
  return capEdgeValue(p, def) > 0;
}

export function capEdgeValue(p: V3, def: CapDef): number {
  const [x, y, z] = p;
  // Bord incliné : haut du front devant (~5 cm au-dessus des yeux), nuque derrière.
  const edge = 0.52 * z - 0.016 * Math.pow(Math.abs(x) / 0.08, 2) - 0.003 - def.edgeDrop;
  return y - edge;
}

export function capOuterField(key: CapKey): Sdf {
  return capSurfaceOffset(CAPS[key]);
}

function capSurfaceOffset(def: CapDef): Sdf {
  // Champ de la coque extérieure (crâne gonflé de l'épaisseur locale)
  return (p) => {
    const d = Math.hypot(p[0], p[1], p[2]) || 1;
    const dir: V3 = [p[0] / d, p[1] / d, p[2] / d];
    let w = 0;
    if (def.wrinkle > 0) {
      // Plis doux du tissu (basse fréquence)
      w = def.wrinkle * Math.sin(dir[0] * 17 + dir[1] * 9) * Math.sin(dir[2] * 13 - dir[1] * 7);
    }
    let seam = 0;
    if (def.seam) {
      seam = -0.0006 * Math.max(0, 1 - Math.abs(p[0]) / 0.0025) * (p[1] > -0.02 ? 1 : 0);
    }
    return sdHeadRaw(p) - def.thickness(dir) - w + seam;
  };
}

/** SDF extérieure du bonnet, restreinte à la zone couverte (obstacle pour la sangle). */
export function capObstacle(key: CapKey): Sdf {
  const def = CAPS[key];
  const outer = capSurfaceOffset(def);
  const rim = buildRimPath(def, 96);
  return (p) => {
    // Zone couverte évaluée sur la projection radiale à la surface du crâne
    const covered = capEdgeValue(p, def) > -0.0005;
    let d = covered ? outer(p) : Number.POSITIVE_INFINITY;
    for (let i = 0; i < rim.length; i++) {
      const a = rim[i];
      const b = rim[(i + 1) % rim.length];
      d = Math.min(d, sdCapsule(p, a, b, def.rimRadius));
    }
    return d;
  };
}

const CENTER: V3 = [0, 0.0, 0.0];

/** Élévation du bord pour un azimut donné (dichotomie sur la condition de couverture). */
function edgeElevation(def: CapDef, theta: number): number {
  let lo = -1.3;
  let hi = 1.45;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const dir: V3 = [Math.cos(mid) * Math.sin(theta), Math.sin(mid), Math.cos(mid) * Math.cos(theta)];
    const t = rayExit(sdHeadRaw, CENTER, dir, 0.3) ?? 0.1;
    const p: V3 = [dir[0] * t, dir[1] * t, dir[2] * t];
    if (capCovers(p, def)) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

function buildRimPath(def: CapDef, n: number): V3[] {
  const outer = capSurfaceOffset(def);
  const pts: V3[] = [];
  for (let i = 0; i < n; i++) {
    const theta = (i / n) * Math.PI * 2;
    const phi = edgeElevation(def, theta);
    const dir: V3 = [Math.cos(phi) * Math.sin(theta), Math.sin(phi), Math.cos(phi) * Math.cos(theta)];
    const t = rayExit(outer, CENTER, dir, 0.3) ?? 0.1;
    // Le bourrelet est centré un peu sous la surface extérieure
    const s = t - def.rimRadius * 0.6;
    pts.push([dir[0] * s, dir[1] * s, dir[2] * s]);
  }
  return pts;
}

export interface CapGeometry {
  shell: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  /** Surface intérieure (visible au bord, côté peau). */
  inner: THREE.BufferGeometry;
}

/**
 * Coque paramétrée (azimut, t) : t = 0 au bord, t = 1 au sommet.
 * On remappe l'élévation entre le bord et le pôle pour un bord net (pas d'escalier).
 */
export function buildCapGeometry(key: CapKey, segU = 128, segV = 56): CapGeometry {
  const def = CAPS[key];
  const outer = capSurfaceOffset(def);
  const edges: number[] = [];
  for (let i = 0; i <= segU; i++) edges.push(edgeElevation(def, (i / segU) * Math.PI * 2));

  const build = (field: Sdf, inset: number) => {
    const cols = segU + 1;
    const rows = segV + 1;
    const pos = new Float32Array(cols * rows * 3);
    const nor = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    for (let j = 0; j < rows; j++) {
      const t = j / segV;
      for (let i = 0; i < cols; i++) {
        const theta = (i / segU) * Math.PI * 2;
        const phi0 = edges[i];
        // Remappage doux vers le pôle (légèrement en arrière pour un sommet naturel)
        const phi = phi0 + (Math.PI / 2 - 0.0001 - phi0) * (1 - Math.pow(1 - t, 1.35));
        const dir: V3 = [Math.cos(phi) * Math.sin(theta), Math.sin(phi), Math.cos(phi) * Math.cos(theta)];
        const r = (rayExit(field, CENTER, dir, 0.3) ?? 0.1) - inset;
        const p: V3 = [dir[0] * r, dir[1] * r, dir[2] * r];
        const n = gradient(field, p);
        const k = j * cols + i;
        pos.set(p, k * 3);
        nor.set(inset > 0 ? [-n[0], -n[1], -n[2]] : n, k * 3);
        uv[k * 2] = i / segU;
        uv[k * 2 + 1] = t;
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = j * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (inset > 0) idx.push(a, d, b, a, c, d);
        else idx.push(a, b, d, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  };

  const shell = build(outer, 0);
  // Intérieur : quelques rangées seulement près du bord suffisent visuellement, mais on garde la coque complète
  const inner = build((p) => sdHeadRaw(p) - 0.0004, 0.0002);
  const rimPts = buildRimPath(def, 160).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(rimPts, true, "centripetal");
  const rim = new THREE.TubeGeometry(curve, 240, def.rimRadius, 10, true);
  return { shell, rim, inner };
}

/** Logo « AQUA » : position et orientation sur le côté gauche du bonnet. */
export function capLogoPlacement(key: CapKey): { position: V3; normal: V3 } {
  const def = CAPS[key];
  const outer = capSurfaceOffset(def);
  const dir: V3 = (() => {
    const theta = 0.95; // côté gauche-avant
    const phi = 0.62;
    return [Math.cos(phi) * Math.sin(theta), Math.sin(phi), Math.cos(phi) * Math.cos(theta)];
  })();
  const t = rayExit(outer, CENTER, dir, 0.3) ?? 0.1;
  const p: V3 = [dir[0] * t, dir[1] * t, dir[2] * t];
  return { position: p, normal: gradient(outer, p) };
}

