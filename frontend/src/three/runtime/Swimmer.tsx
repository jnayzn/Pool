import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { sampleDroplets } from "../swimmer/buildSwimmer";
import { SWIMMER_URL, loadGltf } from "./gltfCache";
import { getSkinPoreNormal } from "./materials";

/** Nageur de référence : chargé une seule fois et gardé en mémoire pendant toute la session cabine. */
export function Swimmer({
  url = SWIMMER_URL,
  droplets = 260,
  onProgress,
  onReady,
  onError,
}: {
  url?: string;
  droplets?: number;
  onProgress?: (r: number) => void;
  onReady?: () => void;
  onError?: (e: Error) => void;
}) {
  const [gltf, setGltf] = useState<GLTF | null>(null);

  useEffect(() => {
    let alive = true;
    loadGltf(url, onProgress).then(
      (g) => {
        if (!alive) return;
        setGltf(g);
        onReady?.();
      },
      (e: Error) => alive && onError?.(e),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const { root, dropletData } = useMemo(() => {
    if (!gltf) return { root: null, dropletData: null };
    const root = gltf.scene.clone(true);
    const skin = new THREE.MeshPhysicalMaterial({
      name: "skin",
      vertexColors: true,
      roughness: 0.46,
      metalness: 0,
      sheen: 0.35,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color(0.85, 0.45, 0.35),
      // Peau mouillée : vernis léger
      clearcoat: 0.42,
      clearcoatRoughness: 0.32,
      normalMap: getSkinPoreNormal(),
      normalScale: new THREE.Vector2(0.11, 0.11),
    });
    const eye = new THREE.MeshPhysicalMaterial({ name: "eye", vertexColors: true, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02 });
    const skinGeoms: THREE.BufferGeometry[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const name = (m.material as THREE.Material).name;
      m.material = name === "eye" ? eye : skin;
      if (o.name === "head" || o.name === "torso") skinGeoms.push(m.geometry);
    });
    const drops = droplets > 0 ? sampleDroplets(skinGeoms, droplets) : [];
    return { root, dropletData: drops };
  }, [gltf, droplets]);

  if (!root) return null;
  return (
    <group name="swimmer">
      <primitive object={root} />
      {dropletData && dropletData.length > 0 && <Droplets data={dropletData} />}
    </group>
  );
}

/** Gouttelettes d'eau instanciées (un seul appel de dessin). */
function Droplets({ data }: { data: { p: [number, number, number]; n: [number, number, number]; s: number }[] }) {
  const mesh = useMemo(() => {
    const geo = new THREE.SphereGeometry(1, 12, 8);
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0.95, 0.97, 1),
      roughness: 0.02,
      metalness: 0,
      transparent: true,
      opacity: 0.38,
      clearcoat: 1,
      clearcoatRoughness: 0,
      envMapIntensity: 2.2,
      ior: 1.33,
      specularIntensity: 1,
    });
    const im = new THREE.InstancedMesh(geo, mat, data.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 0, 1);
    data.forEach((d, i) => {
      const n = new THREE.Vector3(...d.n);
      q.setFromUnitVectors(up, n);
      const pos = new THREE.Vector3(...d.p).addScaledVector(n, d.s * 0.25);
      m.compose(pos, q, new THREE.Vector3(d.s, d.s * (0.8 + (i % 5) * 0.06), d.s * 0.45));
      im.setMatrixAt(i, m);
    });
    im.instanceMatrix.needsUpdate = true;
    im.name = "droplets";
    return im;
  }, [data]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
    [mesh],
  );
  return <primitive object={mesh} />;
}
