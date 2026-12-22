import { TransformControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { analyzePenetration, surfaceOf, type PenetrationReport } from "../clearance";

export type GizmoMode = "translate" | "rotate" | "scale";

/** Poignée de manipulation attachée à l'équipement édité (repère tête). */
export function StudioGizmo({
  slot,
  mode,
  enabled,
  onChange,
}: {
  slot: "goggles" | "cap";
  mode: GizmoMode;
  enabled: boolean;
  onChange: (t: { position: THREE.Vector3; rotation: THREE.Euler; scale: number }) => void;
}) {
  const { scene } = useThree();
  const [target, setTarget] = useState<THREE.Object3D | null>(null);
  useFrame(() => {
    const o = scene.getObjectByName(`equip-${slot}`) ?? null;
    if (o !== target) setTarget(o);
  });
  if (!target || !enabled) return null;
  return (
    <TransformControls
      object={target}
      mode={mode}
      size={0.7}
      space="local"
      onMouseUp={() => {
        const s = (target.scale.x + target.scale.y + target.scale.z) / 3;
        target.scale.setScalar(s);
        onChange({ position: target.position.clone(), rotation: target.rotation.clone(), scale: s });
      }}
    />
  );
}

export interface StudioProbeApi {
  analyze: () => PenetrationReport | null;
  materialSlots: () => string[];
}

/** Accès aux objets de la scène pour l'analyse de pénétration et la liste des matériaux. */
export function StudioProbe({ slot, onReady }: { slot: "goggles" | "cap"; onReady: (api: StudioProbeApi) => void }) {
  const { scene } = useThree();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    onReady({
      analyze: () => {
        const o = scene.getObjectByName(`equip-${slot}`);
        const swimmer = scene.getObjectByName("swimmer");
        const surface = swimmer ? surfaceOf(swimmer) : null;
        return o && surface ? analyzePenetration(o, surface) : null;
      },
      materialSlots: () => {
        const names = new Set<string>();
        scene.getObjectByName(`equip-${slot}`)?.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.Material | undefined;
          if ((o as THREE.Mesh).isMesh && m?.name) names.add(m.name);
        });
        return [...names];
      },
    });
  }, [scene, slot, onReady]);
  return null;
}
