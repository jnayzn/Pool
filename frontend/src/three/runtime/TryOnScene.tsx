import { Environment, Lightformer, OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { Equipment, type EquipSpec, type LoadState } from "./Equipment";
import { Swimmer } from "./Swimmer";
import { WaterBackdrop } from "./WaterBackdrop";

export type ViewName = "face" | "profil" | "dos" | "plongee";

export interface CameraApi {
  view: (v: ViewName) => void;
  zoom: (factor: number) => void;
  reset: () => void;
  setAutoRotate: (on: boolean) => void;
  getState: () => { azimuthDeg: number; polarDeg: number; distance: number };
}

export const CAMERA_TARGET = new THREE.Vector3(0, -0.085, 0);
export const DEFAULT_DISTANCE = 1.0;
const MIN_DISTANCE = 0.36;
const MAX_DISTANCE = 1.6;
const MIN_POLAR = THREE.MathUtils.degToRad(38); // rotation verticale limitée
const MAX_POLAR = THREE.MathUtils.degToRad(105);

const VIEWS: Record<ViewName, { az: number; polar: number }> = {
  face: { az: 0, polar: 86 },
  profil: { az: 90, polar: 86 },
  dos: { az: 180, polar: 84 },
  plongee: { az: 25, polar: 45 },
};

const CameraRig = forwardRef<CameraApi, { autoRotate: boolean; reducedMotion: boolean; onInteract: () => void }>(
  function CameraRig({ autoRotate, reducedMotion, onInteract }, ref) {
    const controls = useRef<{ update: () => void } | null>(null);
    const { camera } = useThree();
    const anim = useRef<{ az: number; polar: number; dist: number } | null>(null);
    const spherical = useRef(new THREE.Spherical());

    const current = () => {
      const off = camera.position.clone().sub(CAMERA_TARGET);
      spherical.current.setFromVector3(off);
      return spherical.current;
    };

    useImperativeHandle(ref, () => ({
      view: (v) => {
        const s = current();
        anim.current = { az: THREE.MathUtils.degToRad(VIEWS[v].az), polar: THREE.MathUtils.degToRad(VIEWS[v].polar), dist: s.radius };
      },
      zoom: (factor) => {
        const s = current();
        anim.current = { az: s.theta, polar: s.phi, dist: THREE.MathUtils.clamp(s.radius * factor, MIN_DISTANCE, MAX_DISTANCE) };
      },
      reset: () => {
        anim.current = { az: 0, polar: THREE.MathUtils.degToRad(VIEWS.face.polar), dist: DEFAULT_DISTANCE };
      },
      setAutoRotate: () => undefined,
      getState: () => {
        const s = current();
        return {
          azimuthDeg: ((THREE.MathUtils.radToDeg(s.theta) % 360) + 360) % 360,
          polarDeg: THREE.MathUtils.radToDeg(s.phi),
          distance: s.radius,
        };
      },
    }));

    useFrame((_, dt) => {
      const c = controls.current;
      if (!c) return;
      if (anim.current) {
        const s = current();
        const target = anim.current;
        // Azimut par le plus court chemin
        let dAz = target.az - s.theta;
        dAz = Math.atan2(Math.sin(dAz), Math.cos(dAz));
        const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 7);
        s.theta += dAz * k;
        s.phi += (target.polar - s.phi) * k;
        s.radius += (target.dist - s.radius) * k;
        camera.position.copy(CAMERA_TARGET).add(new THREE.Vector3().setFromSpherical(s));
        camera.lookAt(CAMERA_TARGET);
        if (Math.abs(dAz) < 0.002 && Math.abs(target.polar - s.phi) < 0.002 && Math.abs(target.dist - s.radius) < 0.0008) {
          anim.current = null;
        }
      }
      c.update();
    });

    return (
      <OrbitControls
        ref={controls as never}
        makeDefault
        target={CAMERA_TARGET}
        enablePan={false}
        enableDamping={!reducedMotion}
        dampingFactor={0.08}
        rotateSpeed={0.8}
        zoomSpeed={0.8}
        minDistance={MIN_DISTANCE}
        maxDistance={MAX_DISTANCE}
        minPolarAngle={MIN_POLAR}
        maxPolarAngle={MAX_POLAR}
        autoRotate={autoRotate}
        autoRotateSpeed={1.6}
        onStart={() => {
          anim.current = null;
          onInteract();
        }}
      />
    );
  },
);

export interface TryOnSceneProps {
  goggles: EquipSpec | null;
  cap: EquipSpec | null;
  autoRotate: boolean;
  reducedMotion: boolean;
  lowPower: boolean;
  swimmerUrl?: string;
  onSwimmerProgress?: (r: number) => void;
  onSwimmerReady?: () => void;
  onSwimmerError?: (e: Error) => void;
  onEquipState?: (slot: "goggles" | "cap", s: LoadState) => void;
  onInteract?: () => void;
  onContextLost?: () => void;
  children?: ReactNode;
}

