import { Environment, Float, Lightformer } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect, useState } from "react";
import * as THREE from "three";
import { loadGltf, placeholderUrl } from "./gltfCache";
import { applyMaterialSetting, makeSlotMaterial } from "./materials";

/** Lunettes flottantes (accueil) : vrai modèle 3D, sans la sangle, avec reflets d'environnement. */
function Goggles({ color }: { color: string }) {
  const [root, setRoot] = useState<THREE.Object3D | null>(null);
  useEffect(() => {
    let alive = true;
    loadGltf(placeholderUrl("goggles:aero")).then((g) => {
      if (!alive) return;
      const r = g.scene.clone(true);
      const mats = new Map<string, THREE.MeshPhysicalMaterial>();
      r.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (o.name.startsWith("strap__")) o.visible = o.name === "strap__none";
        const slot = (m.material as THREE.Material).name;
        if (!mats.has(slot)) {
          const pm = makeSlotMaterial(slot, m.material as THREE.Material);
          applyMaterialSetting(pm, slot === "lens" ? { opacity: 0.6, metalness: 0.7, roughness: 0.04, envMapIntensity: 2 } : {}, slot === "frame" || slot === "strap" ? color : null);
          mats.set(slot, pm);
        }
        m.material = mats.get(slot)!;
      });
      setRoot(r);
    });
    return () => {
      alive = false;
    };
  }, [color]);
  if (!root) return null;
  return (
    <Float speed={1.6} rotationIntensity={0.5} floatIntensity={0.8}>
      <group rotation={[0.15, -0.5, 0.05]} scale={6}>
        <primitive object={root} />
      </group>
    </Float>
  );
}

export default function FloatingProduct({ color = "#00B8C4" }: { color?: string }) {
  return (
    <Canvas dpr={[1, 1.75]} camera={{ fov: 30, position: [0, 0, 2.6] }} gl={{ alpha: true, antialias: true }} aria-hidden>
      <ambientLight intensity={0.6} />
      <directionalLight position={[1, 2, 2]} intensity={2.4} />
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 2, 2]} scale={[3, 1, 1]} />
        <Lightformer form="rect" intensity={2} color="#00B8C4" position={[-3, 0, 0]} rotation-y={Math.PI / 2} scale={[3, 2, 1]} />
        <Lightformer form="rect" intensity={2} color="#ffffff" position={[3, 0, 1]} rotation-y={-Math.PI / 2} scale={[3, 2, 1]} />
      </Environment>
      <Goggles color={color} />
    </Canvas>
  );
}
