import { defineConfig, devices } from "@playwright/test";

/**
 * Tests de bout en bout sur la pile Docker (docker compose up) : http://localhost:8080 par défaut.
 * Le rendu WebGL utilise SwiftShader (logiciel) : les mesures d'images/s ne sont PAS représentatives
 * d'un appareil réel.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 180_000,
  expect: { timeout: 60_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: process.env.AQUA_BASE_URL ?? "http://localhost:8080",
    trace: "off",
    launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  projects: [
    { name: "ordinateur", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, grepInvert: /@mobile/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
});
