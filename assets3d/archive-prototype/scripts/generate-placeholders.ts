/**
 * Pré-calcule les modèles 3D TEMPORAIRES (nageur, 3 lunettes, 3 bonnets) en fichiers GLB.
 * Usage : npm run gen:models   →  public/models/placeholders/*.glb + manifest.json
 *
 * Ces fichiers sont des substituts identifiés (« placeholder ») à remplacer par des modèles
 * commerciaux : voir docs/REMPLACEMENT_MODELES.md.
 */
import * as THREE from "three";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { writeGlb, type GlbMaterial, type GlbNode } from "../src/three/export/glbWriter";
import {
  QUALITY_HIGH,
  buildEarGeometry,
  buildEyeGeometry,
  buildHeadGeometry,
  buildTorsoGeometry,
} from "../src/three/swimmer/buildSwimmer";
import { ANCHORS, EYE_L, EYE_R, SWIMMER_ID } from "../src/three/swimmer/anatomy";
import { CAPS, buildCapGeometry, capLogoPlacement, type CapKey } from "../src/three/equipment/caps";
import { GOGGLES, buildGoggles, type GogglesKey } from "../src/three/equipment/goggles";
import { checkStrap } from "../src/three/clearance";

const OUT = join(process.cwd(), "public/models/placeholders");
mkdirSync(OUT, { recursive: true });

