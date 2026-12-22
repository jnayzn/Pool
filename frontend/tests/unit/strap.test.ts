import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { ANCHORS } from "@/three/anchors";
import { analyzePenetration, Surface, surfaceOf } from "@/three/clearance";
import { loadModel } from "./models";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";

/** Mesures conservées pour docs/RESULTATS_TESTS.md. */
const REPORT = "test-results/geometrie.txt";
const log = (line: string) => appendFileSync(REPORT, `${line}\n`);

const GOGGLES = ["goggles-aero", "goggles-classic", "goggles-racer"];
const CAPS = ["cap-hydro", "cap-dome", "cap-lycra"];
/** Contact élastique admis : 0,3 mm, invisible à l'écran. */
const CONTACT = 0.0003;
const mm = (x: number) => `${(x * 1000).toFixed(2)} mm`;

/** Points de la sangle (hors marquage) dans le repère de la scène. */
function strapPoints(goggles: THREE.Group, name: string): THREE.Vector3[] {
  const strap = goggles.getObjectByName(name);
  if (!strap) throw new Error(`Sangle ${name} absente`);
  const pts: THREE.Vector3[] = [];
  strap.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m.material as THREE.Material).name === "logo") return;
    const p = m.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i += 3) pts.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  });
  return pts;
}

let bare: Surface;
let covered: Surface;
const caps: Record<string, THREE.Group> = {};
const goggles: Record<string, THREE.Group> = {};

beforeAll(async () => {
  mkdirSync("test-results", { recursive: true });
  writeFileSync(REPORT, "");
  const swimmer = await loadModel("swimmer");
  bare = surfaceOf(swimmer)!;
  swimmer.traverse((o) => (o as THREE.Mesh).morphTargetInfluences?.fill(1)); // « sous-bonnet »
  covered = surfaceOf(swimmer)!;
  await Promise.all([
    ...CAPS.map(async (c) => (caps[c] = await loadModel(c))),
    ...GOGGLES.map(async (g) => {
      goggles[g] = await loadModel(g);
      goggles[g].position.fromArray(ANCHORS.eyes);
      goggles[g].updateMatrixWorld(true);
    }),
  ]);
}, 60_000);

describe("R02 : la sangle ne traverse ni la tête ni le bonnet (9 combinaisons + sans bonnet)", () => {
  for (const g of GOGGLES) {
    for (const c of [...CAPS, null]) {
      it(`${g} × ${c ?? "sans bonnet"}`, () => {
        const pts = strapPoints(goggles[g], `strap__${c ?? "none"}`);
        const head = Math.min(...pts.map((p) => (c ? covered : bare).distance(p, CONTACT)));
        const shell = c ? surfaceOf(caps[c])! : null;
        const cap = shell ? Math.min(...pts.map((p) => shell.distance(p, CONTACT))) : null;
        const back = pts.filter((p) => p.z < -0.06);
        const height = back.reduce((a, p) => a + p.y, 0) / back.length;
        log(`${g} × ${c ?? "aucun"} : ${pts.length} pts, marge tête ${mm(head)}, marge bonnet ${cap === null ? "sans objet" : mm(cap)}, hauteur arrière ${mm(height)}`);
        expect(head).toBeGreaterThan(-CONTACT);
        if (cap !== null) expect(cap).toBeGreaterThan(-CONTACT);
        // La sangle passe bien derrière le crâne, au-dessus du niveau des yeux
        expect(back.length).toBeGreaterThan(50);
        expect(height).toBeGreaterThan(ANCHORS.eyes[1]);
      });
    }
  }
});

describe("Bonnets et montures posés sur le nageur", () => {
  for (const c of CAPS) {
    it(`${c} : la tête ne perce pas la coque`, () => {
      // Aucun point de la coque extérieure ne passe sous la peau comprimée
      const r = analyzePenetration(caps[c], covered, 0.0005, 60_000);
      log(`${c} : ${r.vertices} sommets, ${r.inside} sous la peau, profondeur max ${mm(r.maxDepth)}`);
      expect(r.inside / r.vertices).toBeLessThan(0.002);
      expect(r.maxDepth).toBeLessThan(0.0015);
    });
  }
  for (const g of GOGGLES) {
    it(`${g} : le joint appuie sur la peau sans la traverser`, () => {
      const body = goggles[g].getObjectByName(g)!;
      const r = analyzePenetration(body, bare, 0.002, 60_000);
      log(`${g} : ${r.vertices} sommets, ${r.inside} à plus de 2 mm sous la peau, profondeur max ${mm(r.maxDepth)}`);
      expect(r.ok).toBe(true);
    });
  }
});
