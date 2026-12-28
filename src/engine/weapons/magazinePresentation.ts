/**
 * Per-weapon Magazine Presentation & Grip-Channel Extraction Metadata.
 *
 * Ensures every handgun (`sig_m17`, `glock_19`, `beretta_m9`) and the grip-fed `hk_mp7a2`
 * uses its own distinct exterior magazine dimensions, grip rake angle, visible magwell seating,
 * and angled extraction vector (`extractAxisLocal`) so magazines slide cleanly out of and back
 * into their visible grip openings with zero grip-wall penetration in both 1P and 3P.
 */

export type MagazineAssetId =
  | 'sig_m17_mag'
  | 'glock_19_mag'
  | 'beretta_m9_mag'
  | 'mp7a2_pdw_mag'
  | 'rifle_box_mag'
  | 'shotgun_tube'
  | 'lmg_belt_box';

export interface MagazinePresentationSpec {
  weaponId: string;
  assetId: MagazineAssetId;
  /** True when the magazine feeds directly through the pistol grip channel */
  isGripFed: boolean;
  /** Positive X rotation (rad) aligning local -Y magazine axis along the grip channel (downward & rearward) */
  gripRakeRad: number;
  /** Unit extraction direction in weapon local space: [0, -cos(rake), -sin(rake)] */
  extractAxisLocal: readonly [number, number, number];
  /** Top of grip frontstrap/backstrap anchor for frame alignment */
  gripTopY: number;
  /** Bottom heel opening Y of the grip magwell in weapon local space */
  magwellBottomY: number;
  /** Center Z of the seated magazine body at the grip mid-point */
  seatedCenterY: number;
  seatedCenterZ: number;
  /** Exterior magazine body dimensions (meters) */
  magWidthM: number;
  magDepthM: number;
  magLengthStdM: number;
  magLengthExtM: number;
  basepadWidthScale: number;
  basepadHeightM: number;
  basepadDepthM: number;
  /** Distance along extractAxisLocal required to completely clear the grip opening (meters) */
  clearDistanceM: number;
  /** Total reload extraction travel distance along extractAxisLocal (meters) */
  totalDropDistanceM: number;
}

function makeExtractAxis(rakeRad: number): readonly [number, number, number] {
  return [0, -Math.cos(rakeRad), -Math.sin(rakeRad)];
}

/**
 * Per-weapon handgun & grip-fed PDW visual attachment & extraction specs.
 * Each handgun has its own distinctive grip rake angle, magazine width/depth,
 * magwell bottom opening, and basepad geometry.
 */
export const GRIP_FED_MAGAZINE_SPECS: Record<string, MagazinePresentationSpec> = {
  sig_m17: {
    weaponId: 'sig_m17',
    assetId: 'sig_m17_mag',
    isGripFed: true,
    gripRakeRad: 0.295, // ~16.9° SIG P320/M17 modular polymer grip angle
    extractAxisLocal: makeExtractAxis(0.295),
    gripTopY: -0.008,
    magwellBottomY: -0.106,
    seatedCenterY: -0.056,
    seatedCenterZ: -0.062,
    magWidthM: 0.0225,
    magDepthM: 0.032,
    magLengthStdM: 0.108,
    magLengthExtM: 0.146,
    basepadWidthScale: 1.24,
    basepadHeightM: 0.014,
    basepadDepthM: 0.044,
    clearDistanceM: 0.118,
    totalDropDistanceM: 0.162,
  },
  glock_19: {
    weaponId: 'glock_19',
    assetId: 'glock_19_mag',
    isGripFed: true,
    gripRakeRad: 0.355, // ~20.3° iconic steeper Glock grip angle
    extractAxisLocal: makeExtractAxis(0.355),
    gripTopY: -0.008,
    magwellBottomY: -0.098,
    seatedCenterY: -0.052,
    seatedCenterZ: -0.060,
    magWidthM: 0.0228,
    magDepthM: 0.033,
    magLengthStdM: 0.100,
    magLengthExtM: 0.138,
    basepadWidthScale: 1.18,
    basepadHeightM: 0.011,
    basepadDepthM: 0.041,
    clearDistanceM: 0.112,
    totalDropDistanceM: 0.156,
  },
  beretta_m9: {
    weaponId: 'beretta_m9',
    assetId: 'beretta_m9_mag',
    isGripFed: true,
    gripRakeRad: 0.245, // ~14.0° classic steeper-vertical alloy Beretta 92/M9 grip
    extractAxisLocal: makeExtractAxis(0.245),
    gripTopY: -0.008,
    magwellBottomY: -0.108,
    seatedCenterY: -0.057,
    seatedCenterZ: -0.060,
    magWidthM: 0.0205,
    magDepthM: 0.0315,
    magLengthStdM: 0.109,
    magLengthExtM: 0.142,
    basepadWidthScale: 1.28,
    basepadHeightM: 0.010,
    basepadDepthM: 0.042,
    clearDistanceM: 0.120,
    totalDropDistanceM: 0.164,
  },
  hk_mp7a2: {
    weaponId: 'hk_mp7a2',
    assetId: 'mp7a2_pdw_mag',
    isGripFed: true,
    gripRakeRad: 0.215, // ~12.3° HK MP7A2 slim through-grip PDW magazine channel
    extractAxisLocal: makeExtractAxis(0.215),
    gripTopY: -0.004,
    magwellBottomY: -0.108,
    seatedCenterY: -0.098,
    seatedCenterZ: -0.038,
    magWidthM: 0.0205,
    magDepthM: 0.0285,
    magLengthStdM: 0.205,
    magLengthExtM: 0.258,
    basepadWidthScale: 1.32,
    basepadHeightM: 0.015,
    basepadDepthM: 0.036,
    clearDistanceM: 0.132,
    totalDropDistanceM: 0.185,
  },
};

