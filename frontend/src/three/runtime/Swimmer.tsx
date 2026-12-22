import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { WATER_LEVEL } from "../anchors";
import { SWIMMER_URL, loadGltf } from "./gltfCache";
import { CAUSTICS_URL, sharedTexture } from "./materials";

/** Nom de la cible de morphing qui comprime oreilles et peau sous un bonnet. */
const CAP_MORPH = "sous-bonnet";

/** Remplacement dans un shader de three.js : échoue bruyamment si une mise à jour change la ligne visée. */
function swapOnce(source: string, from: string, to: string) {
  if (!source.includes(from)) throw new Error(`Shader three.js inattendu : « ${from} » introuvable.`);
  return source.replace(from, to);
}

/**
 * Peau : cartes issues du scan (couleur, pores et gouttes, rugosité, occlusion) et diffusion
 * sous-cutanée approchée (la lumière déborde dans l'ombre, surtout en rouge).
 */
function makeSkin(src: THREE.MeshStandardMaterial) {
  const uniforms = {
    uTime: { value: 0 },
    uWater: { value: WATER_LEVEL },
    uCaustics: { value: sharedTexture(CAUSTICS_URL, { repeat: true }) },
  };
  const skin = new THREE.MeshPhysicalMaterial({
    name: "skin",
    map: src.map,
    normalMap: src.normalMap,
    normalScale: new THREE.Vector2(1, 1).multiply(src.normalScale ?? new THREE.Vector2(1, 1)),
    roughnessMap: src.roughnessMap,
    roughness: 1,
    metalness: 0,
    aoMap: src.aoMap,
    aoMapIntensity: 0.85,
    specularIntensity: 0.75,
    envMapIntensity: 0.9,
  });
  skin.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorldP;\nvarying vec3 vWorldN;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWorldN = normalize(mat3(modelMatrix) * objectNormal);");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vWorldP;\nvarying vec3 vWorldN;\nuniform float uTime;\nuniform float uWater;\nuniform sampler2D uCaustics;",
      )
      .replace(
        "#include <lights_physical_pars_fragment>",
        swapOnce(
          THREE.ShaderChunk.lights_physical_pars_fragment,
          "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );",
          `vec3 aquaWrap = vec3( 0.34, 0.13, 0.07 );
          vec3 aquaNL = clamp( ( dot( geometryNormal, directLight.direction ) + aquaWrap ) / ( 1.0 + aquaWrap ), 0.0, 1.0 );
          reflectedLight.directDiffuse += aquaNL * directLight.color * diffuseBRDF * ( 1.0 - F );`,
        ),
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        // Teint : le scan a été étalonné pour le rendu cinéma de Blender ; ici on allège rouge et saturation
        diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) ), diffuseColor.rgb, 0.77 ) * vec3( 1.12, 1.18, 1.22 );`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{
          // Reflets d'eau dansants sous le menton et sur le cou
          float up = clamp( 0.45 - vWorldN.y * 0.9, 0.0, 1.0 ) * smoothstep( 0.02, -0.12, vWorldP.y );
          vec2 cuv = vWorldP.xz * 3.4 + vec2( vWorldP.y * 1.9, uTime * 0.035 );
          float ca = texture2D( uCaustics, cuv ).r * texture2D( uCaustics, cuv * 1.31 - uTime * 0.021 ).r;
          outgoingLight += diffuseColor.rgb * vec3( 0.62, 1.0, 0.98 ) * ca * up * 1.5;
          // Ligne mouillée puis absorption sous la surface
          float dw = uWater - vWorldP.y;
          float line = exp( -pow( ( dw + 0.0035 ) / 0.004, 2.0 ) );
          outgoingLight = mix( outgoingLight, outgoingLight * 0.72 + vec3( 0.05, 0.10, 0.11 ), line * 0.6 );
          if ( dw > 0.0 ) {
            float under = 1.0 - exp( -dw * 26.0 );
            float c2 = texture2D( uCaustics, vWorldP.xz * 5.0 + uTime * 0.03 ).r;
            outgoingLight = mix( outgoingLight * vec3( 0.55, 0.92, 0.95 ) * ( 0.8 + c2 * 0.9 ), vec3( 0.0, 0.36, 0.44 ), under );
          }
        }
        #include <opaque_fragment>`,
      );
  };
  return { skin, uniforms };
}

/** Nageur de référence : chargé une seule fois et gardé en mémoire pendant toute la session cabine. */
export function Swimmer({
  url = SWIMMER_URL,
  capOn,
  animate,
  shadows,
  onProgress,
  onReady,
  onError,
}: {
  url?: string;
  /** Un bonnet est réellement affiché : les oreilles sont comprimées dessous. */
  capOn: boolean;
  animate: boolean;
  shadows: boolean;
  onProgress?: (r: number) => void;
  onReady?: () => void;
  onError?: (e: Error) => void;
}) {
  const [gltf, setGltf] = useState<GLTF | null>(null);
  const cb = useRef({ onProgress, onReady, onError });
  cb.current = { onProgress, onReady, onError };

  useEffect(() => {
    let alive = true;
    loadGltf(url, (r) => cb.current.onProgress?.(r)).then(
      (g) => {
        if (!alive) return;
        setGltf(g);
        cb.current.onReady?.();
      },
      (e: Error) => alive && cb.current.onError?.(e),
    );
    return () => {
      alive = false;
    };
  }, [url]);

  const built = useMemo(() => {
    if (!gltf) return null;
    const root = gltf.scene.clone(true);
    let skin: ReturnType<typeof makeSkin> | null = null;
    const morphs: { mesh: THREE.Mesh; index: number }[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      skin ??= makeSkin(m.material as THREE.MeshStandardMaterial);
      m.material = skin.skin;
      m.castShadow = m.receiveShadow = shadows;
      const index = m.morphTargetDictionary?.[CAP_MORPH];
      if (index !== undefined && m.morphTargetInfluences) {
        m.morphTargetInfluences = [...m.morphTargetInfluences]; // le clone partage sinon le tableau du cache
        morphs.push({ mesh: m, index });
      }
    });
    return { root, skin: skin as ReturnType<typeof makeSkin> | null, morphs };
  }, [gltf, shadows]);

  useEffect(() => () => built?.skin?.skin.dispose(), [built]);

  useFrame((_, dt) => {
    if (!built) return;
    if (animate && built.skin) built.skin.uniforms.uTime.value += Math.min(dt, 0.1);
    for (const { mesh, index } of built.morphs) mesh.morphTargetInfluences![index] = capOn ? 1 : 0;
  });

  if (!built) return null;
  return (
    <group name="swimmer">
      <primitive object={built.root} />
    </group>
  );
}
