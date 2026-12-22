import * as THREE from "three";
import { buildRadialMesh } from "../mesher";
import { clamp, smoothstep, type V3 } from "../sdf";
import {
  BROWS,
  EARS,
  EYE_L,
  EYE_R,
  EYE_RADIUS,
  HAIR,
  LIPS,
  SKIN_BASE,
  SKIN_SHADOW,
  STUBBLE,
  aboveHairline,
  sdHeadRaw,
  sdTorso,
} from "./anatomy";
import { sdEllipsoid } from "../sdf";

export interface SwimmerQuality {
  headSegU: number;
  headSegV: number;
  torsoSegU: number;
  torsoSegV: number;
}

export const QUALITY_HIGH: SwimmerQuality = { headSegU: 256, headSegV: 192, torsoSegU: 200, torsoSegV: 140 };
export const QUALITY_LOW: SwimmerQuality = { headSegU: 160, headSegV: 120, torsoSegU: 128, torsoSegV: 96 };

function hash3(p: V3): number {
  const s = Math.sin(p[0] * 1271.3 + p[1] * 3117.7 + p[2] * 1749.1) * 43758.5453;
  return s - Math.floor(s);
}

const mix = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export function skinColor(p: V3, n: V3, withHair = true): V3 {
  const [x, y, z] = p;
  const ax = Math.abs(x);
  let c = SKIN_BASE;
  // Légère variation (grain de peau)
  const grain = (hash3(p) - 0.5) * 0.05;
  c = [c[0] + grain, c[1] + grain * 0.8, c[2] + grain * 0.7];
  // Ombres naturelles : dessous du menton, orbites
  const under = smoothstep(0.2, -0.6, n[1]) * smoothstep(-0.06, -0.12, y) * 0.35;
  c = mix(c, SKIN_SHADOW, under);
  // Rougeur nez / pommettes / oreilles
  const nose = smoothstep(0.03, 0.0, Math.hypot(x, y + 0.03)) * smoothstep(0.09, 0.11, z) * 0.35;
  const cheeks = smoothstep(0.03, 0.0, Math.hypot(ax - 0.045, y + 0.02)) * smoothstep(0.03, 0.06, z) * 0.18;
  const ear = ax > 0.07 && z < 0.01 && z > -0.035 && Math.abs(y) < 0.035 ? 0.2 : 0;
  c = mix(c, [0.74, 0.42, 0.34], nose + cheeks + ear);
  // Barbe naissante : bas du visage, hors lèvres
  if (z > -0.02) {
    const jaw = smoothstep(-0.035, -0.06, y) * smoothstep(-0.155, -0.12, y);
    const cheekLimit = smoothstep(0.075, 0.055, ax) * smoothstep(-0.02, 0.02, z);
    const lipMask = 1 - smoothstep(0.003, 0.0, Math.abs(y + 0.064) - 0.012) * smoothstep(0.03, 0.018, ax) * smoothstep(0.075, 0.085, z);
    const moustache = smoothstep(-0.043, -0.05, y) * smoothstep(-0.056, -0.051, y) * smoothstep(0.03, 0.015, ax);
    const s = clamp(jaw * cheekLimit * lipMask + moustache * 0.8, 0, 1) * (0.5 + hash3([x * 3, y * 3, z * 3]) * 0.25);
    c = mix(c, STUBBLE, s * 0.55);
  }
  // Lèvres
  const lips =
    smoothstep(0.0035, 0.0, Math.abs(y + 0.064) - 0.0105) *
    smoothstep(0.024, 0.017, ax) *
    smoothstep(0.08, 0.09, z);
  c = mix(c, LIPS, lips * 0.85);
  // Sourcils (arc au-dessus des yeux)
  if (z > 0.05) {
    const browY = 0.0305 + 0.0045 * Math.sin(((ax - 0.012) / 0.04) * Math.PI) - (ax > 0.045 ? (ax - 0.045) * 0.5 : 0);
    const b =
      smoothstep(0.0042, 0.0018, Math.abs(y - browY)) *
      smoothstep(0.009, 0.014, ax) *
      smoothstep(0.056, 0.046, ax);
    c = mix(c, BROWS, b * (0.75 + hash3([x * 9, y * 9, z]) * 0.25));
  }
  // Cheveux ras (visibles sans bonnet)
  if (withHair) {
    const h = smoothstep(-0.002, 0.004, aboveHairline(p)) * (ax < 0.07 || y > 0.03 || z < -0.02 ? 1 : 0.6);
    c = mix(c, HAIR, h * (0.85 + hash3([x * 7, y * 7, z * 7]) * 0.15));
  }
  return [clamp(c[0], 0, 1), clamp(c[1], 0, 1), clamp(c[2], 0, 1)];
}

