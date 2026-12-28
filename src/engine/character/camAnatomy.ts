import * as THREE from 'three';

/**
 * Pure anatomical proportion model for Cam Jones (1.82m athletic tactical operator).
 * Used to drive sculpted vertex geometry for skull/face, facial morph targets, torso,
 * limbs, hands, and boots while guaranteeing strict bottom-center grounding (sole === 0.00m).
 */

export const CAM_ANATOMY = {
  totalHeightM: 1.82,
  pelvisY: 0.96,
  hipOffsetY: -0.06,
  thighLenM: 0.43,
  shinLenM: 0.38,
  ankleToSoleBottomM: 0.09,

  // Grounded masculine cranial & facial proportions matching Cam Jones's portrait
  // (compact natural cranial vault, broad parietal breadth, strong brow, cheekbones & rounded square jaw)
  headHeightM: 0.208,
  headWidthM: 0.172,
  headDepthM: 0.204,
  interpupillaryDistM: 0.064, // realistic 64mm IPD
  eyeYInHeadM: 0.104,
  noseTipYInHeadM: 0.068,
  mouthYInHeadM: 0.039,
  jawWidthM: 0.144,

  // Athletic shoulder-to-waist ratio (~1.44)
  shoulderHalfWidthM: 0.232,
  chestHalfWidthM: 0.194,
  waistHalfWidthM: 0.154,
  hipHalfWidthM: 0.165,

  // Arm & 5-fingered hand proportions
  upperArmLenM: 0.285,
  forearmLenM: 0.26,
  palmLenM: 0.082,
  fingerLenM: 0.068,
} as const;

export const CAM_FACIAL_MORPH_NAMES = [
  'blinkL',
  'blinkR',
  'browFurrow',
  'browRaise',
  'jawOpen',
  'smile',
  'grimace',
] as const;

export type CamFacialMorphName = (typeof CAM_FACIAL_MORPH_NAMES)[number];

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
 * Produces natural masculine cranium (compact natural dome, zero egg-pinching), sculpted temples,
 * defined supraorbital brow ridge, recessed orbital sockets, cheekbones, straight nasal bridge +
 * alar nostrils, defined lips, and a broad athletic mandibular jawline & rounded chin.
 */
