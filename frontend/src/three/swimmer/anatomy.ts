/**
 * Nageur de référence TEMPORAIRE (procédural) — buste d'homme adulte.
 *
 * Repère (documenté pour les GLB commerciaux de remplacement) :
 *  - unité : mètre ;
 *  - +Y vers le haut, +Z vers l'avant (le regard), +X vers la gauche du nageur ;
 *  - origine : centre du crâne (milieu de la tête, à mi-hauteur des oreilles).
 *
 * Dimensions approximatives d'un homme adulte : largeur de tête 15 cm,
 * profondeur 20 cm, menton–vertex 23 cm, écart pupillaire 64 mm, carrure 44 cm.
 *
 * LIMITES : forme sculptée par primitives lissées, sans scan ni texture photographique.
 * Remplacer par un buste GLB sous licence commerciale (voir docs/REMPLACEMENT_MODELES.md).
 */
import {
  sdCapsule,
  sdEllipsoid,
  sdSphere,
  smin,
  ssub,
  type Sdf,
  type V3,
} from "../sdf";

export const SWIMMER_ID = "nageur-reference";

/** Centres des yeux (globes oculaires). */
export const EYE_L: V3 = [0.032, 0.012, 0.072];
export const EYE_R: V3 = [-0.032, 0.012, 0.072];
export const EYE_RADIUS = 0.0122;

/** Points d'ancrage nommés (repère tête). */
export const ANCHORS = {
  /** Milieu entre les yeux, au niveau de la cornée. */
  eyes: [0, 0.012, 0.085] as V3,
  /** Centre du crâne : référence des bonnets. */
  skull: [0, 0, 0] as V3,
  /** Pointe du nez (réservé : pince-nez). */
  nose: [0, -0.033, 0.122] as V3,
  /** Milieu des conduits auditifs (réservé : bouchons d'oreilles). */
  ears: [0, -0.006, -0.008] as V3,
} as const;

export type AnchorKey = keyof typeof ANCHORS;

/** Oreilles : ellipsoïdes aplaties (maillées séparément). */
export const EARS: { c: V3; r: V3; side: 1 | -1 }[] = [
  { c: [0.075, -0.008, -0.013], r: [0.0095, 0.029, 0.017], side: 1 },
  { c: [-0.075, -0.008, -0.013], r: [0.0095, 0.029, 0.017], side: -1 },
];

export const sdEars: Sdf = (p) =>
  Math.min(sdEllipsoid(p, EARS[0].c, EARS[0].r), sdEllipsoid(p, EARS[1].c, EARS[1].r));

export const sdNeck: Sdf = (p) => sdCapsule(p, [0, -0.07, -0.016], [0, -0.3, -0.008], 0.057);

/** Tête + haut du cou (coupé sous la mâchoire, raccordé au buste). */
export const sdHeadRaw: Sdf = (p) => {
  const x = p[0];
  const ax: V3 = [Math.abs(x), p[1], p[2]]; // symétrie gauche/droite
  // Crâne
  let d = sdEllipsoid(p, [0, 0.018, -0.008], [0.075, 0.1, 0.1]);
  // Occiput légèrement marqué
  d = smin(d, sdEllipsoid(p, [0, -0.005, -0.05], [0.064, 0.07, 0.06]), 0.03);
  // Masse du visage / mâchoire
  d = smin(d, sdEllipsoid(p, [0, -0.048, 0.022], [0.06, 0.072, 0.074]), 0.03);
  // Angles de la mâchoire (mâchoire carrée masculine)
  d = smin(d, sdEllipsoid(ax, [0.049, -0.072, 0.004], [0.019, 0.026, 0.036]), 0.03);
  // Menton
  d = smin(d, sdEllipsoid(p, [0, -0.106, 0.066], [0.024, 0.019, 0.021]), 0.022);
  // Pommettes et joues
  d = smin(d, sdEllipsoid(ax, [0.046, -0.008, 0.06], [0.021, 0.015, 0.02]), 0.016);
  d = smin(d, sdEllipsoid(ax, [0.04, -0.046, 0.052], [0.026, 0.03, 0.026]), 0.022);
  // Tempes
  d = smin(d, sdEllipsoid(ax, [0.06, 0.02, 0.035], [0.016, 0.03, 0.03]), 0.02);
  // Arcade sourcilière
  d = smin(d, sdCapsule(p, [-0.041, 0.031, 0.077], [0.041, 0.031, 0.077], 0.0115), 0.016);
  // Front
  d = smin(d, sdEllipsoid(p, [0, 0.055, 0.05], [0.06, 0.045, 0.04]), 0.03);
  // Orbites (creusées), puis paupières
  d = ssub(d, sdSphere(ax, [0.032, 0.012, 0.087], 0.0175), 0.009);
  d = smin(d, sdEllipsoid(ax, [0.032, 0.0185, 0.0795], [0.0155, 0.0062, 0.0105]), 0.004);
  d = smin(d, sdEllipsoid(ax, [0.032, 0.0035, 0.0795], [0.0145, 0.0045, 0.0095]), 0.004);
  // Nez : arête, pointe, ailes
  d = smin(d, sdCapsule(p, [0, 0.024, 0.09], [0, -0.026, 0.1115], 0.006), 0.01);
  d = smin(d, sdSphere(p, [0, -0.0295, 0.1095], 0.0096), 0.008);
  d = smin(d, sdSphere(ax, [0.0112, -0.0352, 0.0985], 0.0068), 0.011);
  // Narines (légèrement creusées)
  d = ssub(d, sdEllipsoid(ax, [0.0075, -0.0445, 0.106], [0.0035, 0.0022, 0.0045]), 0.002);
  // Lèvres
  d = smin(d, sdEllipsoid(p, [0, -0.0578, 0.0925], [0.0205, 0.0055, 0.009]), 0.006);
  d = smin(d, sdEllipsoid(p, [0, -0.0696, 0.0898], [0.0182, 0.0064, 0.009]), 0.006);
  d = ssub(d, sdEllipsoid(p, [0, -0.0636, 0.1], [0.0185, 0.0007, 0.011]), 0.0015);
  // Cou (capsule partagée avec le buste : surfaces confondues, sans couture visible)
  d = smin(d, sdNeck(p), 0.022);
  // Pomme d'Adam discrète
  d = smin(d, sdEllipsoid(p, [0, -0.135, 0.044], [0.009, 0.014, 0.008]), 0.01);
  // Le cou s'affine vers le bas pour s'enfoncer sans arête dans le maillage du buste
  if (p[1] < -0.17) d += (-0.17 - p[1]) * 0.35;
  d = Math.max(d, -(p[1] + 0.205));
  return d;
};

