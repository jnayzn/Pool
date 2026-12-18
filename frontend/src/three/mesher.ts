import * as THREE from "three";
import { gradient, rayExit, type Sdf, type V3 } from "./sdf";

export interface RadialMeshOptions {
  /** Segments en azimut (autour de Y). */
  segU: number;
  /** Segments en élévation (du bas vers le haut). */
  segV: number;
  /** Élévation minimale / maximale (radians), par défaut pôle à pôle. */
  phiMin?: number;
  phiMax?: number;
  maxT?: number;
  /** Couleur par sommet (position, normale) → RGB 0..1. */
  color?: (p: V3, n: V3) => V3;
}

/**
 * Maille une surface SDF « étoilée » depuis un centre intérieur, par lancer de rayons.
 * Normales issues du gradient du champ : pas de couture visible.
 */
export function buildRadialMesh(f: Sdf, center: V3, opts: RadialMeshOptions): THREE.BufferGeometry {
  const { segU, segV } = opts;
  const phiMin = opts.phiMin ?? -Math.PI / 2;
  const phiMax = opts.phiMax ?? Math.PI / 2;
  const maxT = opts.maxT ?? 0.4;
  const cols = segU + 1;
  const rows = segV + 1;
  const positions = new Float32Array(cols * rows * 3);
  const normals = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const colors = opts.color ? new Float32Array(cols * rows * 3) : null;

  // Les colonnes u=0 et u=segU coïncident : on calcule une fois puis on recopie.
  for (let j = 0; j < rows; j++) {
    const v = j / segV;
    const phi = phiMin + (phiMax - phiMin) * v;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    for (let i = 0; i < cols; i++) {
      const idx = j * cols + i;
      const u = i / segU;
      if (i === segU) {
        const src = j * cols;
        positions.set(positions.subarray(src * 3, src * 3 + 3), idx * 3);
        normals.set(normals.subarray(src * 3, src * 3 + 3), idx * 3);
        if (colors) colors.set(colors.subarray(src * 3, src * 3 + 3), idx * 3);
        uvs[idx * 2] = 1;
        uvs[idx * 2 + 1] = v;
        continue;
      }
      const theta = u * Math.PI * 2;
      const dir: V3 = [cp * Math.sin(theta), sp, cp * Math.cos(theta)];
      const t = rayExit(f, center, dir, maxT) ?? 0;
      const p: V3 = [center[0] + dir[0] * t, center[1] + dir[1] * t, center[2] + dir[2] * t];
      const n = gradient(f, p);
      positions[idx * 3] = p[0];
      positions[idx * 3 + 1] = p[1];
      positions[idx * 3 + 2] = p[2];
      normals[idx * 3] = n[0];
      normals[idx * 3 + 1] = n[1];
      normals[idx * 3 + 2] = n[2];
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      if (colors && opts.color) {
        const c = opts.color(p, n);
        colors[idx * 3] = c[0];
        colors[idx * 3 + 1] = c[1];
        colors[idx * 3 + 2] = c[2];
      }
    }
  }

  const indices: number[] = [];
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  if (colors) g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** Ruban (sangle plate) le long d'une polyligne : largeur selon `up`, épaisseur selon `out`. */
export function buildRibbon(
  path: V3[],
  outward: V3[],
  width: number,
  thickness: number,
): THREE.BufferGeometry {
  const n = path.length;
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const hw = width / 2;
  const ht = thickness / 2;
  // 4 coins par section : (out+, up+), (out+, up-), (out-, up-), (out-, up+)
  const corners: [number, number][] = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ];
  for (let k = 0; k < n; k++) {
    const p = path[k];
    const o = outward[k];
    const prev = path[Math.max(0, k - 1)];
    const next = path[Math.min(n - 1, k + 1)];
    const tg = new THREE.Vector3(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]).normalize();
    const out = new THREE.Vector3(o[0], o[1], o[2]);
    const up = new THREE.Vector3().crossVectors(tg, out).normalize();
    out.crossVectors(up, tg).normalize();
    for (const [so, su] of corners) {
      pos.push(
        p[0] + out.x * so * ht + up.x * su * hw,
        p[1] + out.y * so * ht + up.y * su * hw,
        p[2] + out.z * so * ht + up.z * su * hw,
      );
      // normale approximative (faces larges dominantes)
      const nn = new THREE.Vector3().addScaledVector(out, so).addScaledVector(up, su * 0.15).normalize();
      nor.push(nn.x, nn.y, nn.z);
    }
  }
  for (let k = 0; k < n - 1; k++) {
    for (let c = 0; c < 4; c++) {
      const a = k * 4 + c;
      const b = k * 4 + ((c + 1) % 4);
      const a2 = a + 4;
      const b2 = b + 4;
      idx.push(a, a2, b2, a, b2, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