export function sculptCamHeadPoint(nx: number, ny: number, nz: number): { x: number; y: number; z: number } {
  // Balanced masculine cranial ellipsoid: wider parietal/temporal breadth, compact natural crown height
  let x = nx * 0.086;
  let y = ny * 0.1035;
  let z = nz * 0.1025;

  const absX = Math.abs(nx);

  // 1. Cranial vault & shaved athletic scalp contour (ny > 0.15)
  if (ny > 0.15) {
    const crownT = Math.min(1, (ny - 0.15) / 0.85);
    // Natural adult male parietal fullness + subtle vertex flattening (eliminates tall/pointy egg top)
    const domeFlatten = Math.pow(crownT, 1.85);
    y -= domeFlatten * 0.0062;
    x *= 1.0 + Math.sin(crownT * Math.PI) * 0.042 - Math.pow(crownT, 3.0) * 0.018;
    if (nz < 0) {
      // Natural occipital fullness in back of skull for clean side-profile balance
      z -= Math.sin(crownT * Math.PI) * 0.0115 * Math.abs(nz);
    } else {
      // Smooth athletic forehead slope rather than bulbous protrusion
      z -= Math.pow(crownT, 1.9) * 0.0045 * nz;
    }
  }

  // 2. Cleanly sculpted temporal planes above outer brow
  const templeMask =
    Math.exp(-Math.pow((ny - 0.24) / 0.20, 2)) *
    Math.exp(-Math.pow((nz - 0.22) / 0.38, 2)) *
    Math.max(0, absX - 0.52);
  x -= Math.sign(nx) * templeMask * 0.0085;

  // 3. Lower face & broad masculine mandibular jawline (ny < 0.08)
  if (ny < 0.08) {
    const lowT = Math.min(1, (0.08 - ny) / 1.08);
    // Broad gonial jaw corners and full lower chin width (prevents narrow/pointed V-chin)
    const jawCorner =
      Math.exp(-Math.pow((ny + 0.44) / 0.26, 2)) *
      Math.exp(-Math.pow((nz - 0.08) / 0.48, 2));
    const lowerChinBreadth =
      Math.exp(-Math.pow((ny + 0.72) / 0.22, 2)) *
      Math.max(0, nz + 0.15);
    x *= 1.0 - lowT * 0.17 + jawCorner * 0.15 + lowerChinBreadth * 0.07;

    // Pull under-occiput smoothly into neck
    if (nz < -0.1) {
      z += lowT * Math.abs(nz) * 0.036;
    }
    // Broad, rounded-square masculine chin projection
    if (nz > 0.25 && ny < -0.48) {
      const chinMask =
        Math.exp(-Math.pow(absX / 0.44, 2)) *
        Math.exp(-Math.pow((ny + 0.78) / 0.23, 2));
      z += chinMask * 0.0145;
      y -= chinMask * 0.0025;
    }
  }

  // 4. Front facial planes (nz > 0.05)
  if (nz > 0.05) {
    // Broad natural forehead plane
    const forehead =
      Math.exp(-Math.pow((ny - 0.45) / 0.24, 2)) *
      Math.exp(-Math.pow(absX / 0.60, 2)) *
      Math.max(0, nz);
    z += forehead * 0.0052;

    // Defined supraorbital brow ridge (focused masculine brow arch)
    const brow =
      Math.exp(-Math.pow((ny - 0.19) / 0.078, 2)) *
      Math.exp(-Math.pow(absX / 0.52, 2)) *
      Math.max(0, nz);
    z += brow * 0.012;

    // Subtle glabella vertical focus fold between brows
    const glabella =
      Math.exp(-Math.pow(absX / 0.065, 2)) *
      Math.exp(-Math.pow((ny - 0.17) / 0.07, 2)) *
      Math.max(0, nz - 0.65);
    z -= glabella * 0.0032;

    // Recessed orbital eye sockets (left & right around absX ~ 0.32, ny ~ 0.03)
    const eyeSocket =
      Math.exp(-Math.pow((absX - 0.32) / 0.155, 2)) *
      Math.exp(-Math.pow((ny - 0.03) / 0.105, 2)) *
      Math.max(0, nz);
    z -= eyeSocket * 0.017;

    // Zygomatic cheekbones (sculptural malar plane below outer eyes)
    const cheekBone =
      Math.exp(-Math.pow((absX - 0.49) / 0.22, 2)) *
      Math.exp(-Math.pow((ny + 0.14) / 0.14, 2)) *
      Math.max(0, nz - 0.16);
    z += cheekBone * 0.013;
    x += Math.sign(nx) * cheekBone * 0.008;

    // Sculpted straight nasal bridge, tip & alar wings
    const noseBridge =
      Math.exp(-Math.pow(absX / 0.102, 2)) *
      Math.exp(-Math.pow((ny + 0.06) / 0.165, 2)) *
      Math.max(0, nz - 0.55);
    z += noseBridge * 0.025;

    const noseTip =
      Math.exp(-Math.pow(absX / 0.112, 2)) *
      Math.exp(-Math.pow((ny + 0.23) / 0.084, 2)) *
      Math.max(0, nz - 0.6);
    z += noseTip * 0.024;
    y -= noseTip * 0.0022;

    const nostrilWing =
      Math.exp(-Math.pow((absX - 0.128) / 0.070, 2)) *
      Math.exp(-Math.pow((ny + 0.265) / 0.058, 2)) *
      Math.max(0, nz - 0.62);
    z += nostrilWing * 0.0115;
    x += Math.sign(nx) * nostrilWing * 0.0046;

    // Subtle nostril under-recesses for close-up anatomical realism
    const nostrilHole =
      Math.exp(-Math.pow((absX - 0.085) / 0.042, 2)) *
      Math.exp(-Math.pow((ny + 0.295) / 0.026, 2)) *
      Math.max(0, nz - 0.72);
    z -= nostrilHole * 0.006;
    y += nostrilHole * 0.002;

    // Upper & lower lip contour
    const upperLip =
      Math.exp(-Math.pow(absX / 0.22, 2)) *
      Math.exp(-Math.pow((ny + 0.43) / 0.045, 2)) *
      Math.max(0, nz - 0.55);
    z += upperLip * 0.009;

    const mouthCrease =
      Math.exp(-Math.pow(absX / 0.21, 2)) *
      Math.exp(-Math.pow((ny + 0.48) / 0.024, 2)) *
      Math.max(0, nz - 0.55);
    z -= mouthCrease * 0.0065;

    const lowerLip =
      Math.exp(-Math.pow(absX / 0.19, 2)) *
      Math.exp(-Math.pow((ny + 0.53) / 0.048, 2)) *
      Math.max(0, nz - 0.55);
    z += lowerLip * 0.008;

    // Mentolabial crease below lower lip
    const chinCrease =
      Math.exp(-Math.pow(absX / 0.24, 2)) *
      Math.exp(-Math.pow((ny + 0.62) / 0.055, 2)) *
      Math.max(0, nz - 0.5);
    z -= chinCrease * 0.0065;
  }

  // Offset vertically so head pivot sits cleanly at base of skull/upper neck
  return { x, y: y + 0.102, z };
}

/**
 * Generates genuine Three.js morph target position attributes for Cam Jones's sculpted head mesh.
 * Each morph target stores deformed absolute vertex positions (matching Three.js morphTargetsRelative = false)
 * for: blinkL, blinkR, browFurrow, browRaise, jawOpen, smile, grimace.
 */
