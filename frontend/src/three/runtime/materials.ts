import * as THREE from "three";
import type { FittingSettings, MaterialSetting } from "@/lib/types";

/** Matériau physique adapté à chaque emplacement (verres réfléchissants, silicone, lycra…). */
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
  if (src?.normalScale) m.normalScale.copy(src.normalScale);
  switch (slot) {
    case "lens":
      m.clearcoat = 1;
      m.clearcoatRoughness = 0.02;
      m.side = THREE.DoubleSide;
      break;
    case "frame":
      m.clearcoat = 0.5;
      m.clearcoatRoughness = 0.12;
      break;
    case "clip":
      m.clearcoat = 0.35;
      m.clearcoatRoughness = 0.2;
      break;
    case "inner":
      m.side = THREE.BackSide;
      break;
    case "logo":
      m.transparent = true;
      m.depthWrite = false;
      m.polygonOffset = true;
      m.polygonOffsetFactor = -2;
      m.roughness = 0.5;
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
    m.transparent = s.opacity < 1 || m.name === "logo";
    m.depthWrite = !m.transparent;
  }
  if (typeof s.envMapIntensity === "number") m.envMapIntensity = s.envMapIntensity;
  if (m.name === "lens" && isMirror(s)) {
    // Traitement miroir : reflets irisés comme une couche métallique mince
    m.iridescence = 0.9;
    m.iridescenceIOR = 1.7;
    m.iridescenceThicknessRange = [260, 260];
  }
  // Lycra et tissus mats : léger voile de lumière rasante
  if (m.name === "shell") {
    const matte = m.roughness > 0.6;
    m.sheen = matte ? 0.6 : 0;
    m.sheenRoughness = 0.45;
    m.sheenColor.copy(m.color).lerp(new THREE.Color("#ffffff"), 0.35);
    m.clearcoat = matte ? 0 : 0.2;
    m.clearcoatRoughness = 0.18;
  }
  m.needsUpdate = true;
}

const isMirror = (s: MaterialSetting | undefined) => (s?.metalness ?? 0) >= 0.95;

/** Emplacements qui suivent la couleur de la variante quand tintSlot = frame. */
const TINT_FOLLOWERS: Record<string, string[]> = {
  frame: ["frame", "strap"],
  shell: ["shell"],
};

const luminance = (hex: string) => {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
};

export function tintFor(slot: string, settings: FittingSettings, variantHex: string | null): string | null {
  if (!variantHex) return null;
  // Marquage lisible : bleu marine sur bonnet clair, blanc sur bonnet foncé
  if (slot === "logo" && settings.tintSlot === "shell") return luminance(variantHex) > 0.4 ? "#071B41" : "#ffffff";
  if (!settings.tintSlot) return null;
  // Verres miroir : la couleur du traitement suit la variante
  if (slot === "lens" && settings.tintSlot === "frame" && isMirror(settings.materials.lens)) return variantHex;
  const followers = TINT_FOLLOWERS[settings.tintSlot] ?? [settings.tintSlot];
  // Une couleur explicite sur la sangle l'emporte sur la teinte de la variante
  if (slot === "strap" && settings.materials.strap?.color) return null;
  return followers.includes(slot) ? variantHex : null;
}

const textures = new Map<string, THREE.Texture>();
/** Texture partagée (eau, caustiques, bassin), chargée une seule fois. */
export function sharedTexture(url: string, opts: { srgb?: boolean; repeat?: boolean; equirect?: boolean } = {}): THREE.Texture {
  let t = textures.get(url);
  if (!t) {
    t = new THREE.TextureLoader().load(url);
    t.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (opts.equirect) {
      t.wrapS = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearFilter; // évite la couture des mipmaps au méridien
      t.generateMipmaps = false;
    } else {
      t.anisotropy = 4;
    }
    textures.set(url, t);
  }
  return t;
}

export const POOL_URL = "/models/aqua/bassin.webp";
export const CAUSTICS_URL = "/models/aqua/caustiques.webp";
export const WAVES_URL = "/models/aqua/eau-normale.webp";
