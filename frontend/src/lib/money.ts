/**
 * Montants monétaires en millimes (1 TND = 1000 millimes), toujours entiers.
 * Aucun calcul monétaire n'est fait en virgule flottante.
 */
export type Millimes = number;

export const MILLIMES_PER_TND = 1000;

export function assertMillimes(value: number, label = "montant"): Millimes {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} invalide : ${value} n'est pas un entier de millimes`);
  }
  return value;
}

/** Convertit une saisie "89", "89.5", "89,500" en millimes sans passer par un flottant. */
export function parseTnd(input: string): Millimes {
  const cleaned = input.trim().replace(/\s/g, "").replace(",", ".");
  const match = /^(\d{1,7})(?:\.(\d{1,3}))?$/.exec(cleaned);
  if (!match) throw new Error(`Montant TND invalide : « ${input} »`);
  const whole = Number(match[1]);
  const frac = Number((match[2] ?? "").padEnd(3, "0"));
  return whole * MILLIMES_PER_TND + frac;
}

/** 124000 → "124 DT", 89500 → "89,500 DT" (format usuel tunisien à 3 décimales). */
export function formatTnd(value: Millimes, opts: { suffix?: "DT" | "TND" } = {}): string {
  assertMillimes(value);
  const suffix = opts.suffix ?? "DT";
  const negative = value < 0;
  const abs = Math.abs(value);
  const whole = Math.floor(abs / MILLIMES_PER_TND);
  const frac = abs % MILLIMES_PER_TND;
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  const body = frac === 0 ? wholeStr : `${wholeStr},${frac.toString().padStart(3, "0")}`;
  return `${negative ? "−" : ""}${body}\u00a0${suffix}`;
}

export function sumMillimes(values: Millimes[]): Millimes {
  return values.reduce((acc, v) => acc + assertMillimes(v), 0);
}

/** Pourcentage appliqué en arithmétique entière (arrondi au millime inférieur). */
export function percentOf(value: Millimes, percent: number): Millimes {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
    throw new Error("Le pourcentage doit être un entier entre 0 et 100");
  }
  return Math.floor((assertMillimes(value) * percent) / 100);
}
