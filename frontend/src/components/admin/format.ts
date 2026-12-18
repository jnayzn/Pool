import { ApiError } from "@/lib/api";
import { MILLIMES_PER_TND, parseTnd, type Millimes } from "@/lib/money";

const dateTimeFmt = new Intl.DateTimeFormat("fr-TN", { dateStyle: "short", timeStyle: "short" });
const dateFmt = new Intl.DateTimeFormat("fr-TN", { dateStyle: "medium" });

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : dateTimeFmt.format(d);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : dateFmt.format(d);
}

/** Date locale au format AAAA-MM-JJ. */
export function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Millimes → texte éditable en DT ("89,5" → "89,500"), arithmétique entière uniquement. */
export function millimesToInput(value: Millimes | null | undefined): string {
  if (value === null || value === undefined) return "";
  const whole = Math.trunc(value / MILLIMES_PER_TND);
  const frac = Math.abs(value % MILLIMES_PER_TND);
  return frac === 0 ? String(whole) : `${whole},${String(frac).padStart(3, "0")}`;
}

/** Saisie DT → millimes, ou message d'erreur en français. Vide → null. */
export function readTnd(input: string): { value: Millimes | null; error: string | null } {
  if (!input.trim()) return { value: null, error: null };
  try {
    return { value: parseTnd(input), error: null };
  } catch {
    return { value: null, error: "Montant invalide (ex. 89 ou 89,500)." };
  }
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "Une erreur est survenue.";
}

/** Erreurs de champ renvoyées par DRF : details.fields = { champ: ["message"] }. */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError)) return {};
  const fields = (e.details?.fields ?? {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (Array.isArray(v)) out[k] = v.map(String).join(" ");
    else if (typeof v === "string") out[k] = v;
    else if (v && typeof v === "object") out[k] = JSON.stringify(v);
  }
  return out;
}

/** Message d'erreur complet : message principal + détails de champ éventuels. */
export function fullErrorMessage(e: unknown, labels: Record<string, string> = {}): string {
  const base = errorMessage(e);
  const fe = fieldErrors(e);
  const extra = Object.entries(fe).map(([k, v]) => `${labels[k] ?? k} : ${v}`);
  return extra.length ? `${base} ${extra.join(" · ")}` : base;
}

export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