export function buildCamHeadMorphAttributes(
  unitNormals: Float32Array,
  basePositions: Float32Array
): THREE.Float32BufferAttribute[] {
  const count = basePositions.length / 3;
  const targetArrays: Record<CamFacialMorphName, Float32Array> = {
    blinkL: new Float32Array(basePositions),
    blinkR: new Float32Array(basePositions),
    browFurrow: new Float32Array(basePositions),
    browRaise: new Float32Array(basePositions),
    jawOpen: new Float32Array(basePositions),
    smile: new Float32Array(basePositions),
    grimace: new Float32Array(basePositions),
  };

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const nx = unitNormals[i3];
    const ny = unitNormals[i3 + 1];
    const nz = unitNormals[i3 + 2];
    const absX = Math.abs(nx);

    if (nz <= 0.1) continue;
    const frontFactor = Math.min(1, (nz - 0.1) / 0.45);

    // 1. blinkL / blinkR: subtle upper orbital skin descent around eye socket
    const leftEyeMask =
      Math.exp(-Math.pow((nx - 0.32) / 0.14, 2)) *
      Math.exp(-Math.pow((ny - 0.09) / 0.08, 2)) *
      frontFactor;
    if (leftEyeMask > 0.01) {
      targetArrays.blinkL[i3 + 1] -= leftEyeMask * 0.0042;
      targetArrays.blinkL[i3 + 2] += leftEyeMask * 0.0012;
    }

    const rightEyeMask =
      Math.exp(-Math.pow((nx + 0.32) / 0.14, 2)) *
      Math.exp(-Math.pow((ny - 0.09) / 0.08, 2)) *
      frontFactor;
    if (rightEyeMask > 0.01) {
      targetArrays.blinkR[i3 + 1] -= rightEyeMask * 0.0042;
      targetArrays.blinkR[i3 + 2] += rightEyeMask * 0.0012;
    }

    // 2. browFurrow: inner brow knit downward & inward across glabella
    const innerBrowMask =
      Math.exp(-Math.pow(absX / 0.34, 2)) *
      Math.exp(-Math.pow((ny - 0.20) / 0.09, 2)) *
      frontFactor;
    if (innerBrowMask > 0.01) {
      targetArrays.browFurrow[i3] -= Math.sign(nx) * innerBrowMask * 0.0032;
      targetArrays.browFurrow[i3 + 1] -= innerBrowMask * 0.0052;
      targetArrays.browFurrow[i3 + 2] += innerBrowMask * 0.0022;
    }

    // 3. browRaise: brow & lower forehead lift
    const browRaiseMask =
      Math.exp(-Math.pow(absX / 0.48, 2)) *
      Math.exp(-Math.pow((ny - 0.24) / 0.14, 2)) *
      frontFactor;
    if (browRaiseMask > 0.01) {
      targetArrays.browRaise[i3 + 1] += browRaiseMask * 0.0058;
      targetArrays.browRaise[i3 + 2] += browRaiseMask * 0.0014;
    }

    // 4. jawOpen: smooth lower mandible, lower lip & chin hinged drop
    if (ny < -0.44) {
      const jawT = Math.min(1, (-0.44 - ny) / 0.48);
      const jawFront = Math.min(1, Math.max(0, (nz + 0.15) / 0.85));
      const jawWeight = jawT * jawFront;
      targetArrays.jawOpen[i3 + 1] -= jawWeight * 0.0145;
      targetArrays.jawOpen[i3 + 2] -= jawWeight * 0.0038;
    }

    // 5. smile: zygomatic cheek lift + mouth corner outward/upward pull
    const mouthCornerMask =
      Math.exp(-Math.pow((absX - 0.24) / 0.14, 2)) *
      Math.exp(-Math.pow((ny + 0.46) / 0.10, 2)) *
      frontFactor;
    const cheekLiftMask =
      Math.exp(-Math.pow((absX - 0.44) / 0.20, 2)) *
      Math.exp(-Math.pow((ny + 0.16) / 0.14, 2)) *
      frontFactor;
    if (mouthCornerMask > 0.01 || cheekLiftMask > 0.01) {
      targetArrays.smile[i3] += Math.sign(nx) * mouthCornerMask * 0.0042;
      targetArrays.smile[i3 + 1] += mouthCornerMask * 0.0046 + cheekLiftMask * 0.0032;
      targetArrays.smile[i3 + 2] += cheekLiftMask * 0.0024 - mouthCornerMask * 0.0018;
    }

    // 6. grimace: tense jaw clench + upper cheek/nasolabial tightening during recoil/stern
    const grimaceMask =
      Math.exp(-Math.pow((absX - 0.26) / 0.18, 2)) *
      Math.exp(-Math.pow((ny + 0.36) / 0.14, 2)) *
      frontFactor;
    if (grimaceMask > 0.01) {
      targetArrays.grimace[i3] += Math.sign(nx) * grimaceMask * 0.0030;
      targetArrays.grimace[i3 + 1] -= grimaceMask * 0.0022;
      targetArrays.grimace[i3 + 2] -= grimaceMask * 0.0024;
    }
  }

  return CAM_FACIAL_MORPH_NAMES.map((name) => {
    const attr = new THREE.Float32BufferAttribute(targetArrays[name], 3);
    attr.name = name;
    return attr;
  });
}
