import { expect, test } from "@playwright/test";
import { telemetry, waitEquipment } from "./helpers";

const G = (k: string) => `/models/aqua/goggles-${k}.glb`;
const C = (k: string) => `/models/aqua/cap-${k}.glb`;

test.describe("Cabine 3D", () => {
  test("R01 — depuis la fiche, rotation à la souris, zoom et remise à zéro", async ({ page }) => {
    await page.goto("/produit/lunettes-aero-pro");
    await page.getByTestId("open-cabin").click();
    await expect(page).toHaveURL(/\/cabine\?lunettes=/);
    await waitEquipment(page, G("aero"), C("hydro"));
    const canvas = page.locator("canvas").first();
    const box = (await canvas.boundingBox())!;
    const before = (await telemetry(page)).camera!;
    // Tour complet par glissements successifs
    for (let i = 0; i < 4; i++) {
      await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 8 });
      await page.mouse.up();
    }
    await expect.poll(async () => Math.abs((await telemetry(page)).camera!.azimuthDeg - before.azimuthDeg)).toBeGreaterThan(5);
    // Vue arrière : contrôle de la sangle
    await page.click("[data-view=dos]");
    await expect.poll(async () => (await telemetry(page)).camera!.azimuthDeg).toBeGreaterThan(170);
    await expect.poll(async () => (await telemetry(page)).camera!.azimuthDeg).toBeLessThan(190);
    const back = await telemetry(page);
    expect(back.visibleStrap).toBe("strap__cap-hydro");
    expect(back.strapTriangles).toBeGreaterThan(1000);
    await page.screenshot({ path: "test-results/r01-dos.png" });
    // Zoom par boutons puis réinitialisation
    const d0 = (await telemetry(page)).camera!.distance;
    await page.getByRole("button", { name: "Zoomer", exact: true }).click();
    await expect.poll(async () => (await telemetry(page)).camera!.distance).toBeLessThan(d0 - 0.05);
    await page.getByRole("button", { name: "Réinitialiser la vue" }).click();
    await expect.poll(async () => {
      const c = (await telemetry(page)).camera!;
      return Math.abs(c.azimuthDeg - before.azimuthDeg) < 2 && Math.abs(c.distance - before.distance) < 0.02;
    }).toBe(true);
  });

  test("R02 — neuf combinaisons, sangle adaptée, caméra et autre équipement conservés", async ({ page }) => {
    await page.goto("/cabine");
    await waitEquipment(page, G("aero"), C("hydro"));
    await page.click("[data-view=profil]");
    await expect.poll(async () => Math.round((await telemetry(page)).camera!.azimuthDeg)).toBe(90);
    const goggles = [["lunettes-aero-pro", "aero"], ["lunettes-vision-classic", "classic"], ["lunettes-racer-miroir", "racer"]];
    const caps = [["bonnet-hydro", "hydro"], ["bonnet-dome-pro", "dome"], ["bonnet-confort-lycra", "lycra"]];
    for (const [gs, gk] of goggles) {
      await page.getByTestId(`pick-${gs}`).click();
      for (const [cs, ck] of caps) {
        await page.getByTestId(`pick-${cs}`).click();
        await waitEquipment(page, G(gk), C(ck));
        const t = await telemetry(page);
        expect(t.visibleStrap, `${gk} × ${ck}`).toBe(`strap__cap-${ck}`);
        expect(t.strapTriangles, `${gk} × ${ck}`).toBeGreaterThan(1000);
        expect(t.earsFolded).toBe(true);
        // La caméra n'a pas bougé lors du changement d'équipement
        expect(Math.round(t.camera!.azimuthDeg)).toBe(90);
        await page.screenshot({ path: `test-results/r02-${gk}-${ck}.png` });
      }
    }
    // Retirer le bonnet conserve les lunettes ; la sangle « sans bonnet » est utilisée
    await page.getByTestId("remove-cap").click();
    await waitEquipment(page, G("racer"), null);
    const bare = await telemetry(page);
    expect(bare.visibleStrap).toBe("strap__none");
    expect(bare.strapTriangles).toBeGreaterThan(1000);
    expect(bare.earsFolded).toBe(false);
  });

  test("R03 — réseau lent : seule la dernière sélection apparaît ; fichier absent : retour à la sélection valide", async ({ page }) => {
    await page.goto("/cabine");
    await waitEquipment(page, G("aero"), C("hydro"));
    await page.route("**/goggles-*.glb", async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      await route.continue();
    });
    await page.getByTestId("pick-lunettes-vision-classic").click();
    await page.getByTestId("pick-lunettes-racer-miroir").click();
    await page.getByTestId("pick-lunettes-aero-pro").click();
    await page.getByTestId("pick-lunettes-racer-miroir").click();
    await waitEquipment(page, G("racer"), C("hydro"));
    await page.waitForTimeout(4000);
    expect((await telemetry(page)).equipment!.goggles).toBe(G("racer"));
    await page.unroute("**/goggles-*.glb");

    // Fichier absent : le bonnet Dôme échoue, la sélection précédente (Hydro) reste affichée et l'achat reste possible
    await page.route("**/cap-dome.glb", (route) => route.fulfill({ status: 404, body: "absent" }));
    await page.getByTestId("pick-bonnet-dome-pro").click();
    await expect(page.getByRole("alert")).toContainText("n'a pas pu être chargé");
    await expect(page.getByTestId("label-cap")).toContainText("Hydro");
    expect((await telemetry(page)).equipment!.cap).toBe(C("hydro"));
    await expect(page.getByTestId("add-set-to-cart")).toBeEnabled();
  });

  test("WebGL indisponible : galerie de secours, prix et achat conservés", async ({ page }) => {
    await page.goto("/cabine?no3d=1");
    await expect(page.getByTestId("tryon-fallback")).toBeVisible();
    await expect(page.getByTestId("fallback-gallery").locator("img")).toHaveCount(2);
    await expect(page.getByTestId("tryon-total")).toHaveText(/124/);
    await page.getByTestId("add-set-to-cart").click();
    await expect(page.getByTestId("cart-count")).toHaveText("2");
  });

  test("Mobile : choix sous le nageur, zoom tactile @mobile", async ({ page }) => {
    await page.goto("/cabine");
    await waitEquipment(page, G("aero"), C("hydro"));
    const viewer = await page.getByTestId("tryon-viewer").boundingBox();
    const picker = await page.getByTestId("slot-goggles").boundingBox();
    expect(picker!.y).toBeGreaterThan(viewer!.y + viewer!.height - 1);
    await page.screenshot({ path: "test-results/mobile-cabine.png" });
    // Pincement simulé par deux pointeurs tactiles (CDP)
    const cdp = await page.context().newCDPSession(page);
    const cx = viewer!.x + viewer!.width / 2;
    const cy = viewer!.y + viewer!.height / 2;
    const d0 = (await telemetry(page)).camera!.distance;
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", dx: number) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: cx - dx, y: cy, id: 1 }, { x: cx + dx, y: cy, id: 2 }] });
    await touch("touchStart", 30);
    for (let dx = 40; dx <= 140; dx += 20) await touch("touchMove", dx);
    await touch("touchEnd", 0);
    await expect.poll(async () => (await telemetry(page)).camera!.distance).toBeLessThan(d0 - 0.05);
  });
});

