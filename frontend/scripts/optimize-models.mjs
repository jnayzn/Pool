/**
 * Optimise les GLB bruts produits par l'atelier Blender (assets3d/.cache/raw) pour le web :
 * soudure, simplification à moins de 0,1 mm (équipements), compression meshopt, textures WebP. Écrit public/models/aqua/*.glb et manifest.json.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, simplify, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const RAW = join(here, "../../assets3d/.cache/raw");
const OUT = join(here, "../public/models/aqua");
mkdirSync(OUT, { recursive: true });
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

const files = [];
for (const file of readdirSync(RAW).filter((f) => f.endsWith(".glb")).sort()) {
  const doc = await io.read(join(RAW, file));
  const root = doc.getRoot();
  for (const m of root.listMaterials()) {
    m.setName(m.getName().replace(/\.\d+$/, ""));
    // l'atelier range l'occlusion dans le canal rouge de la carte de rugosité
    if (m.getName() === "skin" && m.getMetallicRoughnessTexture()) m.setOcclusionTexture(m.getMetallicRoughnessTexture());
    m.setMetallicFactor(m.getMetallicRoughnessTexture() ? 0 : m.getMetallicFactor());
    if (m.getName() === "logo") m.setAlphaMode("BLEND");
  }
  // une couture UV par défaut (0,0) est inutile sur les pièces sans texture
  const lycra = file.includes("lycra");
  await doc.transform(
    dedup(),
    weld(),
    prune({ keepAttributes: false }),
    // Le nageur garde tous ses sommets (cible de déformation « sous-bonnet »)
    ...(file === "swimmer.glb" ? [] : [simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.0003, lockBorder: true })]),
    textureCompress({ encoder: sharp, targetFormat: "webp", slots: /baseColor/, quality: 84 }),
    textureCompress({ encoder: sharp, targetFormat: "webp", slots: /normal/, quality: lycra ? 60 : 82, resize: lycra ? [1024, 1024] : undefined }),
    textureCompress({ encoder: sharp, targetFormat: "webp", slots: /metallic|occlusion/, quality: 78 }),
    meshopt({ encoder: MeshoptEncoder, level: "high", quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }),
  );
  const bin = await io.writeBinary(doc);
  writeFileSync(join(OUT, file), bin);
  let triangles = 0;
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) triangles += (p.getIndices()?.getCount() ?? 0) / 3;
  files.push({
    file,
    bytes: bin.byteLength,
    sha256: createHash("sha256").update(readFileSync(join(OUT, file))).digest("hex"),
    triangles,
    nodes: root.listNodes().map((n) => n.getName()),
    materials: root.listMaterials().map((m) => m.getName()),
  });
  console.log(file.padEnd(22), `${Math.round(bin.byteLength / 1024)} Ko`, `${triangles} triangles`, root.listMaterials().map((m) => m.getName()).join(","));
}
writeFileSync(
  join(OUT, "manifest.json"),
  JSON.stringify(
    {
      source: "assets3d (Blender), voir docs/REMPLACEMENT_MODELES.md",
      licences: {
        "swimmer.glb": "Dérivé de « Infinite, 3D Head Scan » de Lee Perry-Smith (Infinite-Realities / Triplegangers), CC BY 3.0. Modifié : teinte, relief, proportions.",
        "*": "Modèles d'équipement AQUA, propriété du projet.",
      },
      files,
    },
    null,
    2,
  ),
);
