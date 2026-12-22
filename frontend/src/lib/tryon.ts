import type { TryOnCatalog, TryOnItem } from "./types";

/** Image neutre pour un article sans photo. */
export const NO_PHOTO = "/images/produits/vide.svg";

export function isCompatible(catalog: TryOnCatalog, goggles: TryOnItem | null, cap: TryOnItem | null): boolean {
  if (!goggles || !cap) return true;
  const rule = catalog.compatibility.find((c) => c.gogglesModelId === goggles.modelId && c.capModelId === cap.modelId);
  return rule?.status !== "disabled";
}
