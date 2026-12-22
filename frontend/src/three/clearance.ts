/**
 * Contrôles de compatibilité géométrique (cahier des charges : « aucune sangle ne traverse la tête »).
 * Mesure sur les maillages réellement affichés, par les tests automatiques et par AQUA 3D Studio.
 */
import * as THREE from "three";
import { MeshBVH, type HitPointInfo } from "three-mesh-bvh";

export interface PenetrationReport {
  vertices: number;
  /** Sommets à l'intérieur du nageur (ou du bonnet) au-delà de la tolérance. */
  inside: number;
  maxDepth: number;
  ok: boolean;
}

/** Surface de référence : distance signée d'un point, négative à l'intérieur. */
export class Surface {
  private readonly bvh: MeshBVH;
  private readonly hit: HitPointInfo = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly n = new THREE.Vector3();

  /** `geometry` : positions flottantes indexées, dans le repère de la scène. */
  constructor(private readonly geometry: THREE.BufferGeometry) {
    this.bvh = new MeshBVH(geometry);
  }

  /**
   * Distance signée. Près d'une arête vive (oreille repliée), la normale de la facette la plus proche
   * peut donner un mauvais signe : tout point annoncé à l'intérieur au-delà de `tolerance` est donc
   * confirmé par le nombre d'enroulement, fiable même sur un maillage ouvert.
   */
  distance(p: THREE.Vector3, tolerance = 0): number {
    const d = this.facetDistance(p);
    return d < -tolerance && this.winding(p) < 0.5 ? -d : d;
  }

  private winding(p: THREE.Vector3): number {
    const pos = this.geometry.getAttribute("position").array;
    const idx = this.geometry.index!.array;
    let w = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3;
      const b = idx[i + 1] * 3;
      const c = idx[i + 2] * 3;
      const ax = pos[a] - p.x, ay = pos[a + 1] - p.y, az = pos[a + 2] - p.z;
      const bx = pos[b] - p.x, by = pos[b + 1] - p.y, bz = pos[b + 2] - p.z;
      const cx = pos[c] - p.x, cy = pos[c + 1] - p.y, cz = pos[c + 2] - p.z;
      const la = Math.sqrt(ax * ax + ay * ay + az * az);
      const lb = Math.sqrt(bx * bx + by * by + bz * bz);
      const lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
      const det = ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
      const dot = la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb;
      w += Math.atan2(det, dot);
    }
    return w / (2 * Math.PI);
  }

  private facetDistance(p: THREE.Vector3): number {
    const r = this.bvh.closestPointToPoint(p, this.hit);
    if (!r) return Infinity;
    const index = this.geometry.index!;
    const pos = this.geometry.getAttribute("position");
    const i = r.faceIndex * 3;
    this.a.fromBufferAttribute(pos, index.getX(i));
    this.b.fromBufferAttribute(pos, index.getX(i + 1));
    this.c.fromBufferAttribute(pos, index.getX(i + 2));
    this.n.copy(this.b).sub(this.a).cross(this.c.sub(this.a));
    return this.n.dot(this.a.copy(p).sub(r.point)) < 0 ? -r.distance : r.distance;
  }
}

/** Géométrie simple (positions flottantes, morphing appliqué) d'un maillage, dans le repère de la scène. */
export function worldGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  const src = mesh.geometry.getAttribute("position");
  const out = new Float32Array(src.count * 3);
  const v = new THREE.Vector3();
  mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < src.count; i++) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
    v.toArray(out, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(out, 3));
  const idx = mesh.geometry.index;
  g.setIndex(idx ? Array.from(idx.array) : Array.from({ length: src.count }, (_, i) => i));
  return g;
}

const isMarking = (m: THREE.Mesh) => (m.material as THREE.Material | undefined)?.name === "logo";

/** Surface d'un objet complet (marquages exclus). */
export function surfaceOf(object: THREE.Object3D, keep: (m: THREE.Mesh) => boolean = () => true): Surface | null {
  const parts: THREE.BufferGeometry[] = [];
  object.updateWorldMatrix(true, true);
  object.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !isMarking(m) && keep(m)) parts.push(worldGeometry(m));
  });
  if (parts.length === 0) return null;
  let count = 0;
  const position: number[] = [];
  const index: number[] = [];
  for (const g of parts) {
    const p = g.getAttribute("position").array;
    for (const x of p) position.push(x);
    for (const i of g.index!.array) index.push(i + count);
    count += p.length / 3;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  merged.setIndex(index);
  return new Surface(merged);
}

/**
 * Sommets visibles de l'objet situés sous la surface au-delà de la tolérance
 * (un joint ou un ourlet élastique appuie légèrement sur la peau : 2 mm admis).
 */
export function analyzePenetration(object: THREE.Object3D, surface: Surface, toleranceM = 0.002, maxSamples = 20000): PenetrationReport {
  object.updateWorldMatrix(true, true);
  const v = new THREE.Vector3();
  let total = 0;
  let inside = 0;
  let maxDepth = 0;
  const meshes: THREE.Mesh[] = [];
  object.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !isMarking(m)) meshes.push(m);
  });
  const all = meshes.reduce((a, m) => a + m.geometry.getAttribute("position").count, 0);
  const stride = Math.max(1, Math.floor(all / maxSamples));
  for (const m of meshes) {
    const count = m.geometry.getAttribute("position").count;
    for (let i = 0; i < count; i += stride) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      total++;
      const d = surface.distance(v, toleranceM);
      if (d < -toleranceM) {
        inside++;
        maxDepth = Math.max(maxDepth, -d);
      }
    }
  }
  return { vertices: total, inside, maxDepth, ok: inside === 0 };
}
