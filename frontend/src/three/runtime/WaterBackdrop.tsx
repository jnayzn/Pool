import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";

/**
 * Environnement aquatique : sphère de fond avec caustiques animées (shader).
 * C'est un décor : le nageur et les équipements restent de vrais objets 3D au centre.
 */
export function WaterBackdrop({ animate = true }: { animate?: boolean }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vDir;
          uniform float uTime;
          // Caustiques par interférences de sinus (bon marché, sans texture)
          float caustic(vec2 uv, float t) {
            vec2 p = uv * 6.0;
            float c = 0.0;
            for (int i = 0; i < 4; i++) {
              float fi = float(i);
              p += vec2(sin(p.y * 1.3 + t * 0.7 + fi), cos(p.x * 1.1 - t * 0.6 + fi * 1.7)) * 0.55;
              c += abs(sin(p.x + p.y + t * 0.3));
            }
            c = 1.0 - c / 4.0;
            return pow(clamp(c, 0.0, 1.0), 5.0);
          }
          void main() {
            vec3 d = normalize(vDir);
            float u = atan(d.x, d.z);
            vec2 uv = vec2(u * 1.2, d.y * 2.2);
            vec3 deep = vec3(0.0, 0.32, 0.62);
            vec3 mid = vec3(0.0, 0.6, 0.86);
            vec3 light = vec3(0.55, 0.92, 1.0);
            float g = smoothstep(-0.6, 0.8, d.y);
            vec3 col = mix(deep, mid, g);
            float c = caustic(uv, uTime) + 0.6 * caustic(uv * 1.7 + 3.1, uTime * 1.3);
            col += light * c * 0.55;
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useFrame((_, dt) => {
    if (animate) material.uniforms.uTime.value += dt * 0.6;
  });
  return (
    <mesh name="backdrop" material={material} renderOrder={-1}>
      <sphereGeometry args={[8, 48, 24]} />
    </mesh>
  );
}
