/**
 * Écrivain GLB minimal (glTF 2.0 binaire) sans dépendance navigateur : utilisable dans Node
 * pour pré-calculer les modèles temporaires.
 *
 * Convention AQUA (identique pour les GLB commerciaux) :
 *  - unité mètre, +Y haut, +Z avant, origine = point d'ancrage (eyes pour les lunettes, skull pour les bonnets) ;
 *  - chaque matériau porte le NOM de son emplacement réglable (frame, lens, gasket, strap, shell, rim, skin…).
 */
import type * as THREE from "three";

export interface GlbMaterial {
  name: string;
  color: [number, number, number, number];
  metallic: number;
  roughness: number;
  /** BLEND si alpha < 1. */
  doubleSided?: boolean;
}

export interface GlbNode {
  name: string;
  geometry: THREE.BufferGeometry;
  material: string;
  /** Translation appliquée au nœud (par ex. pour exprimer la géométrie par rapport à l'ancre). */
  translation?: [number, number, number];
  extras?: Record<string, unknown>;
}

export interface GlbScene {
  nodes: GlbNode[];
  materials: GlbMaterial[];
  extras?: Record<string, unknown>;
}

const FLOAT = 5126;
const UNSIGNED_SHORT = 5123;
const UNSIGNED_INT = 5125;
const UNSIGNED_BYTE = 5121;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;

function pad4(n: number) {
  return (n + 3) & ~3;
}

export function writeGlb(scene: GlbScene): Uint8Array {
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  const bufferViews: Record<string, unknown>[] = [];
  const accessors: Record<string, unknown>[] = [];

  const pushView = (data: Uint8Array, target: number) => {
    const offset = byteLength;
    const padded = pad4(data.byteLength);
    const chunk = new Uint8Array(padded);
    chunk.set(data);
    chunks.push(chunk);
    byteLength += padded;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength, target });
    return bufferViews.length - 1;
  };

  const meshes: Record<string, unknown>[] = [];
  const nodes: Record<string, unknown>[] = [];
  const matIndex = new Map(scene.materials.map((m, i) => [m.name, i]));

  for (const node of scene.nodes) {
    const g = node.geometry;
    const attributes: Record<string, number> = {};
    const pos = g.getAttribute("position");
    const posArr = new Float32Array(pos.count * 3);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.count; i++) {
      const v = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      for (let k = 0; k < 3; k++) {
        posArr[i * 3 + k] = v[k];
        min[k] = Math.min(min[k], v[k]);
        max[k] = Math.max(max[k], v[k]);
      }
    }
    accessors.push({
      bufferView: pushView(new Uint8Array(posArr.buffer), ARRAY_BUFFER),
      componentType: FLOAT,
      count: pos.count,
      type: "VEC3",
      min,
      max,
    });
    attributes.POSITION = accessors.length - 1;

    const nor = g.getAttribute("normal");
    if (nor) {
      const arr = new Float32Array(nor.count * 3);
      for (let i = 0; i < nor.count; i++) {
        const x = nor.getX(i);
        const y = nor.getY(i);
        const z = nor.getZ(i);
        const l = Math.hypot(x, y, z) || 1;
        arr[i * 3] = x / l;
        arr[i * 3 + 1] = y / l;
        arr[i * 3 + 2] = z / l;
      }
      accessors.push({ bufferView: pushView(new Uint8Array(arr.buffer), ARRAY_BUFFER), componentType: FLOAT, count: nor.count, type: "VEC3" });
      attributes.NORMAL = accessors.length - 1;
    }
    const uv = g.getAttribute("uv");
    if (uv) {
      const arr = new Float32Array(uv.count * 2);
      for (let i = 0; i < uv.count; i++) {
        arr[i * 2] = uv.getX(i);
        arr[i * 2 + 1] = uv.getY(i);
      }
      accessors.push({ bufferView: pushView(new Uint8Array(arr.buffer), ARRAY_BUFFER), componentType: FLOAT, count: uv.count, type: "VEC2" });
      attributes.TEXCOORD_0 = accessors.length - 1;
    }
    const col = g.getAttribute("color");
    if (col) {
      // Couleurs de sommets en octets normalisés (RGBA) : 4× plus léger que des flottants.
      // glTF : COLOR_0 est en espace linéaire ; nos couleurs sont exprimées en sRGB.
      const lin = (c: number) => {
        const v = Math.min(1, Math.max(0, c));
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      const arr = new Uint8Array(col.count * 4);
      for (let i = 0; i < col.count; i++) {
        arr[i * 4] = Math.round(lin(col.getX(i)) * 255);
        arr[i * 4 + 1] = Math.round(lin(col.getY(i)) * 255);
        arr[i * 4 + 2] = Math.round(lin(col.getZ(i)) * 255);
        arr[i * 4 + 3] = 255;
      }
      accessors.push({
        bufferView: pushView(arr, ARRAY_BUFFER),
        componentType: UNSIGNED_BYTE,
        normalized: true,
        count: col.count,
        type: "VEC4",
      });
      attributes.COLOR_0 = accessors.length - 1;
    }

    const primitive: Record<string, unknown> = { attributes, mode: 4 };
    const material = matIndex.get(node.material);
    if (material === undefined) throw new Error(`Matériau inconnu : ${node.material}`);
    primitive.material = material;
    if (g.index) {
      const idx = g.index;
      const small = pos.count < 65536;
      const arr = small ? new Uint16Array(idx.count) : new Uint32Array(idx.count);
      for (let i = 0; i < idx.count; i++) arr[i] = idx.getX(i);
      accessors.push({
        bufferView: pushView(new Uint8Array(arr.buffer), ELEMENT_ARRAY_BUFFER),
        componentType: small ? UNSIGNED_SHORT : UNSIGNED_INT,
        count: idx.count,
        type: "SCALAR",
      });
      primitive.indices = accessors.length - 1;
    }
    meshes.push({ name: node.name, primitives: [primitive] });
    const n: Record<string, unknown> = { name: node.name, mesh: meshes.length - 1 };
    if (node.translation) n.translation = node.translation;
    if (node.extras) n.extras = node.extras;
    nodes.push(n);
  }

  const json = {
    asset: { version: "2.0", generator: "AQUA placeholder generator" },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i), extras: scene.extras ?? {} }],
    nodes,
    meshes,
    materials: scene.materials.map((m) => ({
      name: m.name,
      pbrMetallicRoughness: { baseColorFactor: m.color, metallicFactor: m.metallic, roughnessFactor: m.roughness },
      alphaMode: m.color[3] < 1 ? "BLEND" : "OPAQUE",
      doubleSided: m.doubleSided ?? false,
    })),
    accessors,
    bufferViews,
    buffers: [{ byteLength }],
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPadded = new Uint8Array(pad4(jsonBytes.byteLength)).fill(0x20);
  jsonPadded.set(jsonBytes);
  const total = 12 + 8 + jsonPadded.byteLength + 8 + byteLength;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // "glTF"
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonPadded.byteLength, true);
  dv.setUint32(16, 0x4e4f534a, true); // "JSON"
  out.set(jsonPadded, 20);
  let o = 20 + jsonPadded.byteLength;
  dv.setUint32(o, byteLength, true);
  dv.setUint32(o + 4, 0x004e4942, true); // "BIN\0"
  o += 8;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}
