import { SightOpticKind } from '../../types/game';
import { TextureQualityTier } from '../materials/heroTextures';

/**
 * Coordinated First-Person Optic Viewing & High-Resolution Reticle Specification.
 *
 * Provides per-optic viewing aperture geometry, aspect-ratio-safe circular framing,
 * distinct original reticle metadata per optic category, and adjustable illumination
 * scaling across desktop, wide-landscape, short-landscape, and Android quality tiers.
 */

export type ReticleBrightnessLevel = 0 | 1 | 2 | 3;

export const RETICLE_BRIGHTNESS_LABELS: Record<ReticleBrightnessLevel, string> = {
  0: 'OFF',
  1: 'LOW',
  2: 'MED',
  3: 'HIGH',
};

export interface OpticViewingSpec {
  opticKind: SightOpticKind;
  reticleStyleId:
    | 'irons_open'
    | 'micro_2moa_dot'
    | 'tube_dot_brackets'
    | 'holo_segmented_ring'
    | 'prism_bdc_chevron'
    | 'lpvo_tactical_horseshoe'
    | 'ffp_mil_tree';
  displayLabel: string;
  magnificationLabel: string;
  /** True for magnified tube scopes (4x / 6x / 12x) that use a full circular optical aperture */
  isMagnifiedScope: boolean;
  /** Diameter of usable viewing aperture as a fraction of min(viewportW, viewportH) for magnified scopes */
  apertureFractionOfMinDim: number;
  /** Subtle outer optical bezel thickness in px (at 900p reference) */
  bezelThicknessPx: number;
  /** Supports illuminated reticle brightness control */
  supportsIllumination: boolean;
  /** Primary reticle illumination color */
  illuminationHex: string;
  /** Etched glass dark stadia color (for prism/LPVO/sniper scopes) */
  etchedHex: string;
  /** ADS blend threshold at which magnified 3D scope housing hands off cleanly to full optical aperture */
  fullApertureHandoffBlend: number;
}

export const OPTIC_VIEWING_SPECS: Record<SightOpticKind, OpticViewingSpec> = {
  irons: {
    opticKind: 'irons',
    reticleStyleId: 'irons_open',
    displayLabel: 'IRON SIGHTS',
    magnificationLabel: '1.0x',
    isMagnifiedScope: false,
    apertureFractionOfMinDim: 1.0,
    bezelThicknessPx: 0,
    supportsIllumination: false,
    illuminationHex: '#f5e6c4',
    etchedHex: '#101417',
    fullApertureHandoffBlend: 1.1,
  },
  micro_red_dot: {
    opticKind: 'micro_red_dot',
    reticleStyleId: 'micro_2moa_dot',
    displayLabel: 'MICRO REFLEX',
    magnificationLabel: '1.0x',
    isMagnifiedScope: false,
    apertureFractionOfMinDim: 1.0,
    bezelThicknessPx: 0,
    supportsIllumination: true,
    illuminationHex: '#ff362b',
    etchedHex: '#111518',
    fullApertureHandoffBlend: 1.1,
  },
  tube_red_dot: {
    opticKind: 'tube_red_dot',
    reticleStyleId: 'tube_dot_brackets',
    displayLabel: 'COMBAT RED DOT',
    magnificationLabel: '1.0x',
    isMagnifiedScope: false,
    apertureFractionOfMinDim: 1.0,
    bezelThicknessPx: 0,
    supportsIllumination: true,
    illuminationHex: '#ff3a2e',
    etchedHex: '#111518',
    fullApertureHandoffBlend: 1.1,
  },
  holo: {
    opticKind: 'holo',
    reticleStyleId: 'holo_segmented_ring',
    displayLabel: 'HOLOGRAPHIC',
    magnificationLabel: '1.0x',
    isMagnifiedScope: false,
    apertureFractionOfMinDim: 1.0,
    bezelThicknessPx: 0,
    supportsIllumination: true,
    illuminationHex: '#ff3328',
    etchedHex: '#111518',
    fullApertureHandoffBlend: 1.1,
  },
  prism_4x: {
    opticKind: 'prism_4x',
    reticleStyleId: 'prism_bdc_chevron',
    displayLabel: '4x PRISM BDC',
    magnificationLabel: '4.0x',
    isMagnifiedScope: true,
    // Generous usable scope field of view (~78% of viewport height vs old cramped 27% radius!)
    apertureFractionOfMinDim: 0.78,
    bezelThicknessPx: 14,
    supportsIllumination: true,
    illuminationHex: '#ff4834',
    etchedHex: '#0b0e11',
    fullApertureHandoffBlend: 0.80,
  },
  lpvo: {
    opticKind: 'lpvo',
    reticleStyleId: 'lpvo_tactical_horseshoe',
    displayLabel: '1-6x LPVO MIL',
    magnificationLabel: '6.0x',
    isMagnifiedScope: true,
    // Large tactical LPVO eyebox (~82% of viewport height)
    apertureFractionOfMinDim: 0.82,
    bezelThicknessPx: 13,
    supportsIllumination: true,
    illuminationHex: '#ff3e2e',
    etchedHex: '#0a0d10',
    fullApertureHandoffBlend: 0.80,
  },
  sniper_scope: {
    opticKind: 'sniper_scope',
    reticleStyleId: 'ffp_mil_tree',
    displayLabel: '3-12x FFP MIL',
    magnificationLabel: '12.0x',
    isMagnifiedScope: true,
    // Expansive precision sniper ocular aperture (~86% of viewport height, strictly circular!)
    apertureFractionOfMinDim: 0.86,
    bezelThicknessPx: 16,
    supportsIllumination: true,
    illuminationHex: '#ff3b2c',
    etchedHex: '#090c0f',
    fullApertureHandoffBlend: 0.80,
  },
};