/** Télémétrie lisible par les tests de bout en bout (lecture seule). */
function Telemetry({ api }: { api: React.RefObject<CameraApi | null> }) {
  const { gl, scene } = useThree();
  const acc = useRef(0);
  const frames = useRef(0);
  useFrame((_, dt) => {
    acc.current += dt;
    frames.current++;
    if (acc.current < 0.5) return;
    const w = window as unknown as { __AQUA_TRYON__?: Record<string, unknown> };
    const equip: Record<string, string | null> = { goggles: null, cap: null };
    scene.traverse((o) => {
      if (o.name === "equip-goggles") equip.goggles = o.userData.aquaUrl ?? null;
      if (o.name === "equip-cap") equip.cap = o.userData.aquaUrl ?? null;
    });
    const strap = scene.getObjectByName("equip-goggles");
    let visibleStrap: string | null = null;
    strap?.traverse((o) => {
      if (o.name.startsWith("strap__") && o.visible) visibleStrap = o.name;
    });
    w.__AQUA_TRYON__ = {
      ...(w.__AQUA_TRYON__ ?? {}),
      camera: api.current?.getState(),
      equipment: equip,
      visibleStrap,
      fps: Math.round(frames.current / acc.current),
      drawCalls: gl.info.render.calls,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
    };
    acc.current = 0;
    frames.current = 0;
  });
  return null;
}

export const TryOnScene = forwardRef<CameraApi, TryOnSceneProps>(function TryOnScene(props, ref) {
  const [dpr, setDpr] = useState(props.lowPower ? 1 : Math.min(2, window.devicePixelRatio || 1));
  const apiRef = useRef<CameraApi | null>(null);
  // Délégation au moment de l'appel : la scène R3F est montée de façon asynchrone.
  useImperativeHandle(ref, () => ({
    view: (v) => apiRef.current?.view(v),
    zoom: (f) => apiRef.current?.zoom(f),
    reset: () => apiRef.current?.reset(),
    setAutoRotate: (on) => apiRef.current?.setAutoRotate(on),
    getState: () => apiRef.current?.getState() ?? { azimuthDeg: 0, polarDeg: 90, distance: DEFAULT_DISTANCE },
  }));
  const [degraded, setDegraded] = useState(props.lowPower);

  useEffect(() => {
    return () => {
      const w = window as unknown as { __AQUA_TRYON__?: unknown };
      delete w.__AQUA_TRYON__;
    };
  }, []);

  return (
    <Canvas
      dpr={dpr}
      camera={{ fov: 28, near: 0.05, far: 30, position: [0, CAMERA_TARGET.y + 0.07, DEFAULT_DISTANCE] }}
      gl={{ antialias: !props.lowPower, powerPreference: "high-performance", preserveDrawingBuffer: false }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          props.onContextLost?.();
        });
      }}
      aria-label="Nageur en 3D : glissez pour faire tourner, pincez pour zoomer"
    >
      <PerformanceMonitor
        onDecline={() => {
          setDpr(1);
          setDegraded(true);
        }}
        onIncline={() => setDpr(Math.min(props.lowPower ? 1.25 : 2, window.devicePixelRatio || 1))}
      />
      <WaterBackdrop animate={!props.reducedMotion} />
      {/* Éclairage studio + reflets (environnement généré localement, sans fichier HDR externe) */}
      <ambientLight intensity={0.25} />
      <directionalLight position={[0.6, 1.2, 1.4]} intensity={2.2} color="#fff6ec" />
      <directionalLight position={[-1.2, 0.4, 0.6]} intensity={0.9} color="#bfeeff" />
      <directionalLight position={[0, 0.8, -1.5]} intensity={1.4} color="#9fe8ff" />
      <Environment resolution={degraded ? 64 : 256} frames={1}>
        <Lightformer form="rect" intensity={3} color="#ffffff" position={[0, 2, 2]} scale={[3, 1.2, 1]} />
        <Lightformer form="rect" intensity={2} color="#00B8C4" position={[-3, 0.5, 0]} rotation-y={Math.PI / 2} scale={[3, 2, 1]} />
        <Lightformer form="rect" intensity={2} color="#0099E6" position={[3, 0.5, 0]} rotation-y={-Math.PI / 2} scale={[3, 2, 1]} />
        <Lightformer form="ring" intensity={1.5} color="#e8fbff" position={[0, 3, -2]} scale={1.5} />
        <mesh scale={20}>
          <sphereGeometry args={[1, 16, 16]} />
          <meshBasicMaterial color="#0a4f7a" side={THREE.BackSide} />
        </mesh>
      </Environment>
      <Swimmer
        url={props.swimmerUrl}
        droplets={degraded ? 90 : 260}
        onProgress={props.onSwimmerProgress}
        onReady={props.onSwimmerReady}
        onError={props.onSwimmerError}
      />
      <Equipment spec={props.cap} onState={(s) => props.onEquipState?.("cap", s)} />
      <Equipment spec={props.goggles} onState={(s) => props.onEquipState?.("goggles", s)} />
      {props.children}
      <CameraRig ref={apiRef} autoRotate={props.autoRotate} reducedMotion={props.reducedMotion} onInteract={() => props.onInteract?.()} />
      <Telemetry api={apiRef} />
    </Canvas>
  );
});
