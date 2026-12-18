/**
 * Lunettes TEMPORAIRES procédurales : 2 coques (monture), 2 verres, 2 joints, pont de nez,
 * 2 boucles et une sangle qui contourne l'arrière du crâne.
 *
 * La sangle est recalculée pour chaque bonnet : elle épouse la coque du bonnet (ou le crâne)
 * avec un jeu minimal, ce qui garantit qu'elle ne traverse ni la tête ni le bonnet.
 * Géométrie construite dans le repère de la tête ; l'ancre « eyes » est ANCHORS.eyes.
 */
import * as THREE from "three";
import { EYE_L, sdEars, sdHead, sdHeadRaw } from "../swimmer/anatomy";
import { buildRibbon } from "../mesher";
import { smoothstep, type Sdf, type V3 } from "../sdf";
import { capObstacle, type CapKey } from "./caps";

export type GogglesKey = "goggles:aero" | "goggles:classic" | "goggles:racer";

export interface GogglesDef {
  key: GogglesKey;
  label: string;
  /** Demi-largeur / demi-hauteur du verre (m). */
  hw: number;
  hh: number;
  /** Exposant de super-ellipse (2 = ellipse, >2 = plus carré). */
  squareness: number;
  /** Rétrécissement côté nez (0 = symétrique, >0 = forme goutte). */
  noseTaper: number;
  /** Profondeur de la coque entre le joint et le verre. */
  depth: number;
  /** Rayon du jonc de monture autour du verre. */
  frameRadius: number;
  /** Rayon du joint (contact visage). */
  gasketRadius: number;
  /** Lacet (rotation vers l'extérieur) des coques, en radians. */
  yaw: number;
  strapWidth: number;
  strapThickness: number;
  /** Sangle fendue à l'arrière (deux bandes). */
  splitStrap: boolean;
  /** Hauteur de la sangle à l'arrière du crâne (repère tête). */
  strapBackY: number;
}

export const GOGGLES: Record<GogglesKey, GogglesDef> = {
  "goggles:aero": {
    key: "goggles:aero",
    label: "Aero Pro",
    hw: 0.0265,
    hh: 0.0165,
    squareness: 2.6,
    noseTaper: 0.18,
    depth: 0.0135,
    frameRadius: 0.0026,
    gasketRadius: 0.0034,
    yaw: 0.2,
    strapWidth: 0.012,
    strapThickness: 0.0016,
    splitStrap: false,
    strapBackY: 0.03,
  },
  "goggles:classic": {
    key: "goggles:classic",
    label: "Vision Classic",
    hw: 0.0285,
    hh: 0.0195,
    squareness: 2.15,
    noseTaper: 0.05,
    depth: 0.016,
    frameRadius: 0.0034,
    gasketRadius: 0.0045,
    yaw: 0.14,
    strapWidth: 0.016,
    strapThickness: 0.0018,
    splitStrap: false,
    strapBackY: 0.026,
  },
  "goggles:racer": {
    key: "goggles:racer",
    label: "Racer Miroir",
    hw: 0.023,
    hh: 0.0138,
    squareness: 2.3,
    noseTaper: 0.32,
    depth: 0.0095,
    frameRadius: 0.0019,
    gasketRadius: 0.0022,
    yaw: 0.27,
    strapWidth: 0.0065,
    strapThickness: 0.0014,
    splitStrap: true,
    strapBackY: 0.032,
  },
};

/** Jeu minimal entre la sangle et la surface (m). */
export const STRAP_CLEARANCE = 0.0006;
/** Nombre de segments d'une bande de sangle. */
export const STRAP_SAMPLES = 120;

