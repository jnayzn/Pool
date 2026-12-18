import * as THREE from "three";
import type { FittingSettings, MaterialSetting } from "@/lib/types";

/** Matériau physique adapté à chaque emplacement (verres réfléchissants, silicone, peau…). */
export function makeSlotMaterial(slot: string, source?: THREE.Material): THREE.MeshPhysicalMaterial {
  const src = source as THREE.MeshStandardMaterial | undefined;
  const m = new THREE.MeshPhysicalMaterial({
    name: slot,
    color: src?.color?.clone() ?? new THREE.Color("#ffffff"),
    roughness: src?.roughness ?? 0.5,
    metalness: src?.metalness ?? 0,
    map: src?.map ?? null,
    normalMap: src?.normalMap ?? null,
    roughnessMap: src?.roughnessMap ?? null,
    vertexColors: Boolean((src as { vertexColors?: boolean } | undefined)?.vertexColors),
    transparent: (src?.opacity ?? 1) < 1 || Boolean(src?.transparent),
    opacity: src?.opacity ?? 1,
    side: src?.side ?? THREE.FrontSide,
  });
  switch (slot) {
    case "lens":
      m.clearcoat = 1;
      m.clearcoatRoughness = 0.02;
      m.transparent = true;
      m.depthWrite = false;
      m.side = THREE.DoubleSide;
      m.iridescence = 0.35;
      m.iridescenceIOR = 1.6;
      break;
    case "frame":
    case "shell":
      m.clearcoat = 0.6;
      m.clearcoatRoughness = 0.25;
      m.sheen = 0.15;
      break;
    case "strap":
      m.sheen = 0.25;
      m.sheenRoughness = 0.6;
      break;
    case "inner":
      m.side = THREE.BackSide;
      break;
    default:
      break;
  }
  return m;
}

export function applyMaterialSetting(m: THREE.MeshPhysicalMaterial, s: MaterialSetting | undefined, tint?: string | null) {
  if (tint) m.color.set(tint);
  if (!s) return;
  if (s.color && !tint) m.color.set(s.color);
  if (typeof s.roughness === "number") m.roughness = s.roughness;
  if (typeof s.metalness === "number") m.metalness = s.metalness;
  if (typeof s.opacity === "number") {
    m.opacity = s.opacity;
    m.transparent = s.opacity < 1 || m.name === "lens";
  }
  if (typeof s.envMapIntensity === "number") m.envMapIntensity = s.envMapIntensity;
  m.needsUpdate = true;
}

/** Emplacements qui suivent la couleur de la variante quand tintSlot = frame. */
const TINT_FOLLOWERS: Record<string, string[]> = {
  frame: ["frame", "strap"],
  shell: ["shell"],
};

export function tintFor(slot: string, settings: FittingSettings, variantHex: string | null): string | null {
  if (!variantHex || !settings.tintSlot) return null;
  const followers = TINT_FOLLOWERS[settings.tintSlot] ?? [settings.tintSlot];
  // Une couleur explicite sur la sangle l'emporte sur la teinte de la variante
  if (slot === "strap" && settings.materials.strap?.color) return null;
  return followers.includes(slot) ? variantHex : null;
}

let logoTexture: THREE.CanvasTexture | null = null;
/** Texture « AQUA » (logo de travail) dessinée à la volée. */
export function getLogoTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  if (logoTexture) return logoTexture;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#ffffff";
  ctx.font = "italic 800 120px 'Manrope Variable', Manrope, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("AQUA", 256, 80);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(110, 160);
  ctx.bezierCurveTo(190, 130, 260, 190, 400, 150);
  ctx.stroke();
  logoTexture = new THREE.CanvasTexture(c);
  logoTexture.colorSpace = THREE.SRGBColorSpace;
  logoTexture.anisotropy = 4;
  return logoTexture;
}

let poreNormal: THREE.DataTexture | null = null;
/** Carte de normales procédurale : grain de peau (pores) répété sur le visage. */
export function getSkinPoreNormal(): THREE.DataTexture {
  if (poreNormal) return poreNormal;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = rnd();
  // Flou léger pour des pores doux
  const hb = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let acc = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) acc += h[((y + dy + size) % size) * size + ((x + dx + size) % size)];
      hb[y * size + x] = acc / 9;
    }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = hb[y * size + ((x + 1) % size)] - hb[y * size + ((x - 1 + size) % size)];
      const dy = hb[((y + 1) % size) * size + x] - hb[((y - 1 + size) % size) * size + x];
      const n = new THREE.Vector3(-dx * 2, -dy * 2, 1).normalize();
      const i = (y * size + x) * 4;
      data[i] = (n.x * 0.5 + 0.5) * 255;
      data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  poreNormal = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  poreNormal.wrapS = poreNormal.wrapT = THREE.RepeatWrapping;
  poreNormal.repeat.set(40, 28);
  poreNormal.needsUpdate = true;
  return poreNormal;
}
