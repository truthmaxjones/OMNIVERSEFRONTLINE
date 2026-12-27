import * as THREE from 'three';

export const HUMANOID_BONE_NAMES = [
  'Pelvis',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'ShoulderL',
  'ElbowL',
  'WristL',
  'HandL',
  'ShoulderR',
  'ElbowR',
  'WristR',
  'HandR',
  'HipL',
  'KneeL',
  'AnkleL',
  'HipR',
  'KneeR',
  'AnkleR',
] as const;

export type HumanoidBoneName = (typeof HUMANOID_BONE_NAMES)[number];

export interface HumanoidSkeletonRig {
  rootBone: THREE.Bone;
  skeleton: THREE.Skeleton;
  bones: Record<HumanoidBoneName, THREE.Bone>;
  boneIndices: Record<HumanoidBoneName, number>;
  upperArmLength: number;
  lowerArmLength: number;
  thighLength: number;
  shinLength: number;
}

export interface SkinnedRingSpec {
  /** Y coordinate in bind-pose character space */
  y: number;
  rx: number;
  rz: number;
  zOff?: number;
  xOff?: number;
  /** Bone weight assignments (automatically normalized to sum to 1.0) */
  weights: Array<{ bone: HumanoidBoneName; weight: number }>;
}

/**
 * Creates a reusable 19-bone humanoid THREE.Bone + THREE.Skeleton hierarchy
 * calibrated to Cam Jones's 1.85m standing stature (boots grounded at y = 0).
 */
export function createHumanoidSkeletonRig(): HumanoidSkeletonRig {
  const makeBone = (name: HumanoidBoneName, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    return b;
  };

  const upperArmLength = 0.30;
  const lowerArmLength = 0.255;
  const thighLength = 0.425;
  const shinLength = 0.395;

  const Pelvis = makeBone('Pelvis', 0, 0.955, 0);
  const Spine = makeBone('Spine', 0, 0.135, 0);
  const Chest = makeBone('Chest', 0, 0.21, 0);
  const Neck = makeBone('Neck', 0, 0.185, 0);
  const Head = makeBone('Head', 0, 0.115, 0.008);

  const ShoulderL = makeBone('ShoulderL', 0.215, 0.135, 0);
  const ElbowL = makeBone('ElbowL', 0, -upperArmLength, 0);
  const WristL = makeBone('WristL', 0, -lowerArmLength, 0);
  const HandL = makeBone('HandL', 0, -0.025, 0);

  const ShoulderR = makeBone('ShoulderR', -0.215, 0.135, 0);
  const ElbowR = makeBone('ElbowR', 0, -upperArmLength, 0);
  const WristR = makeBone('WristR', 0, -lowerArmLength, 0);
  const HandR = makeBone('HandR', 0, -0.025, 0);

  const HipL = makeBone('HipL', 0.11, -0.055, 0);
  const KneeL = makeBone('KneeL', 0, -thighLength, 0);
  const AnkleL = makeBone('AnkleL', 0, -shinLength, 0);

  const HipR = makeBone('HipR', -0.11, -0.055, 0);
  const KneeR = makeBone('KneeR', 0, -thighLength, 0);
  const AnkleR = makeBone('AnkleR', 0, -shinLength, 0);

  // Assemble hierarchical bone tree
  Pelvis.add(Spine, HipL, HipR);
  Spine.add(Chest);
  Chest.add(Neck, ShoulderL, ShoulderR);
  Neck.add(Head);

  ShoulderL.add(ElbowL);
  ElbowL.add(WristL);
  WristL.add(HandL);

  ShoulderR.add(ElbowR);
  ElbowR.add(WristR);
  WristR.add(HandR);

  HipL.add(KneeL);
  KneeL.add(AnkleL);

  HipR.add(KneeR);
  KneeR.add(AnkleR);

  const bones: Record<HumanoidBoneName, THREE.Bone> = {
    Pelvis,
    Spine,
    Chest,
    Neck,
    Head,
    ShoulderL,
    ElbowL,
    WristL,
    HandL,
    ShoulderR,
    ElbowR,
    WristR,
    HandR,
    HipL,
    KneeL,
    AnkleL,
    HipR,
    KneeR,
    AnkleR,
  };

  const boneList = HUMANOID_BONE_NAMES.map((n) => bones[n]);
  const boneIndices = {} as Record<HumanoidBoneName, number>;
  HUMANOID_BONE_NAMES.forEach((n, idx) => {
    boneIndices[n] = idx;
  });

  Pelvis.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);

  return {
    rootBone: Pelvis,
    skeleton,
    bones,
    boneIndices,
    upperArmLength,
    lowerArmLength,
    thighLength,
    shinLength,
  };
}

/**
 * Builds a genuine THREE.SkinnedMesh from cross-section anatomical rings in bind pose
 * with normalized 4-influence skinIndex and skinWeight vertex attributes.
 */
export function createSkinnedAnatomicalLoft(
  rings: SkinnedRingSpec[],
  radialSegs: number,
  rig: HumanoidSkeletonRig,
  material: THREE.Material
): THREE.SkinnedMesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const indices: number[] = [];

  const cols = radialSegs + 1;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const v = rings.length > 1 ? r / (rings.length - 1) : 0;

    // Normalize up to 4 bone influences so sum === 1.0
    const sorted = [...ring.weights]
      .filter((w) => w.weight > 0)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 4);
    const totalW = sorted.reduce((acc, item) => acc + item.weight, 0) || 1;
    const bIdx = [0, 0, 0, 0];
    const bWt = [0, 0, 0, 0];
    for (let k = 0; k < sorted.length; k++) {
      bIdx[k] = rig.boneIndices[sorted[k].bone];
      bWt[k] = sorted[k].weight / totalW;
    }

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const theta = u * Math.PI * 2;
      const x = Math.cos(theta) * ring.rx + (ring.xOff ?? 0);
      const z = Math.sin(theta) * ring.rz + (ring.zOff ?? 0);
      positions.push(x, ring.y, z);
      uvs.push(u, v);
      skinIndices.push(bIdx[0], bIdx[1], bIdx[2], bIdx[3]);
      skinWeights.push(bWt[0], bWt[1], bWt[2], bWt[3]);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.frustumCulled = false;
  mesh.bind(rig.skeleton);
  return mesh;
}

