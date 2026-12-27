/**
 * Pure anatomical proportion model for Cam Jones (1.82m athletic tactical operator).
 * Used to drive sculpted vertex geometry for skull/face, torso, limbs, hands, and boots
 * while guaranteeing strict bottom-center grounding (boot sole bottom === 0.00m).
 */

export const CAM_ANATOMY = {
  totalHeightM: 1.82,
  pelvisY: 0.96,
  hipOffsetY: -0.06,
  thighLenM: 0.43,
  shinLenM: 0.38,
  ankleToSoleBottomM: 0.09,

  // Cranial & facial proportions matching Cam Jones's reference portrait
  headHeightM: 0.228,
  headWidthM: 0.162, // athletic mesocephalic male cranium
  headDepthM: 0.204,
  interpupillaryDistM: 0.064, // realistic 64mm IPD
  eyeYInHeadM: 0.106,
  noseTipYInHeadM: 0.066,
  mouthYInHeadM: 0.036,
  jawWidthM: 0.128,

  // Athletic shoulder-to-waist ratio (~1.42)
  shoulderHalfWidthM: 0.228,
  chestHalfWidthM: 0.192,
  waistHalfWidthM: 0.154,
  hipHalfWidthM: 0.164,

  // Arm & 5-fingered hand proportions
  upperArmLenM: 0.285,
  forearmLenM: 0.26,
  palmLenM: 0.082,
  fingerLenM: 0.068,
} as const;

export function computeStandingSoleBottomY(): number {
  return (
    CAM_ANATOMY.pelvisY +
    CAM_ANATOMY.hipOffsetY -
    CAM_ANATOMY.thighLenM -
    CAM_ANATOMY.shinLenM -
    CAM_ANATOMY.ankleToSoleBottomM
  );
}

/**
 * Evaluates sculpted anatomical vertex offset for Cam's human head mesh.
 * Input (nx, ny, nz) is unit-sphere direction where +Z is forward (face), +Y is crown, +X is left.
 * Produces organic human skull dome, flattened temples, supraorbital brow ridge,
 * recessed eye sockets, zygomatic cheekbones, bridge & alar nose, philtrum/lips,
 * strong masculine jawline, chin, and occipital back-of-skull curve.
 */