test("La vue 3D reste entière quand le bandeau du site la recouvre en partie", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 810 });
  await page.goto("/produit/lunettes-aero-pro");
  await page.getByTestId("show-3d").click();
  await expect.poll(async () => (await telemetry(page)).equipment?.goggles ?? null).not.toBeNull();
  await page.evaluate(() => window.scrollTo(0, 225));
  await page.waitForTimeout(800);
  const box = (await page.getByTestId("tryon-viewer").boundingBox())!;
  expect(box.y).toBeLessThan(73);
  // Colonne de pixels au bas de la vue : de l'eau animée, pas le fond uni du cadre
  // (capture de l'écran entier : une capture partielle ferait redessiner la vue et masquerait le défaut)
  const png = await page.screenshot();
  const colors = await page.evaluate(async ([b64, x, y]) => {
    const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(im.width, im.height).getContext("2d")!;
    c.drawImage(im, 0, 0);
    const d = c.getImageData(x, y, 1, 40).data;
    return new Set(Array.from({ length: 40 }, (_, i) => d.slice(i * 4, i * 4 + 3).join())).size;
  }, [png.toString("base64"), Math.round(box.x + box.width * 0.85), Math.round(box.y + box.height - 45)] as const);
  expect(colors).toBeGreaterThan(5);
});
