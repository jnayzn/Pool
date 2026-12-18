import { expect, test } from "@playwright/test";
import { ADMIN, CLIENT, login, post, uuid } from "./helpers";

async function variantIds(request: import("@playwright/test").APIRequestContext) {
  const cat = await (await request.get("/api/tryon/catalog")).json();
  const aero = cat.goggles.find((g: { productSlug: string }) => g.productSlug === "lunettes-aero-pro").variants[0];
  const hydro = cat.caps.find((c: { productSlug: string }) => c.productSlug === "bonnet-hydro").variants[0];
  return { aero, hydro };
}

test.describe("Commerce", () => {
  test("R04 — panier 89 + 35 = 124 DT, retrait du bonnet = 89 DT, livraison 8 DT → 132 DT, commande", async ({ page }) => {
    await page.goto("/cabine");
    await expect(page.getByTestId("tryon-total")).toHaveText(/124/);
    await page.getByTestId("add-set-to-cart").click();
    await page.goto("/panier");
    await expect(page.getByTestId("cart-lines").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("cart-subtotal")).toHaveText(/124/);
    await page.getByTestId("remove-AQ-CAP-HYDR-MAR").click();
    await expect(page.getByTestId("cart-subtotal")).toHaveText(/89/);
    // Panier vidé puis ensemble ajouté une seule fois
    await page.evaluate(() => localStorage.removeItem("aqua-cart-v1"));
    await page.goto("/cabine");
    await expect(page.getByTestId("tryon-total")).toHaveText(/124/);
    await page.getByTestId("add-set-to-cart").click();
    await expect(page.getByTestId("cart-count")).toHaveText("2");
    await page.goto("/commande");
    await page.fill("#fullName", "Client Recette");
    await page.fill("#phone", "20 123 456");
    await page.selectOption("#governorateCode", "TAT");
    await expect(page.getByTestId("shipping-blocked")).toBeVisible();
    await expect(page.getByTestId("place-order")).toBeDisabled();
    await page.selectOption("#governorateCode", "TUN");
    await page.fill("#city", "Tunis");
    await page.fill("#postalCode", "1000");
    await page.fill("#address", "12 rue de la Piscine");
    await expect(page.getByTestId("checkout-subtotal")).toHaveText(/124/);
    await expect(page.getByTestId("checkout-shipping")).toHaveText(/8/);
    await expect(page.getByTestId("checkout-total")).toHaveText(/132/);
    // Double clic : une seule commande
    await page.getByTestId("place-order").dblclick();
    await expect(page).toHaveURL(/\/commande\/confirmation\/AQ-/);
    await expect(page.getByTestId("order-total")).toHaveText(/132/);
    await expect(page.getByTestId("order-status")).toHaveText(/Reçue/);
  });

  test("R04 — un prix manipulé côté client est refusé", async ({ request }) => {
    const { aero } = await variantIds(request);
    const r = await post(request, "/api/orders", {
      idempotencyKey: uuid(),
      items: [{ variantId: aero.id, quantity: 1, expectedUnitPriceMillimes: 1000 }],
      customer: { fullName: "Test Prix", phone: "20123456", email: null, governorateCode: "TUN", city: "Tunis", postalCode: "1000", address: "1 rue du Test" },
      promoCode: null,
      paymentMethod: "cod",
      expectedTotalMillimes: 9000,
    });
    expect(r.status()).toBe(409);
    const body = await r.json();
    expect(body.code).toBe("PRICE_CHANGED");
    expect(body.details.quote.lines[0].unitPriceMillimes).toBe(89000);
  });

  test("R05 — dernière unité commandée par deux clients simultanés : une seule commande ; double envoi = même commande", async ({ playwright }) => {
    const admin = await playwright.request.newContext({ baseURL: process.env.AQUA_BASE_URL ?? "http://localhost:8080" });
    await login(admin, ADMIN);
    // Variante dédiée remise à exactement 1 unité disponible
    const product = await (await admin.get("/api/products/planche-natation")).json();
    const v = product.variants[0];
    const adjust = await post(admin, `/api/admin/variants/${v.id}/stock`, { delta: 1 - v.available, reason: "Recette R05" });
    if (1 - v.available !== 0) expect(adjust.status(), await adjust.text()).toBeLessThan(300);
    const order = (key: string) => ({
      idempotencyKey: key,
      items: [{ variantId: v.id, quantity: 1, expectedUnitPriceMillimes: v.priceMillimes }],
      customer: { fullName: "Client Concurrence", phone: "20123456", email: null, governorateCode: "TUN", city: "Tunis", postalCode: "1000", address: "1 rue du Test" },
      promoCode: null,
      paymentMethod: "cod",
      expectedTotalMillimes: v.priceMillimes + 8000,
    });
    const a = await playwright.request.newContext({ baseURL: process.env.AQUA_BASE_URL ?? "http://localhost:8080" });
    const b = await playwright.request.newContext({ baseURL: process.env.AQUA_BASE_URL ?? "http://localhost:8080" });
    await a.get("/api/auth/csrf");
    await b.get("/api/auth/csrf");
    const [ra, rb] = await Promise.all([post(a, "/api/orders", order(uuid())), post(b, "/api/orders", order(uuid()))]);
    const statuses = [ra.status(), rb.status()].sort();
    expect(statuses).toEqual([201, 409]);
    const after = await (await admin.get("/api/products/planche-natation")).json();
    expect(after.variants[0].available).toBe(0);

    // Double envoi : même clé → même commande, pas de doublon
    await post(admin, `/api/admin/variants/${v.id}/stock`, { delta: 2, reason: "Recette R05 bis" });
    const key = uuid();
    const [d1, d2] = await Promise.all([post(a, "/api/orders", order(key)), post(a, "/api/orders", order(key))]);
    const n1 = (await d1.json()).order?.number;
    const n2 = (await d2.json()).order?.number;
    expect(n1).toBeTruthy();
    expect(n1).toBe(n2);
    expect([d1.status(), d2.status()].sort()).toEqual([200, 201]);
  });

  test("R07 — un client ne peut ni publier ni lire la commande d'un tiers", async ({ playwright }) => {
    const base = process.env.AQUA_BASE_URL ?? "http://localhost:8080";
    const client = await playwright.request.newContext({ baseURL: base });
    await login(client, CLIENT);
    const pub = await post(client, "/api/admin/model-versions/1/publish", {});
    expect(pub.status()).toBe(403);
    expect(JSON.stringify(await pub.json())).not.toContain("settings");
    const orders = await client.get("/api/admin/orders");
    expect(orders.status()).toBe(403);
    // Commande d'un invité : inaccessible sans le jeton
    const guest = await playwright.request.newContext({ baseURL: base });
    await guest.get("/api/auth/csrf");
    const cat = await (await guest.get("/api/tryon/catalog")).json();
    const hydro = cat.caps[0].variants[0];
    const r = await post(guest, "/api/orders", {
      idempotencyKey: uuid(),
      items: [{ variantId: hydro.id, quantity: 1, expectedUnitPriceMillimes: hydro.priceMillimes }],
      customer: { fullName: "Invité Secret", phone: "20123456", email: null, governorateCode: "TUN", city: "Tunis", postalCode: "1000", address: "2 rue Privée" },
      promoCode: null, paymentMethod: "cod", expectedTotalMillimes: hydro.priceMillimes + 8000,
    });
    const { order } = await r.json();
    const wrong = await client.get(`/api/orders/track/${order.number}?token=mauvais-jeton`);
    expect(wrong.status()).toBe(404);
    expect(await wrong.text()).not.toContain("Invité Secret");
    const mine = await client.get(`/api/account/orders/${order.number}`);
    expect(mine.status()).toBe(404);
  });

  test("Catalogue : filtres conservés au retour depuis une fiche, recherche vide → réinitialiser", async ({ page }) => {
    await page.goto("/boutique/lunettes?brand=aqua");
    await expect(page.getByTestId("card-lunettes-aero-pro")).toBeVisible();
    await expect(page.getByTestId("card-lunettes-vision-classic")).toHaveCount(0);
    await page.getByTestId("card-lunettes-aero-pro").click();
    await page.goBack();
    await expect(page).toHaveURL(/brand=aqua/);
    await page.goto("/boutique?q=zzzzzz");
    await expect(page.getByTestId("empty-results")).toBeVisible();
    await page.getByRole("button", { name: "Réinitialiser les filtres" }).first().click();
    await expect(page.getByTestId("card-lunettes-aero-pro")).toBeVisible();
  });
});