/** Contour 2D d'un verre (x vers l'extérieur de la tempe, y vers le haut). */
function lensOutline(def: GogglesDef, n: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const e = 2 / def.squareness;
    let x = Math.sign(c) * Math.pow(Math.abs(c), e) * def.hw;
    let y = Math.sign(s) * Math.pow(Math.abs(s), e) * def.hh;
    // Côté nez (x < 0) : rétrécissement en goutte + coin bas relevé
    if (x < 0) {
      const k = -x / def.hw;
      y *= 1 - def.noseTaper * k * k;
      if (y < 0) y *= 1 - 0.25 * def.noseTaper * k;
    }
    // Côté tempe : légère montée du bord supérieur
    if (x > 0 && y > 0) y *= 1 + 0.06 * (x / def.hw);
    x += 0;
    pts.push([x, y]);
  }
  return pts;
}

export interface GogglesParts {
  frame: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
  gasket: THREE.BufferGeometry;
  bridge: THREE.BufferGeometry;
  buckles: THREE.BufferGeometry;
  strap: THREE.BufferGeometry;
  /** Centre de la sangle (pour les tests de collision). */
  strapPath: V3[];
  strapOutward: V3[];
}

/** Place un point 2D du verre (côté side) dans le repère tête, sur un plan incliné par le lacet. */
function cupFrame(def: GogglesDef, side: 1 | -1) {
  const eye = side === 1 ? EYE_L : [-EYE_L[0], EYE_L[1], EYE_L[2]] as V3;
  // Repère local du verre : ex (vers la tempe), ey (haut), ez (avant)
  const yaw = def.yaw * side;
  const ex: V3 = [Math.cos(yaw) * side, 0, -Math.sin(yaw) * side * side];
  const ez: V3 = [Math.sin(yaw), 0, Math.cos(yaw)];
  const ey: V3 = [0, 1, 0];
  return { eye, ex, ey, ez };
}

/** Profondeur de la peau (z) devant un point (x, y), par rayon depuis l'avant. */
function faceZ(x: number, y: number): number {
  const origin: V3 = [x, y, 0.2];
  // On cherche l'entrée dans la tête : premier point où sdf < 0
  for (let t = 0; t < 0.3; t += 0.0015) {
    const p: V3 = [origin[0], origin[1], origin[2] - t];
    if (sdHeadRaw(p) < 0) {
      let lo = t - 0.0015;
      let hi = t;
      for (let i = 0; i < 18; i++) {
        const m = (lo + hi) / 2;
        if (sdHeadRaw([x, y, 0.2 - m]) < 0) hi = m;
        else lo = m;
      }
      return 0.2 - (lo + hi) / 2;
    }
  }
  return 0.05;
}

function buildCup(def: GogglesDef, side: 1 | -1, n = 64) {
  const { eye, ex, ey, ez } = cupFrame(def, side);
  const outline = lensOutline(def, n);
  const front: V3[] = [];
  const back: V3[] = [];
  // Plan du verre : à `depth` devant la peau moyenne autour de l'œil
  const skinAtEye = faceZ(eye[0], eye[1]);
  for (const [lx, ly] of outline) {
    const wx = eye[0] + ex[0] * lx;
    const wy = eye[1] + ly;
    const zSkin = faceZ(wx, wy);
    // Joint : contre la peau (léger appui de 0,6 mm)
    const b: V3 = [wx, wy, zSkin + def.gasketRadius - 0.0006];
    // Verre : plan incliné par le lacet
    const zFront = skinAtEye + def.depth + 0.006 + ez[0] * 0 - Math.tan(def.yaw) * (Math.abs(wx) - Math.abs(eye[0]));
    const f: V3 = [wx, wy, Math.max(zFront, b[2] + def.depth * 0.55)];
    front.push(f);
    back.push(b);
  }
  void ey;
  return { front, back, eye };
}

function loopTube(points: V3[], radius: number, tubular = 128): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    true,
    "centripetal",
  );
  return new THREE.TubeGeometry(curve, tubular, radius, 10, true);
}

