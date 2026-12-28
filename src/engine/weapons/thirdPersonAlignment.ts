import * as THREE from 'three';
import { CharacterAnimPreset, WeaponCategory } from '../../types/game';
import { getWeaponExteriorSpec } from './weaponSpecs';

/**
 * Third-Person Weapon Coordinate & Alignment Conventions
 * ======================================================
 * 1. Character Root Frame (`camCharacter.root`):
 *    - +Z = Character forward (direction Cam faces)
 *    - +Y = Character up
 *    - +X = Character left (`shoulderL.x > 0`, `shoulderR.x < 0`)
 *
 * 2. Weapon Local Frame (`weapon.root`):
 *    - +Z = Muzzle forward (barrel axis)
 *    - +Y = Top rail / sights up
 *    - +X = Weapon left (when looking from buttstock toward muzzle)
 *    - `weapon.gripAnchor.position` = Pistol-grip palm contact center in weapon local space.
 *    - `weapon.foregripAnchor.position` = Support-hand grip center in weapon local space.
 *
 * 3. Hand & Mount Hierarchy:
 *    - `camCharacter.weaponMount` is a direct child of `handR` (`THREE.Bone`).
 *    - Every equipped 3P weapon is attached under `weaponMount` with identity local rotation
 *      and `weapon.root.position = -gripAnchor + palmOffsetLocal`, seating the pistol grip
 *      directly inside the right gloved palm at `weaponMount`'s origin.
 *    - Each frame, after skeletal FK updates `handR`'s world transform, `solveThirdPersonWeaponMount`
 *      computes `weaponMount.quaternion` in `handR`'s local space:
 *          qMountLocal = inverse(qHandRWorld) * (qCharRootWorld * qDesiredChar)
 *      This keeps the weapon genuinely parented to `handR` (inheriting breathing, recoil,
 *      shoulder/elbow/wrist motion) while eliminating cumulative Euler yaw/pitch drift
 *      across all 17 weapons and all 3P stances (idle, low-ready, aim, crouch, kneel, prone, sniper).
 */

export interface ThirdPersonGripSpec {
  /** Fine adjustment in weapon local space (meters) after seating -gripAnchor at palm origin */
  palmOffsetLocal: [number, number, number];
  /** Subtle per-weapon ergonomic pitch bias (rad) when aimed */
  aimPitchBiasRad: number;
  /** Subtle per-weapon ergonomic roll/cant bias (rad) when aimed */
  aimRollBiasRad: number;
  /** Low-ready yaw across chest (+Y rotation toward character left +X, rad) */
  readyYawRad: number;
  /** Low-ready muzzle depression (+X rotation pitches muzzle down, rad) */
  readyPitchRad: number;
  /** Shoulder/hand position offset in handR local space when aiming */
  aimMountOffsetHandLocal: [number, number, number];
  /** Shoulder/hand position offset in handR local space at low-ready */
  readyMountOffsetHandLocal: [number, number, number];
}

export type ThirdPersonPoseMode =
  | 'aim'
  | 'sniper_stand'
  | 'sniper_kneel'
  | 'sniper_prone'
  | 'ready'
  | 'idle'
  | 'sprint'
  | 'reload'
  | 'swim'
  | 'interact'
  | 'weather_react';

const CATEGORY_GRIP_DEFAULTS: Record<WeaponCategory, ThirdPersonGripSpec> = {
  handgun: {
    palmOffsetLocal: [0, 0.008, -0.012],
    aimPitchBiasRad: 0.0,
    aimRollBiasRad: 0.0,
    readyYawRad: 0.14,
    readyPitchRad: 0.28,
    aimMountOffsetHandLocal: [0.006, -0.046, 0.036],
    readyMountOffsetHandLocal: [0.004, -0.050, 0.038],
  },
  smg: {
    palmOffsetLocal: [0, 0.004, -0.006],
    aimPitchBiasRad: 0.0,
    aimRollBiasRad: -0.035,
    readyYawRad: 0.44,
    readyPitchRad: 0.22,
    aimMountOffsetHandLocal: [0.008, -0.044, 0.038],
    readyMountOffsetHandLocal: [0.004, -0.052, 0.042],
  },
  rifle: {
    palmOffsetLocal: [0, 0.004, -0.008],
    aimPitchBiasRad: 0.0,
    aimRollBiasRad: -0.04,
    readyYawRad: 0.48,
    readyPitchRad: 0.22,
    aimMountOffsetHandLocal: [0.008, -0.044, 0.038],
    readyMountOffsetHandLocal: [0.004, -0.052, 0.042],
  },
  lmg: {
    palmOffsetLocal: [0, 0.006, -0.010],
    aimPitchBiasRad: 0.0,
    aimRollBiasRad: -0.03,
    readyYawRad: 0.46,
    readyPitchRad: 0.20,
    aimMountOffsetHandLocal: [0.010, -0.046, 0.040],
    readyMountOffsetHandLocal: [0.006, -0.054, 0.044],
  },
  shotgun: {
    palmOffsetLocal: [0, 0.004, -0.008],
    aimPitchBiasRad: 0.0,
    aimRollBiasRad: -0.035,
    readyYawRad: 0.46,
    readyPitchRad: 0.20,
    aimMountOffsetHandLocal: [0.008, -0.044, 0.038],
    readyMountOffsetHandLocal: [0.004, -0.052, 0.042],
  },
  precision: {
    palmOffsetLocal: [0, 0.005, -0.008],
    aimPitchBiasRad: 0.0,
    aimRollBiasRad: -0.015,
    readyYawRad: 0.46,
    readyPitchRad: 0.18,
    aimMountOffsetHandLocal: [0.008, -0.044, 0.036],
    readyMountOffsetHandLocal: [0.004, -0.052, 0.042],
  },
};

