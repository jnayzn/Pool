/** Modèle livré avec le site (atelier assets3d) à partir de sa clé, par exemple `goggles:aero`. */
export function builtinUrl(key: string): string {
  return `/models/aqua/${key.replace(":", "-")}.glb`;
}
