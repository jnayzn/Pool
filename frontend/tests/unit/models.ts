/** Charge les GLB livrés (public/models/aqua) dans three.js, sans navigateur ni textures. */
import { NodeIO, type Node as GltfNode } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dequantize } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import * as THREE from "three";

export async function loadModel(name: string): Promise<THREE.Group> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(`public/models/aqua/${name}.glb`);
  await doc.transform(dequantize());
  const convert = (n: GltfNode): THREE.Object3D => {
    const o = new THREE.Group();
    o.name = n.getName();
    o.position.fromArray(n.getTranslation());
    o.quaternion.fromArray(n.getRotation());
    o.scale.fromArray(n.getScale());
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(Float32Array.from(p.getAttribute("POSITION")!.getArray()!), 3));
      g.setIndex(Array.from(p.getIndices()!.getArray()!));
      const targets = p.listTargets();
      if (targets.length) {
        g.morphAttributes.position = targets.map((t) => new THREE.Float32BufferAttribute(Float32Array.from(t.getAttribute("POSITION")!.getArray()!), 3));
        g.morphTargetsRelative = true;
      }
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name: p.getMaterial()?.getName() }));
      m.name = o.name;
      if (targets.length) m.morphTargetInfluences = targets.map(() => 0);
      o.add(m);
    }
    for (const c of n.listChildren()) o.add(convert(c));
    return o;
  };
  const root = new THREE.Group();
  for (const n of doc.getRoot().listScenes()[0]!.listChildren()) root.add(convert(n));
  root.updateMatrixWorld(true);
  return root;
}
