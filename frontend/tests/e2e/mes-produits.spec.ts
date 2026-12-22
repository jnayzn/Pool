/// <reference lib="dom" />
import { expect, test, type Page } from "@playwright/test";
import { ADMIN } from "./helpers";

test.use({ actionTimeout: 15_000 });
test.setTimeout(100_000);

/**
 * Le commerçant ajoute son propre article, entièrement depuis l'administration, puis un client l'achète.
 * L'article créé est archivé à la fin : la boutique de démonstration retrouve son état.
 */

/** Photo de téléphone : 2400 × 1800, couchée, à redresser d'un quart de tour (orientation EXIF 6). */
async function phonePhoto(page: Page, colour: string): Promise<Buffer> {
  const data = await page.evaluate(async (c) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 2400, height: 1800 });
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#eef3f6";
    g.fillRect(0, 0, 2400, 1800);
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(1200, 900, 700, 420, 0, 0, Math.PI * 2);
    g.fill();
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
  }, colour);
  const jpeg = Buffer.from(data, "base64");
  const tiff = Buffer.from("4d4d002a00000008" + "0001" + "0112000300000001" + "00060000" + "00000000", "hex");
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

test("Mes produits — créer un article avec ses photos, le vendre, le retirer", async ({ page }) => {
  const id = Date.now().toString(36).toUpperCase();
  const name = `Lunettes Essai ${id}`;
  const slug = `lunettes-essai-${id.toLowerCase()}`;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/connexion?suite=/admin/marques");
  await page.fill("#email", ADMIN.email);
  await page.fill("#password", ADMIN.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL((u) => u.pathname === "/admin/marques");
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Nom").fill(`Marque ${id}`);
  await page.getByRole("dialog").locator("button[type=submit]").click();
  await expect(page.getByText(`Marque ${id}`).first()).toBeVisible();

  await page.goto("/admin/produits/nouveau");
  await page.getByLabel(/^Nom/).fill(name);
  await page.getByLabel(/^Catégorie/).selectOption({ label: "Lunettes" });
  await page.getByLabel(/^Marque/).selectOption({ label: `Marque ${id}` });
  await page.getByLabel(/^Description courte/).fill("Article ajouté par le commerçant.");
  await page.getByLabel("Emplacement d'essayage").selectOption("goggles");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await page.waitForURL(/\/admin\/produits\/\d+$/);

  const variant = page.getByRole("form", { name: "Nouvelle variante" });
  await page.getByRole("button", { name: "Ajouter une variante" }).click();
  await variant.getByLabel(/^SKU/).fill(`MOI-${id}-BLE`);
  await variant.getByLabel(/^Couleur/).fill("Bleu");
  await variant.getByLabel(/^Prix \(DT\)/).fill("59,500");
  await variant.getByLabel(/^Modèle 3D/).selectOption({ index: 1 });
  await variant.getByLabel(/^Stock initial/).fill("5");
  await variant.locator("button[type=submit]").click();
  await expect(page.getByRole("form", { name: `Variante MOI-${id}-BLE` })).toBeVisible();

  // Dupliquer : la couleur, le prix et le modèle 3D sont repris
  await page.getByRole("button", { name: "Dupliquer" }).click();
  await expect(variant.getByLabel(/^Prix \(DT\)/)).toHaveValue(/59,5/);
  await variant.getByLabel(/^SKU/).fill(`MOI-${id}-ROU`);
  await variant.getByLabel(/^Couleur/).fill("Rouge");
  await variant.locator("button[type=submit]").click();
  await expect(page.getByRole("form", { name: `Variante MOI-${id}-ROU` })).toBeVisible();

  // Deux photos d'un coup, plus un fichier refusé avec une explication
  await page.getByLabel("Fichiers photo").setInputFiles([
    { name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: await phonePhoto(page, "#1455c8") },
    { name: "IMG_0002.jpg", mimeType: "image/jpeg", buffer: await phonePhoto(page, "#c81e3a") },
    { name: "notice.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") },
  ]);
  const photos = page.getByTestId("product-images").locator("li");
  await expect(photos).toHaveCount(2);
  await expect(page.getByText(/notice\.pdf : format refusé/)).toBeVisible();
  const size = await photos.first().locator("img").evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  expect(size).toEqual([1200, 1600]); // redressée et réduite
  const second = await photos.nth(1).locator("img").getAttribute("src");
  await page.getByRole("button", { name: "Avancer la photo 2" }).click();
  await expect(photos.first().locator("img")).toHaveAttribute("src", second!);

  await page.getByRole("checkbox", { name: /Prêt pour la cabine/ }).check();
  await page.getByRole("button", { name: "Mettre en vente" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Publier" }).click();
  await expect(page.getByRole("link", { name: "Voir la fiche publique" })).toBeVisible();

  // Côté client : accueil, boutique, cabine, puis panier
  await page.goto("/");
  await expect(page.getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
  await page.goto("/boutique/lunettes?sort=nouveautes");
  await expect(page.getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
  const catalog = await (await page.request.get("/api/tryon/catalog")).json();
  expect(catalog.goggles.map((g: { productSlug: string }) => g.productSlug)).toContain(slug);
  await page.goto(`/produit/${slug}`);
  await expect(page.getByTestId("product-price")).toHaveText(/59,500/);
  await page.getByRole("button", { name: /Ajouter au panier/ }).first().click();
  await expect(page.getByTestId("cart-count")).toHaveText("1");
  await page.goto("/panier");
  await expect(page.getByTestId("cart-subtotal")).toHaveText(/59,500/);

  // Retrait depuis la liste, avec la sélection groupée
  await page.goto("/admin/produits");
  await page.getByRole("checkbox", { name: `Sélectionner ${name}` }).check();
  await page.getByRole("region", { name: "Actions sur la sélection" }).getByRole("button", { name: "Archiver" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Archiver" }).click();
  await expect(page.getByText("1 article archivé.")).toBeVisible();
  expect((await page.request.get("/api/products?q=" + id)).ok()).toBeTruthy();
  expect((await (await page.request.get("/api/products?q=" + id)).json()).count).toBe(0);
  expect(errors).toEqual([]);
});