export function getOpticViewingSpec(opticKind: SightOpticKind): OpticViewingSpec {
  return OPTIC_VIEWING_SPECS[opticKind] ?? OPTIC_VIEWING_SPECS.irons;
}

export interface ScopeViewportGeometry {
  opticKind: SightOpticKind;
  isMagnifiedScope: boolean;
  /** Guaranteed strictly circular viewing window width === height (zero stretching/ovalizing) */
  apertureDiameterPx: number;
  apertureRadiusPx: number;
  centerX: number;
  centerY: number;
  /** Fraction of viewport min dimension occupied by clear viewing aperture */
  usableDiameterFraction: number;
  /** Crisp anti-aliased stroke scale tuned for resolution & graphics tier */
  fineStrokePx: number;
  mediumStrokePx: number;
  bezelThicknessPx: number;
  /** Subtle illumination opacity & glow radius (never overbright or washed out) */
  illuminationOpacity: number;
  glowRadiusPx: number;
}

/**
 * Computes aspect-ratio-safe, strictly circular optical viewport framing & crisp reticle
 * metrics for any landscape screen size (wide desktop 1440x900, phone short landscape 844x390, etc.)
 * and graphics quality tier (`low` / `medium` / `high`).
 */
export function computeScopeViewportGeometry(
  opticKind: SightOpticKind,
  viewportWidth: number,
  viewportHeight: number,
  qualityTier: TextureQualityTier = 'medium',
  brightness: ReticleBrightnessLevel = 2
): ScopeViewportGeometry {
  const safeW = Math.max(320, Number.isFinite(viewportWidth) ? viewportWidth : 1280);
  const safeH = Math.max(240, Number.isFinite(viewportHeight) ? viewportHeight : 720);
  const minDim = Math.min(safeW, safeH);
  const spec = getOpticViewingSpec(opticKind);

  // Strictly circular aperture sized cleanly from minDim (never clips vertically or stretches horizontally!)
  const maxSafeDiameter = Math.min(minDim * 0.90, safeW * 0.84);
  const rawDiameter = minDim * spec.apertureFractionOfMinDim;
  const apertureDiameterPx = Math.round(Math.min(maxSafeDiameter, rawDiameter));
  const apertureRadiusPx = apertureDiameterPx * 0.5;

  // Keep reticle line thickness legible on compact Android screens while razor-sharp on desktop
  const resScale = Math.max(0.78, Math.min(1.15, minDim / 760));
  const tierLineBoost = qualityTier === 'low' ? 1.08 : 1.0;
  const fineStrokePx = Number((1.15 * resScale * tierLineBoost).toFixed(2));
  const mediumStrokePx = Number((2.05 * resScale * tierLineBoost).toFixed(2));
  const bezelThicknessPx = Math.max(8, Math.round(spec.bezelThicknessPx * resScale));

  const illumTable: Record<ReticleBrightnessLevel, number> = {
    0: 0,
    1: 0.52,
    2: 0.82,
    3: 0.96,
  };
  const glowTable: Record<ReticleBrightnessLevel, number> = {
    0: 0,
    1: 1.5,
    2: 3.0,
    3: 4.5,
  };

  return {
    opticKind,
    isMagnifiedScope: spec.isMagnifiedScope,
    apertureDiameterPx,
    apertureRadiusPx,
    centerX: safeW * 0.5,
    centerY: safeH * 0.5,
    usableDiameterFraction: apertureDiameterPx / minDim,
    fineStrokePx,
    mediumStrokePx,
    bezelThicknessPx,
    illuminationOpacity: spec.supportsIllumination ? illumTable[brightness] : 0,
    glowRadiusPx: spec.supportsIllumination && qualityTier !== 'low' ? glowTable[brightness] : 0,
  };
}