export interface TwoBoneIKResult {
  elbowPos: THREE.Vector3;
  handPos: THREE.Vector3;
  clampedDistance: number;
  /** Bend angle at the elbow joint (radians, 0 = straight, >0 = flexed) */
  elbowFlexRad: number;
}

/**
 * Analytical 2-bone IK solver (law of cosines with pole vector elbow plane).
 * Pure math — safe for unit testing and zero-allocation per-frame arm solving.
 */
export function solveTwoBoneIK(
  rootPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  poleHintPos: THREE.Vector3,
  upperLen: number,
  lowerLen: number
): TwoBoneIKResult {
  const toTarget = new THREE.Vector3().subVectors(targetPos, rootPos);
  const rawDist = toTarget.length();
  const minDist = Math.abs(upperLen - lowerLen) + 0.008;
  const maxDist = upperLen + lowerLen - 0.004;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));

  const dir =
    rawDist > 1e-6 ? toTarget.clone().divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);

  // Law of cosines for shoulder angle alpha (angle between root->target and root->elbow)
  const cosAlpha = Math.max(
    -1,
    Math.min(1, (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist))
  );
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  // Law of cosines for interior elbow angle gamma -> flex = PI - gamma
  const cosGamma = Math.max(
    -1,
    Math.min(
      1,
      (upperLen * upperLen + lowerLen * lowerLen - dist * dist) / (2 * upperLen * lowerLen)
    )
  );
  const elbowFlexRad = Math.PI - Math.acos(cosGamma);

  // Project poleHint onto plane perpendicular to dir
  const toPole = new THREE.Vector3().subVectors(poleHintPos, rootPos);
  const proj = dir.clone().multiplyScalar(toPole.dot(dir));
  const bendAxis = toPole.sub(proj);
  if (bendAxis.lengthSq() < 1e-6) {
    bendAxis.set(0, 0, -1);
  } else {
    bendAxis.normalize();
  }

  const elbowPos = rootPos
    .clone()
    .addScaledVector(dir, upperLen * cosAlpha)
    .addScaledVector(bendAxis, upperLen * sinAlpha);
  const handPos = rootPos.clone().addScaledVector(dir, dist);

  return {
    elbowPos,
    handPos,
    clampedDistance: dist,
    elbowFlexRad,
  };
}

// Reusable scratch vectors & quaternions for zero-GC runtime IK bone application
const _shoulderW = new THREE.Vector3();
const _parentQuatW = new THREE.Quaternion();
const _invParentQuat = new THREE.Quaternion();
const _desiredUpperDirW = new THREE.Vector3();
const _desiredLowerDirW = new THREE.Vector3();
const _localUpperDir = new THREE.Vector3();
const _localLowerDir = new THREE.Vector3();
const _downAxis = new THREE.Vector3(0, -1, 0);
const _upperQuat = new THREE.Quaternion();
const _lowerQuat = new THREE.Quaternion();

/**
 * Applies analytical 2-bone IK directly to a live shoulder -> elbow -> wrist chain
 * in Three.js Bone space so Cam's support hand locks onto weapon foregrip anchors.
 */
export function applyArmTwoBoneIK(
  shoulderBone: THREE.Bone,
  elbowBone: THREE.Bone,
  targetWorld: THREE.Vector3,
  poleWorld: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  blendWeight = 1.0
): void {
  if (blendWeight <= 0.001) return;
  const parent = shoulderBone.parent;
  if (!parent) return;

  parent.updateWorldMatrix(true, false);
  shoulderBone.getWorldPosition(_shoulderW);
  const solved = solveTwoBoneIK(_shoulderW, targetWorld, poleWorld, upperLen, lowerLen);

  // 1. Orient shoulderBone so its local -Y axis points along shoulder -> elbow
  parent.getWorldQuaternion(_parentQuatW);
  _invParentQuat.copy(_parentQuatW).invert();
  _desiredUpperDirW.subVectors(solved.elbowPos, _shoulderW).normalize();
  _localUpperDir.copy(_desiredUpperDirW).applyQuaternion(_invParentQuat).normalize();
  _upperQuat.setFromUnitVectors(_downAxis, _localUpperDir);

  if (blendWeight >= 0.999) {
    shoulderBone.quaternion.copy(_upperQuat);
  } else {
    shoulderBone.quaternion.slerp(_upperQuat, blendWeight);
  }
  shoulderBone.updateWorldMatrix(true, false);

  // 2. Orient elbowBone so its local -Y axis points along elbow -> hand
  shoulderBone.getWorldQuaternion(_parentQuatW);
  _invParentQuat.copy(_parentQuatW).invert();
  _desiredLowerDirW.subVectors(solved.handPos, solved.elbowPos).normalize();
  _localLowerDir.copy(_desiredLowerDirW).applyQuaternion(_invParentQuat).normalize();
  _lowerQuat.setFromUnitVectors(_downAxis, _localLowerDir);

  if (blendWeight >= 0.999) {
    elbowBone.quaternion.copy(_lowerQuat);
  } else {
    elbowBone.quaternion.slerp(_lowerQuat, blendWeight);
  }
  elbowBone.updateWorldMatrix(true, true);
}
