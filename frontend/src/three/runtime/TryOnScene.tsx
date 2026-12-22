import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { Equipment, strapNodes, type EquipSpec, type LoadState } from "./Equipment";
import { PoolBackdrop, SUN, Water } from "./Pool";
import { Swimmer } from "./Swimmer";

export type ViewName = "face" | "profil" | "dos" | "plongee";

export interface CameraApi {
  view: (v: ViewName) => void;
  zoom: (factor: number) => void;
  reset: () => void;
  setAutoRotate: (on: boolean) => void;
  getState: () => { azimuthDeg: number; polarDeg: number; distance: number };
}

export const CAMERA_TARGET = new THREE.Vector3(0, -0.055, 0);
export const DEFAULT_DISTANCE = 1.02;
const MIN_DISTANCE = 0.38;
const MAX_DISTANCE = 1.45;
const MIN_POLAR = THREE.MathUtils.degToRad(38); // rotation verticale limitée
const MAX_POLAR = THREE.MathUtils.degToRad(92); // la caméra reste au-dessus de l'eau

/** Vue d'ouverture de trois quarts : visage, verres et marquage du bonnet visibles ensemble. */
const HOME_AZIMUTH = 24;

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
        anim.current = { az: THREE.MathUtils.degToRad(HOME_AZIMUTH), polar: THREE.MathUtils.degToRad(VIEWS.face.polar), dist: DEFAULT_DISTANCE };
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

/** Changer la résolution vide le canevas : on redessine aussitôt, sinon le nageur disparaît le temps d'une image. */
function RedrawOnResize() {
  const { gl, scene, camera } = useThree();
  const dpr = useThree((s) => s.viewport.dpr);
  useLayoutEffect(() => gl.render(scene, camera), [dpr, gl, scene, camera]);
  return null;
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
    const goggles = scene.getObjectByName("equip-goggles");
    const strap = goggles ? strapNodes(goggles).find((o) => o.visible) : undefined;
    let strapTriangles = 0;
    strap?.traverseVisible((o) => {
      const g = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null;
      strapTriangles += (g?.index?.count ?? 0) / 3;
    });
    const swimmer = scene.getObjectByName("swimmer");
    let earsFolded = false;
    swimmer?.traverse((o) => {
      if ((o as THREE.Mesh).morphTargetInfluences?.[0] === 1) earsFolded = true;
    });
    w.__AQUA_TRYON__ = {
      ...(w.__AQUA_TRYON__ ?? {}),
      camera: api.current?.getState(),
      equipment: equip,
      visibleStrap: strap?.name ?? null,
      strapTriangles,
      earsFolded,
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

/**
 * Nageur, bonnet et lunettes. Le bonnet affiché est mémorisé ici, dans la scène : la sangle et les
 * oreilles changent ainsi dans la même image que le bonnet.
 */
function DressedSwimmer({ shadows, ...props }: TryOnSceneProps & { shadows: boolean }) {
  // Le nageur et la sangle suivent le bonnet réellement affiché, pas celui en cours de chargement
  const [shownCap, setShownCap] = useState<string | null>(null);
  const capStrap = useRef<string | null>(null);
  if (!props.cap) capStrap.current = null;
  else if (props.cap.url === shownCap) capStrap.current = props.goggles?.capKey ?? null;
  const goggles = useMemo(
    () => (props.goggles ? { ...props.goggles, capKey: capStrap.current } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.goggles, props.cap, shownCap],
  );
  return (
    <>
      <Swimmer
        url={props.swimmerUrl}
        capOn={shownCap !== null}
        animate={!props.reducedMotion}
        shadows={shadows}
        onProgress={props.onSwimmerProgress}
        onReady={props.onSwimmerReady}
        onError={props.onSwimmerError}
      />
      <Equipment
        spec={props.cap}
        onState={(s) => {
          if (s.status === "ready") setShownCap(s.url);
          else if (s.status === "idle") setShownCap(null);
          props.onEquipState?.("cap", s);
        }}
      />
      <Equipment spec={goggles} onState={(s) => props.onEquipState?.("goggles", s)} />
    </>
  );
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

  const shadows = !degraded;

  return (
    <Canvas
      dpr={dpr}
      shadows={shadows ? "soft" : false}
      camera={{ fov: 26, near: 0.05, far: 30, position: [DEFAULT_DISTANCE * Math.sin(THREE.MathUtils.degToRad(HOME_AZIMUTH)), CAMERA_TARGET.y + 0.071, DEFAULT_DISTANCE * Math.cos(THREE.MathUtils.degToRad(HOME_AZIMUTH))] }}
      gl={{ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: false }}
      onCreated={({ gl }) => {
        // « Neutral » conserve les couleurs des articles (norme Khronos pour le commerce en ligne)
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1;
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
      <PoolBackdrop resolution={degraded ? 128 : 512} />
      <directionalLight
        position={SUN}
        intensity={2.5}
        color="#fff1de"
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-0.3}
        shadow-camera-right={0.3}
        shadow-camera-top={0.3}
        shadow-camera-bottom={-0.3}
        shadow-camera-near={0.8}
        shadow-camera-far={2.8}
        shadow-bias={-0.0006}
        shadow-normalBias={0.0016}
        shadow-radius={5}
      />
      <directionalLight position={[-1.3, 0.35, -0.7]} intensity={1.3} color="#a5ecff" />
      {/* Lumière renvoyée par l'eau : diffuse seulement, sans reflet parasite dans les gouttes */}
      <hemisphereLight args={["#eaf7ff", "#4fc3d2", 0.55]} />
      <DressedSwimmer {...props} shadows={shadows} />
      <Water animate={!props.reducedMotion} />
      {props.children}
      <CameraRig ref={apiRef} autoRotate={props.autoRotate} reducedMotion={props.reducedMotion} onInteract={() => props.onInteract?.()} />
      <RedrawOnResize />
      <Telemetry api={apiRef} />
    </Canvas>
  );
});