/** Coque : surface réglée entre le contour du joint et celui du verre. */
function cupShell(front: V3[], back: V3[]): THREE.BufferGeometry {
  const n = front.length;
  const rings = 6;
  const pos: number[] = [];
  const centroid = front.reduce((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n, 0] as V3, [0, 0, 0] as V3);
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    // Bombé extérieur de la coque
    const bulge = Math.sin(t * Math.PI) * 0.0012;
    for (let i = 0; i < n; i++) {
      const f = front[i];
      const b = back[i];
      const p: V3 = [b[0] + (f[0] - b[0]) * t, b[1] + (f[1] - b[1]) * t, b[2] + (f[2] - b[2]) * t];
      const dx = p[0] - centroid[0];
      const dy = p[1] - centroid[1];
      const dl = Math.hypot(dx, dy) || 1;
      pos.push(p[0] + (dx / dl) * bulge, p[1] + (dy / dl) * bulge, p[2]);
    }
  }
  const idx: number[] = [];
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i;
      const b = r * n + ((i + 1) % n);
      const c = a + n;
      const d = b + n;
      idx.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Verre légèrement bombé (éventail depuis le centre). */
function lensDisc(front: V3[], domeHeight: number): THREE.BufferGeometry {
  const n = front.length;
  const c = front.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n, a[2] + p[2] / n] as V3, [0, 0, 0] as V3);
  const rings = 5;
  const pos: number[] = [];
  const uv: number[] = [];
  pos.push(c[0], c[1], c[2] + domeHeight);
  uv.push(0.5, 0.5);
  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    const h = domeHeight * (1 - t * t);
    for (let i = 0; i < n; i++) {
      const p = front[i];
      pos.push(c[0] + (p[0] - c[0]) * t, c[1] + (p[1] - c[1]) * t, c[2] + (p[2] - c[2]) * t + h);
      uv.push(0.5 + Math.cos((i / n) * Math.PI * 2) * 0.5 * t, 0.5 + Math.sin((i / n) * Math.PI * 2) * 0.5 * t);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(0, 1 + i, 1 + ((i + 1) % n));
  for (let r = 1; r < rings; r++) {
    for (let i = 0; i < n; i++) {
      const a = 1 + (r - 1) * n + i;
      const b = 1 + (r - 1) * n + ((i + 1) % n);
      const cc = a + n;
      const d = b + n;
      idx.push(a, cc, d, a, d, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Obstacles pour la sangle : tête, oreilles et (si présent) bonnet. */
export function strapObstacles(cap: CapKey | null): Sdf {
  const capSdf = cap ? capObstacle(cap) : null;
  return (p) => {
    let d = Math.min(sdHead(p), sdEars(p));
    if (capSdf) d = Math.min(d, capSdf(p));
    return d;
  };
}

/**
 * Trajet de la sangle : de la boucle gauche à la boucle droite en passant par l'arrière.
 * Pour chaque azimut, on pousse le point vers l'extérieur jusqu'à dégager tous les obstacles
 * (crâne, oreilles, bonnet) avec un jeu = demi-épaisseur + STRAP_CLEARANCE.
 */
export function computeStrapPath(
  def: GogglesDef,
  cap: CapKey | null,
  startL: V3,
  startR: V3,
  samples = 120,
  yOffset = 0,
): { path: V3[]; outward: V3[] } {
  const obstacle = strapObstacles(cap);
  const need = def.strapThickness / 2 + def.strapWidth * 0 + STRAP_CLEARANCE;
  const halfW = def.strapWidth / 2;
  const thetaL = Math.atan2(startL[0], startL[2]);
  const thetaR = Math.atan2(startR[0], startR[2]) + Math.PI * 2; // passe par l'arrière (θ = π)
  const path: V3[] = [];
  const outward: V3[] = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const theta = thetaL + (thetaR - thetaL) * u;
    // Hauteur : niveau des yeux aux boucles, montée progressive vers l'arrière du crâne
    const back = smoothstep(0.0, 0.35, Math.min(u, 1 - u));
    const yBase = startL[1] + (startR[1] - startL[1]) * u;
    const y = yBase + (def.strapBackY + yOffset - yBase) * back;
    const dir: V3 = [Math.sin(theta), 0, Math.cos(theta)];
    const axis: V3 = [0, y, -0.01];
    // Rayon minimal pour dégager les obstacles sur toute la largeur de la bande
    const clear = (r: number) => {
      const p: V3 = [axis[0] + dir[0] * r, y, axis[2] + dir[2] * r];
      for (const dy of [-halfW, 0, halfW]) {
        if (obstacle([p[0], p[1] + dy, p[2]]) < need) return false;
      }
      return true;
    };
    let r = 0.04;
    while (!clear(r) && r < 0.2) r += 0.0005;
    // Raffinement par dichotomie entre r-0.5 mm et r
    let lo = r - 0.0005;
    let hi = r;
    for (let k = 0; k < 12; k++) {
      const m = (lo + hi) / 2;
      if (clear(m)) hi = m;
      else lo = m;
    }
    r = hi;
    // Aux extrémités, rejoindre exactement les boucles
    const endBlend = 1 - smoothstep(0, 0.06, Math.min(u, 1 - u));
    const target = u < 0.5 ? startL : startR;
    let p: V3 = [axis[0] + dir[0] * r, y, axis[2] + dir[2] * r];
    if (endBlend > 0) {
      const q: V3 = [p[0] + (target[0] - p[0]) * endBlend, p[1] + (target[1] - p[1]) * endBlend, p[2] + (target[2] - p[2]) * endBlend];
      // Ne jamais rentrer dans un obstacle lors du raccord
      if (obstacle(q) >= need) p = q;
    }
    path.push(p);
    outward.push(dir);
  }
  return { path, outward };
}

/**
 * Points de contrôle d'un ruban de sangle : ses sommets + 3 points intermédiaires entre deux
 * sections consécutives d'une même bande. Retourne [point, indice de section].
 */
export function ribbonControlPoints(ribbon: THREE.BufferGeometry, sectionsPerBand = STRAP_SAMPLES + 1): [V3, number][] {
  const pos = ribbon.getAttribute("position");
  const out: [V3, number][] = [];
  for (let i = 0; i < pos.count; i++) {
    const k = Math.floor(i / 4);
    out.push([[pos.getX(i), pos.getY(i), pos.getZ(i)], k]);
    const j = i + 4;
    if (j < pos.count && (k + 1) % sectionsPerBand !== 0) {
      for (const t of [0.25, 0.5, 0.75]) {
        out.push([
          [
            pos.getX(i) + (pos.getX(j) - pos.getX(i)) * t,
            pos.getY(i) + (pos.getY(j) - pos.getY(i)) * t,
            pos.getZ(i) + (pos.getZ(j) - pos.getZ(i)) * t,
          ],
          t < 0.5 ? k : k + 1,
        ]);
      }
    }
  }
  return out;
}

/** Construit toutes les pièces des lunettes pour un bonnet donné (ou sans bonnet). */
export function buildGoggles(key: GogglesKey, cap: CapKey | null): GogglesParts {
  const def = GOGGLES[key];
  const cups = ([1, -1] as const).map((side) => ({ side, ...buildCup(def, side) }));

  const frameParts: THREE.BufferGeometry[] = [];
  const lensParts: THREE.BufferGeometry[] = [];
  const gasketParts: THREE.BufferGeometry[] = [];
  const buckleParts: THREE.BufferGeometry[] = [];
  const anchors: Record<number, V3> = {};
  const noseEnds: Record<number, V3> = {};

  for (const cup of cups) {
    frameParts.push(cupShell(cup.front, cup.back));
    frameParts.push(loopTube(cup.front, def.frameRadius));
    gasketParts.push(loopTube(cup.back, def.gasketRadius));
    lensParts.push(lensDisc(cup.front, 0.0018));
    // Point le plus à l'extérieur (tempe) et le plus vers le nez
    let outer = cup.front[0];
    let inner = cup.front[0];
    for (const p of cup.front) {
      if (p[0] * cup.side > outer[0] * cup.side) outer = p;
      if (p[0] * cup.side < inner[0] * cup.side) inner = p;
    }
    noseEnds[cup.side] = inner;
    // Boucle : petit bloc sur la tempe, orienté vers l'arrière
    const buckleCenter: V3 = [outer[0] + cup.side * 0.004, outer[1], outer[2] - 0.006];
    const bg = new THREE.BoxGeometry(0.006, def.strapWidth * 0.9 + 0.003, 0.011, 1, 1, 1);
    bg.translate(buckleCenter[0], buckleCenter[1], buckleCenter[2]);
    buckleParts.push(bg);
    // Point de départ de la sangle : derrière la boucle, dégagé de la tête
    const start: V3 = [buckleCenter[0] + cup.side * 0.002, buckleCenter[1], buckleCenter[2] - 0.007];
    anchors[cup.side] = start;
  }

  // Pont de nez : arc entre les deux coques au-dessus de l'arête du nez
  const a = noseEnds[1];
  const b = noseEnds[-1];
  const mid: V3 = [0, (a[1] + b[1]) / 2 + 0.002, Math.max(a[2], b[2]) + 0.004];
  const bridgeCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(...a),
    new THREE.Vector3(...mid),
    new THREE.Vector3(...b),
  );
  const bridge = new THREE.TubeGeometry(bridgeCurve, 24, def.frameRadius * 0.85, 8, false);

  // Sangle(s)
  const strapGeoms: THREE.BufferGeometry[] = [];
  const allPath: V3[] = [];
  const allOut: V3[] = [];
  const offsets = def.splitStrap ? [-0.008, 0.008] : [0];
  const obstacle = strapObstacles(cap);
  for (const off of offsets) {
    const { path, outward } = computeStrapPath(def, cap, anchors[1], anchors[-1], STRAP_SAMPLES, off);
    // Boucle de correction : toute section dont un sommet du ruban pénètre un obstacle
    // est repoussée vers l'extérieur (0,25 mm par itération), puis le ruban est reconstruit.
    let ribbon = buildRibbon(path, outward, def.strapWidth, def.strapThickness);
    for (let iter = 0; iter < 40; iter++) {
      const bad = new Set<number>();
      for (const [p, k] of ribbonControlPoints(ribbon)) {
        if (obstacle(p) < STRAP_CLEARANCE * 0.5) bad.add(k);
      }
      if (bad.size === 0) break;
      for (const k of bad) {
        for (const j of [k - 1, k, k + 1]) {
          if (j < 0 || j >= path.length) continue;
          const w = j === k ? 0.00025 : 0.00012;
          path[j] = [path[j][0] + outward[j][0] * w, path[j][1] + outward[j][1] * w, path[j][2] + outward[j][2] * w];
        }
      }
      ribbon.dispose();
      ribbon = buildRibbon(path, outward, def.strapWidth, def.strapThickness);
    }
    strapGeoms.push(ribbon);
    allPath.push(...path);
    allOut.push(...outward);
  }

  return {
    frame: mergeGeometries(frameParts),
    lens: mergeGeometries(lensParts),
    gasket: mergeGeometries(gasketParts),
    bridge,
    buckles: mergeGeometries(buckleParts),
    strap: mergeGeometries(strapGeoms),
    strapPath: allPath,
    strapOutward: allOut,
  };
}

/** Fusion simple (positions, normales, index ; uv si présents partout). */
export function mergeGeometries(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  let offset = 0;
  for (const g0 of geoms) {
    const g = g0.index ? g0 : g0;
    const p = g.getAttribute("position");
    let n = g.getAttribute("normal");
    if (!n) {
      g.computeVertexNormals();
      n = g.getAttribute("normal");
    }
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    if (g.index) {
      const ix = g.index;
      for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + offset);
    } else {
      for (let i = 0; i < p.count; i++) idx.push(i + offset);
    }
    offset += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

