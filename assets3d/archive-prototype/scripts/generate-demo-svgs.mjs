/**
 * Illustrations produits de DÉMONSTRATION (vectorielles, sans photo réelle).
 * À remplacer par les photos commerciales validées (voir docs/AJOUT_PRODUIT.md).
 * Usage : npm run gen:svg  → public/demo/*.svg
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const seed = JSON.parse(readFileSync(new URL("../../backend/seed/demo_catalog.json", import.meta.url)));
const OUT = join(process.cwd(), "public/demo");
mkdirSync(OUT, { recursive: true });

const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
};
const frame = (body, bg = "#eaf8ff") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" role="img"><defs><radialGradient id="bg" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${bg}"/></radialGradient></defs><rect width="400" height="300" fill="url(#bg)"/>${body}<text x="392" y="292" font-family="sans-serif" font-size="9" fill="#5b6b86" text-anchor="end" opacity=".7">Illustration de démonstration</text></svg>`;
const logo = (x, y, s = 1, rot = 0, fill = "#fff") => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><text x="0" y="0" font-family="sans-serif" font-weight="800" font-style="italic" font-size="16" fill="${fill}" text-anchor="middle">AQUA</text><path d="M-16 6c8-4 16 3 32-1" stroke="${fill}" stroke-width="2" fill="none" stroke-linecap="round"/></g>`;

const goggles = (model, color) => {
  const dark = shade(color, -0.35);
  const lens = model === "racer" ? `url(#mir)` : model === "classic" ? "#2b3846" : "#1f3242";
  const [rx, ry] = model === "classic" ? [58, 44] : model === "racer" ? [50, 30] : [56, 37];
  const gap = model === "racer" ? 36 : model === "classic" ? 22 : 28;
  const cx1 = 200 - gap / 2 - rx, cx2 = 200 + gap / 2 + rx;
  return frame(`<defs><linearGradient id="mir" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#ffd23f"/><stop offset=".45" stop-color="#ff6a00"/><stop offset="1" stop-color="#b3216b"/></linearGradient><linearGradient id="gl" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
  <path d="M30 150 C 10 150, 10 120, 40 118 M370 150 C 390 150, 390 120, 360 118" stroke="${color}" stroke-width="14" fill="none" stroke-linecap="round"/>
  <path d="M${cx1 + rx - 6} 140 Q200 ${model === "racer" ? 128 : 124} ${cx2 - rx + 6} 140" stroke="${dark}" stroke-width="7" fill="none"/>
  ${[cx1, cx2].map((cx, i) => `<g transform="rotate(${i ? 6 : -6} ${cx} 150)"><ellipse cx="${cx}" cy="150" rx="${rx + 9}" ry="${ry + 9}" fill="${color}"/><ellipse cx="${cx}" cy="150" rx="${rx + 9}" ry="${ry + 9}" fill="none" stroke="${dark}" stroke-width="3"/><ellipse cx="${cx}" cy="150" rx="${rx}" ry="${ry}" fill="${lens}"/><ellipse cx="${cx - 8}" cy="${150 - ry / 3}" rx="${rx * 0.75}" ry="${ry * 0.45}" fill="url(#gl)"/></g>`).join("")}
  <rect x="${cx2 + rx + 2}" y="138" width="16" height="24" rx="5" fill="${dark}"/>${logo(cx2 + rx + 10, 130, 0.6, 0, dark)}`);
};

const cap = (model, color) => {
  const dark = shade(color, -0.3), light = shade(color, 0.35);
  const top = model === "dome" ? 40 : 55;
  const fabric = model === "lycra" ? `<path d="M200 ${top + 5} C 200 120, 200 180, 200 228" stroke="${dark}" stroke-width="2" stroke-dasharray="5 4" fill="none"/>` : "";
  return frame(`<defs><radialGradient id="cg" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${color}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs>
  <ellipse cx="200" cy="246" rx="120" ry="12" fill="#071b41" opacity=".08"/>
  <path d="M80 232 C 70 120, 140 ${top}, 200 ${top} C 260 ${top}, 330 120, 320 232 C 260 246, 140 246, 80 232 Z" fill="url(#cg)"/>
  <path d="M80 232 C 140 246, 260 246, 320 232" stroke="${dark}" stroke-width="7" fill="none" stroke-linecap="round"/>${fabric}
  ${model === "lycra" ? "" : `<ellipse cx="160" cy="${top + 45}" rx="40" ry="14" fill="#fff" opacity=".25" transform="rotate(-25 160 ${top + 45})"/>`}
  ${logo(232, 150, 1.6, 18, color.toLowerCase() > "#e" ? "#0f2557" : "#ffffff")}`);
};

const generic = {
  "maillot-jammer.svg": frame(`<path d="M130 70h140l10 40-20 130h-55l-5-90-5 90h-55l-20-130z" fill="#0f2557"/><path d="M130 70h140v18H130z" fill="#00B8C4"/><path d="M262 110l-14 120" stroke="#00B8C4" stroke-width="6"/>${logo(170, 140, 1, 0)}`),
  "maillot-une-piece.svg": frame(`<path d="M160 40h20c0 40 40 40 40 0h20l-4 70c20 30 30 70 24 110-20 20-50 25-60 25s-40-5-60-25c-6-40 4-80 24-110z" fill="#0099E6"/><path d="M168 150c30 20 60 20 64 0" stroke="#fff" stroke-width="6" fill="none"/>${logo(200, 205, 1)}`),
  "palmes.svg": frame(`<g fill="#00B8C4"><path d="M120 60c25-10 45 0 48 25l10 150c-10 15-60 15-74 0z"/><path d="M230 60c25-10 45 0 48 25l10 150c-10 15-60 15-74 0z" transform="rotate(8 255 150)"/></g><g fill="#00949e"><ellipse cx="142" cy="90" rx="22" ry="26"/><ellipse cx="258" cy="96" rx="22" ry="26" transform="rotate(8 258 96)"/></g>${logo(142, 180, 1)}`),
  "planche.svg": frame(`<path d="M120 60c0-20 160-20 160 0v170c0 25-160 25-160 0z" fill="#0099E6"/><path d="M140 95h120" stroke="#fff" stroke-width="14" stroke-linecap="round" opacity=".6"/>${logo(200, 175, 1.6)}`),
  "tuba.svg": frame(`<path d="M220 40v150c0 30-30 45-60 40" stroke="#16191d" stroke-width="22" fill="none" stroke-linecap="round"/><path d="M140 225h40" stroke="#00B8C4" stroke-width="16" stroke-linecap="round"/><path d="M120 120c40-30 140-30 180 0" stroke="#00B8C4" stroke-width="10" fill="none"/>`),
  "sac.svg": frame(`<path d="M120 80h160l20 160H100z" fill="#0f2557"/><path d="M120 80h160l20 160H100z" fill="url(#mesh)"/><defs><pattern id="mesh" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 0l10 10M10 0 0 10" stroke="#fff" stroke-opacity=".25"/></pattern></defs><path d="M140 80c0-40 120-40 120 0" stroke="#00B8C4" stroke-width="6" fill="none"/>${logo(200, 175, 1.4)}`),
  "accessoires.svg": frame(`<path d="M120 140c0-30 60-30 60 0" stroke="#00B8C4" stroke-width="12" fill="none" stroke-linecap="round"/><circle cx="250" cy="130" r="26" fill="#00B8C4"/><circle cx="300" cy="160" r="26" fill="#00949e"/>`),
};

let n = 0;
for (const p of seed.products) {
  const kind = p.model?.split(":");
  for (const v of p.variants) {
    if (!kind) continue;
    const svg = kind[0] === "goggles" ? goggles(kind[1], v.colorHex) : cap(kind[1], v.colorHex);
    writeFileSync(join(OUT, `${v.sku.toLowerCase()}.svg`), svg);
    n++;
  }
  if (kind) {
    const v = p.variants[0];
    writeFileSync(join(OUT, `${p.slug}.svg`), kind[0] === "goggles" ? goggles(kind[1], v.colorHex) : cap(kind[1], v.colorHex));
    n++;
  }
}
for (const [file, svg] of Object.entries(generic)) {
  writeFileSync(join(OUT, file), svg);
  n++;
}
console.log(`${n} illustrations écrites dans public/demo/`);