export function sculptCamHeadPoint(nx: number, ny: number, nz: number): { x: number; y: number; z: number } {
  // Base cranial ellipsoid (slightly narrower width, taller crown, deeper occiput)
  let x = nx * 0.081;
  let y = ny * 0.114;
  let z = nz * 0.102;

  const absX = Math.abs(nx);

  // 1. Cranial vault & shaved athletic scalp contour (ny > 0.2)
  if (ny > 0.15) {
    // Slightly fuller upper-back parietal/occipital skull, gently tapered forehead
    const crownT = Math.min(1, (ny - 0.15) / 0.85);
    x *= 1.0 - crownT * 0.04;
    if (nz < 0) {
      // Natural occipital curve in back
      z -= Math.sin(crownT * Math.PI) * 0.008 * Math.abs(nz);
    }
  }

  // 2. Flattened temples (sides above eyes)
  const templeMask = Math.exp(-Math.pow((ny - 0.22) / 0.22, 2)) * Math.exp(-Math.pow((nz - 0.25) / 0.42, 2)) * Math.max(0, absX - 0.48);
  x -= Math.sign(nx) * templeMask * 0.011;

  // 3. Lower face taper & strong masculine mandibular jawline (ny < 0.05)
  if (ny < 0.08) {
    const lowT = Math.min(1, (0.08 - ny) / 1.08);
    // Taper gently toward chin while preserving angular gonial jaw corners
    const jawCorner = Math.exp(-Math.pow((ny + 0.44) / 0.24, 2)) * Math.exp(-Math.pow((nz - 0.08) / 0.48, 2));
    x *= 1.0 - lowT * 0.26 + jawCorner * 0.12;

    // Pull back the under-neck rear skull smoothly
    if (nz < -0.1) {
      z += lowT * Math.abs(nz) * 0.032;
    }
    // Project athletic chin slightly forward
    if (nz > 0.35 && ny < -0.52) {
      const chinMask = Math.exp(-Math.pow(absX / 0.32, 2)) * Math.exp(-Math.pow((ny + 0.78) / 0.22, 2));
      z += chinMask * 0.014;
      y -= chinMask * 0.005;
    }
  }

  // 4. Front facial planes (nz > 0.1)
  if (nz > 0.05) {
    // Flatter masculine forehead plane
    const forehead = Math.exp(-Math.pow((ny - 0.44) / 0.26, 2)) * Math.exp(-Math.pow(absX / 0.56, 2)) * Math.max(0, nz);
    z += forehead * 0.004;

    // Supraorbital brow ridge (prominent, focused brow matching Cam's photo)
    const brow = Math.exp(-Math.pow((ny - 0.19) / 0.085, 2)) * Math.exp(-Math.pow(absX / 0.52, 2)) * Math.max(0, nz);
    z += brow * 0.012;

    // Recessed orbital eye sockets (left & right around absX ~ 0.33, ny ~ 0.05)
    const eyeSocket =
      Math.exp(-Math.pow((absX - 0.32) / 0.16, 2)) *
      Math.exp(-Math.pow((ny - 0.04) / 0.11, 2)) *
      Math.max(0, nz);
    z -= eyeSocket * 0.016;

    // Zygomatic cheekbones (below outer eyes, sculptural athletic malar prominence)
    const cheekBone =
      Math.exp(-Math.pow((absX - 0.5) / 0.22, 2)) *
      Math.exp(-Math.pow((ny + 0.14) / 0.14, 2)) *
      Math.max(0, nz - 0.2);
    z += cheekBone * 0.012;
    x += Math.sign(nx) * cheekBone * 0.007;

    // Sculpted straight nasal bridge & rounded nasal tip + alar nostrils
    const noseBridge =
      Math.exp(-Math.pow(absX / 0.105, 2)) *
      Math.exp(-Math.pow((ny + 0.07) / 0.17, 2)) *
      Math.max(0, nz - 0.55);
    z += noseBridge * 0.025;

    const noseTip =
      Math.exp(-Math.pow(absX / 0.11, 2)) *
      Math.exp(-Math.pow((ny + 0.24) / 0.085, 2)) *
      Math.max(0, nz - 0.6);
    z += noseTip * 0.024;
    y -= noseTip * 0.003;

    const nostrilWing =
      Math.exp(-Math.pow((absX - 0.13) / 0.07, 2)) *
      Math.exp(-Math.pow((ny + 0.27) / 0.06, 2)) *
      Math.max(0, nz - 0.62);
    z += nostrilWing * 0.011;
    x += Math.sign(nx) * nostrilWing * 0.004;

    // Upper & lower lip contour (subtle natural male mouth ridge)
    const upperLip =
      Math.exp(-Math.pow(absX / 0.22, 2)) *
      Math.exp(-Math.pow((ny + 0.44) / 0.045, 2)) *
      Math.max(0, nz - 0.55);
    z += upperLip * 0.009;

    const mouthCrease =
      Math.exp(-Math.pow(absX / 0.21, 2)) *
      Math.exp(-Math.pow((ny + 0.49) / 0.025, 2)) *
      Math.max(0, nz - 0.55);
    z -= mouthCrease * 0.006;

    const lowerLip =
      Math.exp(-Math.pow(absX / 0.19, 2)) *
      Math.exp(-Math.pow((ny + 0.54) / 0.048, 2)) *
      Math.max(0, nz - 0.55);
    z += lowerLip * 0.008;

    // Mentolabial crease below lower lip
    const chinCrease =
      Math.exp(-Math.pow(absX / 0.22, 2)) *
      Math.exp(-Math.pow((ny + 0.63) / 0.055, 2)) *
      Math.max(0, nz - 0.5);
    z -= chinCrease * 0.007;
  }

  // Offset vertically so head pivot sits cleanly at base of skull/upper neck
  return { x, y: y + 0.104, z };
}
