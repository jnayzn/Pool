import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const ADMIN = { email: "admin@aqua.demo", password: process.env.AQUA_DEMO_ADMIN_PASSWORD ?? "aqua-admin-demo" };
export const CLIENT = { email: "client@aqua.demo", password: process.env.AQUA_DEMO_CUSTOMER_PASSWORD ?? "aqua-client-demo" };

export interface Telemetry {
  camera?: { azimuthDeg: number; polarDeg: number; distance: number };
  equipment?: { goggles: string | null; cap: string | null };
  visibleStrap?: string | null;
  strapTriangles?: number;
  earsFolded?: boolean;
  fps?: number;
}

export async function telemetry(page: Page): Promise<Telemetry> {
  return page.evaluate(() => (globalThis as unknown as { __AQUA_TRYON__?: Telemetry }).__AQUA_TRYON__ ?? {});
}

export async function waitEquipment(page: Page, goggles: string | null, cap: string | null) {
  await expect
    .poll(async () => {
      const t = await telemetry(page);
      return `${t.equipment?.goggles ?? null}|${t.equipment?.cap ?? null}`;
    }, { timeout: 120_000 })
    .toBe(`${goggles}|${cap}`);
}

/** Client API authentifié par session + CSRF (comme le navigateur). */
export async function login(request: APIRequestContext, who: { email: string; password: string }) {
  await request.get("/api/auth/csrf");
  const csrf = await csrfToken(request);
  const r = await request.post("/api/auth/login", { data: who, headers: { "X-CSRFToken": csrf, Referer: baseUrl() } });
  expect(r.status(), await r.text()).toBe(200);
}

export function baseUrl() {
  return process.env.AQUA_BASE_URL ?? "http://localhost:8080";
}

export async function csrfToken(request: APIRequestContext) {
  const state = await request.storageState();
  let c = state.cookies.find((x) => x.name === "csrftoken")?.value;
  if (!c) {
    await request.get("/api/auth/csrf");
    c = (await request.storageState()).cookies.find((x) => x.name === "csrftoken")?.value;
  }
  return c ?? "";
}

export async function post(request: APIRequestContext, path: string, data: unknown, method: "POST" | "PATCH" | "PUT" = "POST") {
  const csrf = await csrfToken(request);
  return request.fetch(path, { method, data: data as object, headers: { "X-CSRFToken": csrf, Referer: baseUrl() } });
}

export const uuid = () => crypto.randomUUID();