const WEAPON_GRIP_OVERRIDES: Record<string, Partial<ThirdPersonGripSpec>> = {
  m240b: {
    palmOffsetLocal: [0, 0.008, -0.012],
    readyYawRad: 0.42,
    readyPitchRad: 0.18,
  },
  rpk: {
    palmOffsetLocal: [0, 0.006, -0.010],
    readyYawRad: 0.46,
    readyPitchRad: 0.20,
  },
  m40a5: {
    palmOffsetLocal: [0, 0.006, -0.006],
    aimRollBiasRad: 0.0,
  },
  m870: {
    palmOffsetLocal: [0, 0.004, -0.006],
  },
};

export function getThirdPersonGripSpec(weaponId: string, category: WeaponCategory): ThirdPersonGripSpec {
  const base = CATEGORY_GRIP_DEFAULTS[category] ?? CATEGORY_GRIP_DEFAULTS.rifle;
  const over = WEAPON_GRIP_OVERRIDES[weaponId];
  if (!over) return base;
  return { ...base, ...over };
}

/**
 * Seats a weapon root inside `camCharacter.weaponMount` using its authoritative `gripAnchor`
 * so the pistol grip sits cleanly inside `handR`'s closed gloved palm with identity local rotation.
 */
export function seatThirdPersonWeaponInMount(
  weaponRoot: THREE.Object3D,
  gripAnchorLocal: THREE.Vector3,
  weaponId: string,
  category: WeaponCategory
): THREE.Vector3 {
  const spec = getThirdPersonGripSpec(weaponId, category);
  // Reset any legacy rotation hacks — orientation is driven by parent-space weaponMount solver
  weaponRoot.rotation.set(0, 0, 0);
  weaponRoot.quaternion.identity();
  weaponRoot.position.set(
    -gripAnchorLocal.x + spec.palmOffsetLocal[0],
    -gripAnchorLocal.y + spec.palmOffsetLocal[1],
    -gripAnchorLocal.z + spec.palmOffsetLocal[2]
  );
  return weaponRoot.position.clone();
}

/**
 * Resolves the canonical weapon grip anchor for a weapon ID without instantiating full geometry.
 * Useful for unit testing and deterministic rig validation.
 */
export function getCanonicalGripAnchor(weaponId: string): THREE.Vector3 {
  const spec = getWeaponExteriorSpec(weaponId);
  return new THREE.Vector3(spec.gripAnchor[0], spec.gripAnchor[1], spec.gripAnchor[2]);
}

export interface ThirdPersonWeaponPoseInput {
  preset?: CharacterAnimPreset;
  isAiming: boolean;
  isReloading: boolean;
  isSwimming: boolean;
  isInteract: boolean;
  isWeatherReact: boolean;
  moveSpeed: number;
  recoilKick: number;
  reloadTilt01: number;
  equipOffset01: number;
  weaponId: string;
  weaponCategory: WeaponCategory;
}

export interface DesiredWeaponCharOrientation {
  mode: ThirdPersonPoseMode;
  yawRad: number;
  pitchRad: number;
  rollRad: number;
  mountOffsetHandLocal: [number, number, number];
}

/**
 * Computes the desired weapon orientation in Character Root space (+Z forward, +Y up, +X left)
 * for any 3P stance and weapon category.
 *
 * Rotation convention (Euler 'YXZ'):
 * - yawRad (> 0): rotates weapon muzzle toward character left (+X) across chest
 * - pitchRad (> 0): depresses muzzle downward toward ground; (< 0) elevates muzzle upward
 * - rollRad (> 0): rolls top rail toward character right (-X)
 */
