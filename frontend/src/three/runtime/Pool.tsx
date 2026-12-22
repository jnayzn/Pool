import { Environment, Lightformer } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { WATER_LEVEL } from "../anchors";
import { CAUSTICS_URL, POOL_URL, WAVES_URL, sharedTexture } from "./materials";

/** Direction du soleil, alignée sur le panorama du bassin. */
export const SUN: [number, number, number] = [0.95, 1.05, 1.15];

function useLoaded(t: THREE.Texture) {
  const [ok, setOk] = useState(Boolean((t.image as HTMLImageElement | undefined)?.width));
  useEffect(() => {
    if (ok) return;
    const id = window.setInterval(() => {
      if ((t.image as HTMLImageElement | undefined)?.width) {
        window.clearInterval(id);
        setOk(true);
      }
    }, 60);
    return () => window.clearInterval(id);
  }, [t, ok]);
  return ok;
}

/** Panorama du bassin (rendu Blender) : fond visible et source des reflets. */
export function PoolBackdrop({ resolution }: { resolution: number }) {
  const map = sharedTexture(POOL_URL, { srgb: true, equirect: true });
  const loaded = useLoaded(map);
  const geometry = useMemo(() => {
    const g = new THREE.SphereGeometry(9, 64, 32);
    g.scale(-1, 1, 1); // vue de l'intérieur, sans image inversée
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  // Le panorama Blender regarde vers le bâtiment (−Z) en son centre
  const rotation: [number, number, number] = [0, -Math.PI / 2, 0];
  return (
    <>
      <mesh name="backdrop" geometry={geometry} rotation={rotation} renderOrder={-2}>
        <meshBasicMaterial key={String(loaded)} map={loaded ? map : null} color={loaded ? "#ffffff" : "#8fcbdc"} toneMapped={false} depthWrite={false} />
      </mesh>
      <Environment key={loaded ? "bassin" : "attente"} resolution={resolution} frames={1}>
        <mesh geometry={geometry} rotation={rotation}>
          <meshBasicMaterial map={loaded ? map : null} color={loaded ? "#ffffff" : "#8fcbdc"} toneMapped={false} />
        </mesh>
        {/* Le panorama n'est pas HDR : soleil et bandeaux lumineux redonnent des reflets francs */}
        <Lightformer form="circle" intensity={26} color="#fff3df" position={[5, 5.4, 6]} scale={1.1} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={3.2} color="#ffffff" position={[-3.5, 4, 3]} scale={[3.4, 1.3, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={2.4} color="#dff8ff" position={[0, 3.2, -5]} scale={[4.5, 0.9, 1]} target={[0, 0, 0]} />
      </Environment>
    </>
  );
}

/** Surface de l'eau autour des épaules : réfraction du fond, reflets du ciel, ondes au contact du corps. */
export function Water({ animate }: { animate: boolean }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uWaves: { value: sharedTexture(WAVES_URL, { repeat: true }) },
          uCaustics: { value: sharedTexture(CAUSTICS_URL, { repeat: true }) },
          uPool: { value: sharedTexture(POOL_URL, { srgb: true, equirect: true }) },
          uSun: { value: new THREE.Vector3(...SUN).normalize() },
        },
        vertexShader: /* glsl */ `
          varying vec3 vP;
          void main() {
            vP = (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vP;
          uniform float uTime;
          uniform sampler2D uWaves;
          uniform sampler2D uCaustics;
          uniform sampler2D uPool;
          uniform vec3 uSun;
          const float PI = 3.14159265;
          vec3 pool(vec3 d) {
            vec2 uv = vec2(0.5 + atan(d.x, -d.z) / (2.0 * PI), 0.5 + asin(clamp(d.y, -1.0, 1.0)) / PI);
            return texture2D(uPool, uv).rgb;
          }
          void main() {
            float r = length(vP.xz);
            vec2 p = vP.xz;
            vec3 a = texture2D(uWaves, p * 0.85 + uTime * vec2(0.012, 0.017)).xyz * 2.0 - 1.0;
            vec3 b = texture2D(uWaves, p * 2.3 - uTime * vec2(0.021, 0.013)).xyz * 2.0 - 1.0;
            vec2 slope = a.xy * 0.30 + b.xy * 0.11;
            // Ondes concentriques au contact des épaules (ellipse approchant le buste)
            vec2 e = (p - vec2(0.0, -0.025)) / vec2(0.165, 0.085);
            float d = (length(e) - 1.0) * 0.15;
            vec2 dir = normalize((p - vec2(0.0, -0.025)) / vec2(0.0272, 0.0072) + 1e-5);
            slope += dir * cos(d * 210.0 - uTime * 3.2) * 0.17 * exp(-max(d, 0.0) * 15.0);
            vec3 n = normalize(vec3(-slope.x * 0.46, 1.0, -slope.y * 0.46));
            vec3 v = normalize(cameraPosition - vP);
            float f = 0.02 + 0.98 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
            vec3 refl = reflect(-v, n);
            refl.y = abs(refl.y);
            vec3 sky = pool(refl);
            // Fond du bassin à 1,6 m : couleur, carrelage et caustiques vus à travers les vagues
            vec3 t = refract(-v, n, 0.75);
            vec2 g = vP.xz + t.xz / max(-t.y, 0.2) * 1.1;
            float ca = texture2D(uCaustics, g * 0.75 + uTime * 0.012).r * 0.65 + texture2D(uCaustics, g * 0.52 - uTime * 0.009).r * 0.5;
            vec2 cell = abs(fract(g / 0.30) - 0.5);
            float joint = smoothstep(0.482, 0.496, max(cell.x, cell.y));
            vec3 deep = mix(vec3(0.02, 0.60, 0.68), vec3(0.01, 0.46, 0.55), joint * 0.55);
            vec3 col = deep + vec3(0.40, 0.62, 0.58) * ca * 0.72;
            col = mix(col, sky, clamp(f * 1.15, 0.0, 1.0));
            float glint = pow(max(dot(reflect(-v, normalize(vec3(-slope.x * 1.5, 1.0, -slope.y * 1.5))), uSun), 0.0), 340.0);
            col += vec3(1.0, 0.96, 0.86) * glint * 1.6;
            // Le disque se fond dans le panorama ; quasi opaque près du corps pour masquer la coupe du buste
            float fade = 1.0 - smoothstep(0.55, 1.9, r);
            gl_FragColor = vec4(col, fade * 0.95);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((_, dt) => {
    if (animate) material.uniforms.uTime.value += Math.min(dt, 0.1);
  });
  return (
    <mesh name="water" position={[0, WATER_LEVEL, 0]} rotation-x={-Math.PI / 2} material={material} renderOrder={5}>
      <circleGeometry args={[2, 64]} />
    </mesh>
  );
}