/** Tête complète utilisée pour les collisions (inclut les oreilles). */
export const sdHead: Sdf = (p) => Math.min(sdHeadRaw(p), sdEars(p));

/** Buste : cou, trapèzes, épaules, clavicules, pectoraux. Coupé en bas et aux bras. */
export const sdTorso: Sdf = (p) => {
  const ax: V3 = [Math.abs(p[0]), p[1], p[2]];
  let d = sdEllipsoid(p, [0, -0.4, -0.005], [0.165, 0.15, 0.105]);
  // Cou : même capsule que la tête, raccordée au buste
  d = smin(d, sdNeck(p), 0.05);
  // Trapèzes
  d = smin(d, sdCapsule(ax, [0.0, -0.185, -0.03], [0.15, -0.285, -0.025], 0.038), 0.05);
  // Ceinture scapulaire et deltoïdes
  d = smin(d, sdCapsule(p, [-0.165, -0.3, -0.012], [0.165, -0.3, -0.012], 0.058), 0.05);
  d = smin(d, sdSphere(ax, [0.192, -0.33, -0.004], 0.066), 0.04);
  // Clavicules
  d = smin(d, sdCapsule(ax, [0.025, -0.262, 0.05], [0.15, -0.272, 0.025], 0.0095), 0.018);
  // Pectoraux
  d = smin(d, sdEllipsoid(ax, [0.068, -0.4, 0.068], [0.078, 0.052, 0.042]), 0.03);
  // Coupe du buste : plan bas + plans latéraux (bras)
  d = Math.max(d, -(p[1] + 0.53));
  // Le haut du cou est porté par le maillage de la tête
  d = Math.max(d, p[1] + 0.1);
  d = Math.max(d, ax[0] - 0.245 + (p[1] + 0.33) * 0.4);
  return d;
};

/** Couleurs de peau (bronzée, cf. maquette) et zones de barbe naissante, sourcils, lèvres, cheveux ras. */
export const SKIN_BASE: V3 = [0.78, 0.53, 0.4];
export const SKIN_SHADOW: V3 = [0.62, 0.38, 0.28];
export const STUBBLE: V3 = [0.42, 0.3, 0.24];
export const LIPS: V3 = [0.66, 0.38, 0.33];
export const BROWS: V3 = [0.16, 0.11, 0.08];
export const HAIR: V3 = [0.1, 0.075, 0.06];

/** Ligne des cheveux (au-dessus = cheveux ras) — proche du bord des bonnets. */
export function aboveHairline(p: V3): number {
  // > 0 au-dessus de la ligne
  return p[1] - (0.55 * p[2] - 0.006 - 0.012 * Math.pow(Math.abs(p[0]) / 0.08, 2) + 0.012);
}
