import type { FittingSettings } from "@/lib/types";

/**
 * Points d'ancrage du nageur de référence (mètres, +Y haut, +Z vers l'avant, origine au centre du crâne).
 * Mesurés sur le scan ; mêmes valeurs que `assets3d/lib/common.py`.
 */
export const ANCHORS: Record<FittingSettings["anchor"], [number, number, number]> = {
  eyes: [0, 0.012, 0.097],
  skull: [0, 0, 0],
  nose: [0, -0.031, 0.128],
  ears: [0, -0.012, -0.008],
};

/** Niveau de l'eau dans la cabine : le nageur est immergé jusqu'aux épaules. */
export const WATER_LEVEL = -0.166;
