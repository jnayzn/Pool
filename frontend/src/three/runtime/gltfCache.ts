import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Cache de chargement GLB avec progression.
 * - Un même fichier n'est téléchargé qu'une fois (le buste reste en mémoire).
 * - `release` libère géométries et textures d'un fichier qui n'est plus utilisé (mémoire GPU).
 */
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();
const listeners = new Map<string, Set<(p: number) => void>>();

export function loadGltf(url: string, onProgress?: (ratio: number) => void): Promise<GLTF> {
  if (onProgress) {
    if (!listeners.has(url)) listeners.set(url, new Set());
    listeners.get(url)!.add(onProgress);
  }
  let p = cache.get(url);
  if (!p) {
    p = new Promise<GLTF>((resolve, reject) => {
      loader.load(
        url,
        (g) => resolve(g),
        (ev) => {
          if (ev.lengthComputable) listeners.get(url)?.forEach((fn) => fn(ev.loaded / ev.total));
        },
        (err) => reject(err instanceof Error ? err : new Error(String(err))),
      );
    });
    cache.set(url, p);
    // Un échec ne reste pas en cache : « Réessayer » relance réellement le téléchargement.
    p.catch(() => cache.delete(url));
    p.finally(() => listeners.delete(url));
  }
  return p;
}

export function isCached(url: string) {
  return cache.has(url);
}

export async function releaseGltf(url: string) {
  const p = cache.get(url);
  if (!p) return;
  cache.delete(url);
  try {
    const g = await p;
    g.scene.traverse((o) => {
      const mesh = o as unknown as { isMesh?: boolean; geometry?: { dispose(): void }; material?: unknown };
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats as { dispose?: () => void; map?: { dispose(): void } }[]) {
          m?.map?.dispose();
          m?.dispose?.();
        }
      }
    });
  } catch {
    /* déjà en échec : rien à libérer */
  }
}

/** Modèle livré avec le site (atelier assets3d) à partir de sa clé, par exemple `goggles:aero`. */
export function builtinUrl(key: string): string {
  return `/models/aqua/${key.replace(":", "-")}.glb`;
}

export const SWIMMER_URL = "/models/aqua/swimmer.glb";