export function buildHeadGeometry(q: SwimmerQuality = QUALITY_HIGH) {
  return buildRadialMesh(sdHeadRaw, [0, -0.012, 0.005], {
    segU: q.headSegU,
    segV: q.headSegV,
    maxT: 0.3,
    color: (p, n) => skinColor(p, n),
  });
}

export function buildTorsoGeometry(q: SwimmerQuality = QUALITY_HIGH) {
  return buildRadialMesh(sdTorso, [0, -0.36, -0.005], {
    segU: q.torsoSegU,
    segV: q.torsoSegV,
    maxT: 0.45,
    // Même fonction de couleur que la tête : aucune différence de teinte au raccord du cou
    color: (p, n) => skinColor(p, n, false),
  });
}

export function buildEarGeometry(side: 1 | -1) {
  const ear = EARS.find((e) => e.side === side)!;
  const f = (p: V3) => sdEllipsoid(p, ear.c, ear.r);
  return buildRadialMesh(f, ear.c, {
    segU: 48,
    segV: 36,
    maxT: 0.05,
    color: (p, n) => {
      // Conque plus sombre côté extérieur-avant
      const c = skinColor(p, n, false);
      const concha = smoothstep(0.4, 0.95, n[0] * side) * 0.25;
      return mix(c, SKIN_SHADOW, concha);
    },
  });
}

/** Globe oculaire avec iris et pupille en couleurs de sommets. */
export function buildEyeGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(EYE_RADIUS, 48, 32);
  const pos = g.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const look = new THREE.Vector3(0, -0.04, 1).normalize();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const d = v.dot(look);
    let c: V3 = [0.93, 0.92, 0.9];
    if (d > 0.86) c = [0.33, 0.22, 0.14];
    if (d > 0.965) c = [0.03, 0.03, 0.03];
    if (d > 0.84 && d <= 0.86) c = [0.2, 0.14, 0.1];
    colors.set(c, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

export const EYE_POSITIONS = [EYE_L, EYE_R];

/** Gouttelettes d'eau : points tirés sur la surface (visage, épaules). */
export function sampleDroplets(
  geometries: THREE.BufferGeometry[],
  count: number,
  seed = 7,
): { p: V3; n: V3; s: number }[] {
  let state = seed;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const out: { p: V3; n: V3; s: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 40) {
    const g = geometries[Math.floor(rnd() * geometries.length)];
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const i = Math.floor(rnd() * pos.count);
    const p: V3 = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const n: V3 = [nor.getX(i), nor.getY(i), nor.getZ(i)];
    // Pas de gouttes sous le menton ni sur la coupe du buste
    if (n[1] < -0.55 || p[1] < -0.5) continue;
    // Évite l'intérieur des yeux et la bouche
    if (p[2] > 0.06 && Math.abs(p[1] - 0.012) < 0.013 && Math.abs(Math.abs(p[0]) - 0.032) < 0.016) continue;
    out.push({ p, n, s: 0.0007 + rnd() * rnd() * 0.0022 });
  }
  return out;
}