const manifest: Record<string, unknown>[] = [];
const save = (file: string, bytes: Uint8Array, meta: Record<string, unknown>) => {
  writeFileSync(join(OUT, file), bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  manifest.push({ file, bytes: bytes.byteLength, sha256, ...meta });
  console.log(`✔ ${file}  ${(bytes.byteLength / 1024).toFixed(0)} Ko`);
};

const translated = (g: THREE.BufferGeometry, anchor: [number, number, number]) => {
  const c = g.clone();
  c.translate(-anchor[0], -anchor[1], -anchor[2]);
  return c;
};

const LICENSE = "Modèle temporaire généré par AQUA (procédural) — libre d'usage interne, NON destiné à la vente.";

// ---------------------------------------------------------------- Nageur
{
  const t0 = performance.now();
  const head = buildHeadGeometry(QUALITY_HIGH);
  const torso = buildTorsoGeometry(QUALITY_HIGH);
  const skin: GlbMaterial = { name: "skin", color: [1, 1, 1, 1], metallic: 0, roughness: 0.48 };
  const eye: GlbMaterial = { name: "eye", color: [1, 1, 1, 1], metallic: 0, roughness: 0.08 };
  const nodes: GlbNode[] = [
    { name: "head", geometry: head, material: "skin" },
    { name: "torso", geometry: torso, material: "skin" },
    { name: "ear_l", geometry: buildEarGeometry(1), material: "skin" },
    { name: "ear_r", geometry: buildEarGeometry(-1), material: "skin" },
    { name: "eye_l", geometry: buildEyeGeometry(), material: "eye", translation: EYE_L },
    { name: "eye_r", geometry: buildEyeGeometry(), material: "eye", translation: EYE_R },
  ];
  save("swimmer.glb", writeGlb({ nodes, materials: [skin, eye], extras: { aqua: { swimmerId: SWIMMER_ID, anchors: ANCHORS, placeholder: true, license: LICENSE } } }), {
    kind: "swimmer",
    id: SWIMMER_ID,
    placeholder: true,
    triangles: (head.index!.count + torso.index!.count) / 3,
    buildMs: Math.round(performance.now() - t0),
  });
}

// ---------------------------------------------------------------- Bonnets
for (const key of Object.keys(CAPS) as CapKey[]) {
  const g = buildCapGeometry(key);
  const logo = capLogoPlacement(key);
  const plane = new THREE.PlaneGeometry(0.046, 0.017);
  const n = new THREE.Vector3(...logo.normal);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  // Inclinaison du logo le long du bonnet (vers l'arrière, comme sur la maquette)
  const roll = new THREE.Quaternion().setFromAxisAngle(n, -0.45);
  plane.applyQuaternion(roll.multiply(q));
  const p = new THREE.Vector3(...logo.position).addScaledVector(n, 0.0007);
  plane.translate(p.x, p.y, p.z);
  const nodes: GlbNode[] = [
    { name: "shell", geometry: g.shell, material: "shell" },
    { name: "rim", geometry: g.rim, material: "shell" },
    { name: "inner", geometry: g.inner, material: "inner" },
    { name: "logo", geometry: plane, material: "logo" },
  ];
  const file = `${key.replace(":", "-")}.glb`;
  save(
    file,
    writeGlb({
      nodes,
      materials: [
        { name: "shell", color: [0.06, 0.15, 0.34, 1], metallic: 0, roughness: 0.32 },
        { name: "inner", color: [0.05, 0.1, 0.2, 1], metallic: 0, roughness: 0.6 },
        { name: "logo", color: [1, 1, 1, 0.98], metallic: 0, roughness: 0.4 },
      ],
      extras: { aqua: { proceduralKey: key, anchor: "skull", placeholder: true, license: LICENSE } },
    }),
    { kind: "cap", proceduralKey: key, anchor: "skull", placeholder: true },
  );
}

// ---------------------------------------------------------------- Lunettes (une sangle par bonnet)
const capKeys: (CapKey | null)[] = [...(Object.keys(CAPS) as CapKey[]), null];
for (const key of Object.keys(GOGGLES) as GogglesKey[]) {
  const anchor = ANCHORS.eyes as [number, number, number];
  const base = buildGoggles(key, null);
  const nodes: GlbNode[] = [
    { name: "frame", geometry: translated(base.frame, anchor), material: "frame" },
    { name: "bridge", geometry: translated(base.bridge, anchor), material: "frame" },
    { name: "buckles", geometry: translated(base.buckles, anchor), material: "strap" },
    { name: "gasket", geometry: translated(base.gasket, anchor), material: "gasket" },
    { name: "lens", geometry: translated(base.lens, anchor), material: "lens" },
  ];
  const checks: Record<string, unknown> = {};
  for (const cap of capKeys) {
    const parts = cap ? buildGoggles(key, cap) : base;
    const report = checkStrap(key, cap);
    if (!report.ok) throw new Error(`Sangle invalide ${key} × ${cap}: ${report.penetrations} pénétrations`);
    checks[cap ?? "none"] = { minHeadMarginMm: +(report.minHeadMargin * 1000).toFixed(2), minCapMarginMm: report.minCapMargin === null ? null : +(report.minCapMargin * 1000).toFixed(2), penetrations: report.penetrations };
    nodes.push({
      name: `strap__${cap ? cap.replace(":", "-") : "none"}`,
      geometry: translated(parts.strap, anchor),
      material: "strap",
      extras: { aquaStrapFor: cap ?? "none" },
    });
  }
  const file = `${key.replace(":", "-")}.glb`;
  save(
    file,
    writeGlb({
      nodes,
      materials: [
        { name: "frame", color: [0, 0.72, 0.77, 1], metallic: 0, roughness: 0.35 },
        { name: "lens", color: [0.11, 0.17, 0.23, 0.55], metallic: 0.6, roughness: 0.05 },
        { name: "gasket", color: [0.04, 0.07, 0.12, 1], metallic: 0, roughness: 0.6 },
        { name: "strap", color: [0, 0.72, 0.77, 1], metallic: 0, roughness: 0.5 },
      ],
      extras: { aqua: { proceduralKey: key, anchor: "eyes", placeholder: true, license: LICENSE, strapVariants: true } },
    }),
    { kind: "goggles", proceduralKey: key, anchor: "eyes", placeholder: true, strapChecks: checks },
  );
}

writeFileSync(join(OUT, "manifest.json"), JSON.stringify({ generatedAt: new Date().toISOString(), placeholder: true, license: LICENSE, files: manifest }, null, 2));
console.log("Manifest écrit.");
