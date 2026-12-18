import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { ADMIN, waitEquipment } from "./helpers";

test("R06 — import invalide refusé, GLB valide importé, ajusté, enregistré, publié et vu par le client", async ({ page }) => {
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/faux.glb", "ceci n'est pas un glb");
  await page.goto("/connexion?suite=/admin/studio");
  await page.fill("#email", ADMIN.email);
  await page.fill("#password", ADMIN.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL((u) => u.pathname === "/admin/studio");
  // Modèle « Racer Miroir »
  const models = await (await page.request.get("/api/admin/models")).json();
  const racer = models.find((m: { proceduralKey: string }) => m.proceduralKey === "goggles:racer");
  await page.goto(`/admin/studio/${racer.id}`);

  // 1. Fichier invalide
  await page.setInputFiles("[data-testid=glb-file]", "test-results/faux.glb");
  await page.fill("textarea[name=license]", "Test de recette");
  await page.getByRole("button", { name: /Importer/ }).click();
  await expect(page.getByTestId("upload-report")).toContainText("refusé");

  // 2. GLB valide (le modèle temporaire lui-même, fichier autonome)
  writeFileSync("test-results/racer.glb", readFileSync("public/models/placeholders/goggles-racer.glb"));
  await page.setInputFiles("[data-testid=glb-file]", "test-results/racer.glb");
  await page.fill("textarea[name=license]", "Recette R06 — fichier temporaire AQUA");
  await page.getByRole("button", { name: /Importer/ }).click();
  await expect(page.getByTestId("upload-report")).toContainText("accepté");

  // 3. Ajuster (+1,5 mm en Y), enregistrer, publier
  await page.fill("[data-testid=pos-y]", "1.5");
  await page.getByTestId("save-settings").click();
  await expect(page.getByText(/enregistrée/)).toBeVisible();
  await page.getByTestId("analyze").click();
  await expect(page.getByTestId("analyze-result")).toBeVisible();
  await page.getByTestId("publish").click();
  await expect(page.getByText(/publiée : la cabine/)).toBeVisible();

  // 4. Le client voit exactement la configuration enregistrée
  const cat = await (await page.request.get("/api/tryon/catalog")).json();
  const item = cat.goggles.find((g: { modelId: number }) => g.modelId === racer.id);
  expect(item.version.kind).toBe("glb");
  expect(item.version.settings.position[1]).toBeCloseTo(0.0015, 6);
  const file = await page.request.get(item.version.fileUrl);
  expect(file.status()).toBe(200);
  await page.goto("/cabine");
  await page.getByTestId("pick-lunettes-racer-miroir").click();
  await waitEquipment(page, item.version.fileUrl, "/models/placeholders/cap-hydro.glb");

  // 5. Restaurer la version procédurale précédente : ses réglages reviennent
  const detail = await (await page.request.get(`/api/admin/models/${racer.id}`)).json();
  const previous = detail.versions.find((v: { status: string; kind: string }) => v.status === "archived" && v.kind === "procedural");
  await page.goto(`/admin/studio/${racer.id}`);
  await page.getByTestId(`version-${previous.version}`).click();
  await page.getByTestId("restore").click();
  await expect(page.getByText(/restaurée avec ses réglages/)).toBeVisible();
  const cat2 = await (await page.request.get("/api/tryon/catalog")).json();
  const item2 = cat2.goggles.find((g: { modelId: number }) => g.modelId === racer.id);
  expect(item2.version.id).toBe(previous.id);
  expect(item2.version.settings).toEqual(previous.settings);
});