export function computeDesiredThirdPersonWeaponPose(
  input: ThirdPersonWeaponPoseInput
): DesiredWeaponCharOrientation {
  const spec = getThirdPersonGripSpec(input.weaponId, input.weaponCategory);
  const preset = input.preset;
  const isSniperProne = preset === 'sniper_prone';
  const isSniperKneel = preset === 'sniper_kneel';
  const isSniperStand = preset === 'sniper_stand';
  const isProne = preset === 'prone';
  const isSprint = (preset === 'sprint' || input.moveSpeed > 5.2) && !input.isAiming && !input.isReloading;

  let mode: ThirdPersonPoseMode = 'idle';
  let yawRad = spec.readyYawRad;
  let pitchRad = spec.readyPitchRad;
  let rollRad = 0;
  let mountOffsetHandLocal = spec.readyMountOffsetHandLocal;

  if (input.isSwimming) {
    mode = 'swim';
    yawRad = 0.55;
    pitchRad = 0.35;
    rollRad = 0.25;
  } else if (input.isReloading) {
    mode = 'reload';
    const t = THREE.MathUtils.clamp(input.reloadTilt01, 0, 1);
    yawRad = input.weaponCategory === 'handgun' ? 0.22 : 0.38;
    pitchRad = -0.16 * t + 0.08 * (1 - t);
    rollRad = (input.weaponCategory === 'handgun' ? 0.32 : 0.42) * t;
    mountOffsetHandLocal = spec.aimMountOffsetHandLocal;
  } else if (isSniperProne) {
    mode = 'sniper_prone';
    yawRad = 0.0;
    pitchRad = spec.aimPitchBiasRad - input.recoilKick * 0.08;
    rollRad = spec.aimRollBiasRad;
    mountOffsetHandLocal = spec.aimMountOffsetHandLocal;
  } else if (isSniperKneel) {
    mode = 'sniper_kneel';
    yawRad = 0.0;
    pitchRad = spec.aimPitchBiasRad - input.recoilKick * 0.10;
    rollRad = spec.aimRollBiasRad;
    mountOffsetHandLocal = spec.aimMountOffsetHandLocal;
  } else if (isSniperStand) {
    mode = 'sniper_stand';
    yawRad = 0.0;
    pitchRad = spec.aimPitchBiasRad - input.recoilKick * 0.10;
    rollRad = spec.aimRollBiasRad;
    mountOffsetHandLocal = spec.aimMountOffsetHandLocal;
  } else if (input.isAiming || preset === 'weapon_aim') {
    mode = 'aim';
    yawRad = 0.0;
    pitchRad = spec.aimPitchBiasRad - input.recoilKick * 0.14;
    rollRad = spec.aimRollBiasRad;
    mountOffsetHandLocal = spec.aimMountOffsetHandLocal;
  } else if (isSprint) {
    mode = 'sprint';
    yawRad = input.weaponCategory === 'handgun' ? 0.38 : 0.72;
    pitchRad = input.weaponCategory === 'handgun' ? 0.34 : 0.26;
    rollRad = 0.18;
  } else if (input.isInteract) {
    mode = 'interact';
    yawRad = 0.24;
    pitchRad = 0.32;
    rollRad = 0.06;
  } else if (input.isWeatherReact) {
    mode = 'weather_react';
    yawRad = 0.34;
    pitchRad = 0.36;
    rollRad = 0.10;
  } else if (isProne) {
    mode = 'ready';
    yawRad = 0.12;
    pitchRad = 0.04;
    rollRad = -0.02;
    mountOffsetHandLocal = spec.aimMountOffsetHandLocal;
  } else if (preset === 'weapon_ready') {
    mode = 'ready';
    yawRad = spec.readyYawRad * 0.85;
    pitchRad = spec.readyPitchRad * 0.82 - input.recoilKick * 0.12;
    rollRad = -0.02;
  } else {
    mode = 'idle';
    yawRad = spec.readyYawRad;
    pitchRad = spec.readyPitchRad - input.recoilKick * 0.10;
    rollRad = 0.02;
  }

  // Smooth equip/draw muzzle depression
  if (input.equipOffset01 > 0.01) {
    pitchRad += input.equipOffset01 * 0.55;
  }

  return { mode, yawRad, pitchRad, rollRad, mountOffsetHandLocal };
}

const _eulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');
const _qCharDesired = new THREE.Quaternion();
const _qWorldDesired = new THREE.Quaternion();
const _qHandWorldInv = new THREE.Quaternion();

/**
 * Solves `weaponMount.quaternion` in `handR`'s local space so that the mounted weapon
 * achieves the exact desired orientation in Character Root space while remaining
 * physically parented to `handR`.
 */
export function solveThirdPersonWeaponMountQuaternion(
  charRootWorldQuat: THREE.Quaternion,
  handRWorldQuat: THREE.Quaternion,
  desired: DesiredWeaponCharOrientation,
  outMountLocalQuat: THREE.Quaternion = new THREE.Quaternion()
): THREE.Quaternion {
  _eulerScratch.set(desired.pitchRad, desired.yawRad, desired.rollRad, 'YXZ');
  _qCharDesired.setFromEuler(_eulerScratch);
  _qWorldDesired.copy(charRootWorldQuat).multiply(_qCharDesired);
  _qHandWorldInv.copy(handRWorldQuat).invert();
  outMountLocalQuat.copy(_qHandWorldInv).multiply(_qWorldDesired).normalize();
  return outMountLocalQuat;
}