export function getMagazinePresentationSpec(
  weaponId: string,
  category?: string
): MagazinePresentationSpec {
  const dedicated = GRIP_FED_MAGAZINE_SPECS[weaponId];
  if (dedicated) return dedicated;

  if (category === 'shotgun') {
    return {
      weaponId,
      assetId: 'shotgun_tube',
      isGripFed: false,
      gripRakeRad: 0,
      extractAxisLocal: [0, -1, 0],
      gripTopY: -0.01,
      magwellBottomY: -0.03,
      seatedCenterY: 0,
      seatedCenterZ: 0.1,
      magWidthM: 0.024,
      magDepthM: 0.024,
      magLengthStdM: 0.3,
      magLengthExtM: 0.36,
      basepadWidthScale: 1,
      basepadHeightM: 0,
      basepadDepthM: 0,
      clearDistanceM: 0,
      totalDropDistanceM: 0,
    };
  }

  if (weaponId === 'm240b') {
    return {
      weaponId,
      assetId: 'lmg_belt_box',
      isGripFed: false,
      gripRakeRad: 0,
      extractAxisLocal: [0, -1, 0],
      gripTopY: -0.02,
      magwellBottomY: -0.08,
      seatedCenterY: -0.08,
      seatedCenterZ: 0.04,
      magWidthM: 0.105,
      magDepthM: 0.12,
      magLengthStdM: 0.14,
      magLengthExtM: 0.14,
      basepadWidthScale: 1,
      basepadHeightM: 0.01,
      basepadDepthM: 0.12,
      clearDistanceM: 0.11,
      totalDropDistanceM: 0.15,
    };
  }

  // Standard vertical/slightly-raked rifle/SMG magwell
  return {
    weaponId,
    assetId: 'rifle_box_mag',
    isGripFed: false,
    gripRakeRad: 0,
    extractAxisLocal: [0, -1, 0],
    gripTopY: -0.01,
    magwellBottomY: -0.04,
    seatedCenterY: -0.1,
    seatedCenterZ: 0.06,
    magWidthM: 0.026,
    magDepthM: 0.06,
    magLengthStdM: 0.185,
    magLengthExtM: 0.225,
    basepadWidthScale: 1.15,
    basepadHeightM: 0.009,
    basepadDepthM: 0.062,
    clearDistanceM: 0.11,
    totalDropDistanceM: 0.145,
  };
}

/**
 * Computes the local magazine translation offset for reload extraction/insertion (`amount01` in 0..1).
 *
 * CRITICAL INVARIANT:
 * For grip-fed handguns and MP7A2, the magazine travels strictly along `extractAxisLocal`
 * `[0, -cos(gripRakeRad), -sin(gripRakeRad)]` through the entire grip-clearance segment
 * (`0 -> clearDistanceM`) so it NEVER passes through the front or rear walls of the grip!
 * Only after clearing the grip opening does it add a tiny natural downward pull-away.
 */
export function computeMagazineDropOffsetLocal(
  spec: MagazinePresentationSpec,
  amount01: number
): [number, number, number] {
  const t = Math.max(0, Math.min(1, Number.isFinite(amount01) ? amount01 : 0));
  if (t <= 0 || spec.totalDropDistanceM <= 0) {
    return [0, 0, 0];
  }

  const dist = t * spec.totalDropDistanceM;
  const [ax, ay, az] = spec.extractAxisLocal;

  // Strictly collinear with grip channel until magazine has cleared magwell opening
  let ox = ax * dist;
  let oy = ay * dist;
  let oz = az * dist;

  if (spec.isGripFed && dist > spec.clearDistanceM) {
    // Once clear of the grip opening, apply subtle natural downward drop away from grip
    const postClear = dist - spec.clearDistanceM;
    oy -= postClear * 0.18;
  }

  return [ox, oy, oz];
}

/**
 * Evaluates perpendicular drift (meters) of the magazine translation vector away from the grip channel
 * axis while the magazine is still inside the grip (`dist <= clearDistanceM`).
 * Must be ~0 (< 0.0005m) to guarantee zero grip-wall clipping!
 */
export function computeGripChannelPerpendicularDrift(
  spec: MagazinePresentationSpec,
  amount01: number
): number {
  const [ox, oy, oz] = computeMagazineDropOffsetLocal(spec, amount01);
  const [ax, ay, az] = spec.extractAxisLocal;
  const proj = ox * ax + oy * ay + oz * az;
  const px = ox - ax * proj;
  const py = oy - ay * proj;
  const pz = oz - az * proj;
  return Math.hypot(px, py, pz);
}
