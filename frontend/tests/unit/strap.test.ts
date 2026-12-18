import { describe, expect, it } from "vitest";
import { checkStrap } from "@/three/clearance";
import type { CapKey } from "@/three/equipment/caps";
import type { GogglesKey } from "@/three/equipment/goggles";

const GOGGLES: GogglesKey[] = ["goggles:aero", "goggles:classic", "goggles:racer"];
const CAPS: (CapKey | null)[] = ["cap:hydro", "cap:dome", "cap:lycra", null];

describe("R02 — la sangle ne traverse ni la tête ni le bonnet (9 combinaisons + sans bonnet)", () => {
  for (const g of GOGGLES) {
    for (const c of CAPS) {
      it(`${g} × ${c ?? "sans bonnet"}`, () => {
        const r = checkStrap(g, c);
        // Rapport lisible dans la sortie des tests
        console.info(
          `${g} × ${c ?? "aucun"} : ${r.samples} pts, marge tête min ${(r.minHeadMargin * 1000).toFixed(2)} mm, ` +
            `marge bonnet min ${r.minCapMargin === null ? "—" : (r.minCapMargin * 1000).toFixed(2) + " mm"}, ` +
            `hauteur arrière ${(r.backHeight * 1000).toFixed(1)} mm, pénétrations ${r.penetrations}`,
        );
        expect(r.penetrations).toBe(0);
        expect(r.minHeadMargin).toBeGreaterThan(0);
        if (c) expect(r.minCapMargin!).toBeGreaterThan(0);
        // La sangle passe bien à l'arrière du crâne, au-dessus du niveau des yeux
        expect(r.backHeight).toBeGreaterThan(0.012);
      });
    }
  }
});
