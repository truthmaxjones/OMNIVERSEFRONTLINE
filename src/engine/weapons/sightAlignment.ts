import * as THREE from 'three';
import { ActiveSightMeta, SightOpticKind, WeaponCategory } from '../../types/game';

/**
 * Pure optical sight-alignment solver for OmniVerse: FRONTLINE.
 *
 * Weapon local coordinate convention:
 *   +Z = forward toward muzzle
 *   +Y = up
 *   +X = weapon left
 *
 * First-person weapon mounting convention (`FrontlineEngine.ts`):
 *   `fpWeapon.root.rotation.set(0, Math.PI, 0)` inside `fpRoot` (which is attached directly to `camera`).
 *   Therefore a point `(sx, sy, sz)` in weapon local space maps to `(-sx, sy, -sz)` in `fpRoot` space.
 *
 * For true, optically aligned ADS (camera looking down `-Z` from origin `(0, 0, 0)`):
 *   We want `sightAnchor` in camera space to sit at `(0, 0, -eyeReliefM)`.
 *   Since `cameraPos(sight) = fpRootPos + (-sx, sy, -sz)`:
 *     fpRootPos.x = +sx
 *     fpRootPos.y = -sy
 *     fpRootPos.z = sz - eyeReliefM
 */

export function resolveSightOpticKind(visualStyle?: string): SightOpticKind {
  switch (visualStyle) {
    case 'micro_red_dot':
    case 'micro_dot':
      return 'micro_red_dot';
    case 'tube_red_dot':
      return 'tube_red_dot';
    case 'holo':
      return 'holo';
    case 'prism_4x':
      return 'prism_4x';
    case 'lpvo':
      return 'lpvo';
    case 'sniper_scope':
      return 'sniper_scope';
    default:
      return 'irons';
  }
}

export function buildActiveSightMeta(
  opticId: string | undefined,
  visualStyle: string | undefined,
  category: WeaponCategory
): ActiveSightMeta {
  const sightType = resolveSightOpticKind(visualStyle);
  const resolvedId = opticId ?? 'optic_irons';

  switch (sightType) {
    case 'micro_red_dot':
      return {
        opticId: resolvedId,
        sightType,
        eyeReliefM: category === 'handgun' ? 0.30 : 0.21,
        adsFov: 52,
        magnification: 1.15,
        reticleStyle: 'dot',
      };
    case 'tube_red_dot':
      return {
        opticId: resolvedId,
        sightType,
        eyeReliefM: 0.20,
        adsFov: 48,
        magnification: 1.25,
        reticleStyle: 'dot',
      };
    case 'holo':
      return {
        opticId: resolvedId,
        sightType,
        eyeReliefM: 0.195,
        adsFov: 48,
        magnification: 1.25,
        reticleStyle: 'holo_ring',
      };
    case 'prism_4x':
      return {
        opticId: resolvedId,
        sightType,
        eyeReliefM: 0.145,
        adsFov: 26,
        magnification: 4,
        reticleStyle: 'chevron_4x',
      };
    case 'lpvo':
      return {
        opticId: resolvedId,
        sightType,
        eyeReliefM: 0.165,
        adsFov: 19,
        magnification: 6,
        reticleStyle: 'mil_crosshair',
      };
    case 'sniper_scope':
      return {
        opticId: resolvedId,
        sightType,
        eyeReliefM: 0.185,
        adsFov: 12,
        magnification: 12,
        reticleStyle: 'mil_crosshair',
      };
    case 'irons':
    default:
      return {
        opticId: resolvedId,
        sightType: 'irons',
        eyeReliefM: category === 'handgun' ? 0.34 : 0.23,
        adsFov: category === 'handgun' ? 54 : 50,
        magnification: 1,
        reticleStyle: 'irons_post',
      };
  }
}

export interface AdsAlignmentResult {
  fpRootPosition: [number, number, number];
  /** Verification residual: camera-space position of sightAnchor once fpRoot is placed */
  sightCameraPos: [number, number, number];
  /** Distance from camera optical axis (0, 0) in meters (must be ~0) */
  opticalAxisErrorM: number;
}

/**
 * Computes exact `fpRoot.position` so `sightAnchor` sits directly on camera `(0, 0, -eyeReliefM)`.
 */
export function computeAdsFpRootTransform(
  sightLocalPos: readonly [number, number, number] | THREE.Vector3,
  eyeReliefM: number
): AdsAlignmentResult {
  const sx = Array.isArray(sightLocalPos) ? sightLocalPos[0] : (sightLocalPos as THREE.Vector3).x;
  const sy = Array.isArray(sightLocalPos) ? sightLocalPos[1] : (sightLocalPos as THREE.Vector3).y;
  const sz = Array.isArray(sightLocalPos) ? sightLocalPos[2] : (sightLocalPos as THREE.Vector3).z;

  // Under weapon rotation.y = PI: local (sx, sy, sz) -> fpRoot (-sx, sy, -sz)
  const fpX = sx;
  const fpY = -sy;
  const fpZ = sz - eyeReliefM;

  const camX = fpX - sx;
  const camY = fpY + sy;
  const camZ = fpZ - sz;

  return {
    fpRootPosition: [fpX, fpY, fpZ],
    sightCameraPos: [camX, camY, camZ],
    opticalAxisErrorM: Math.hypot(camX, camY),
  };
}

/**
 * Validates that a weapon sight configuration produces sane, clip-free camera coordinates.
 */
export function validateSightAlignment(
  sightLocalPos: readonly [number, number, number] | THREE.Vector3,
  meta: ActiveSightMeta,
  cameraNearM = 0.035
): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  const sx = Array.isArray(sightLocalPos) ? sightLocalPos[0] : (sightLocalPos as THREE.Vector3).x;
  const sy = Array.isArray(sightLocalPos) ? sightLocalPos[1] : (sightLocalPos as THREE.Vector3).y;
  const sz = Array.isArray(sightLocalPos) ? sightLocalPos[2] : (sightLocalPos as THREE.Vector3).z;

  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) {
    issues.push('Sight local coordinates contain non-finite values');
  }
  if (Math.abs(sx) > 0.015) {
    issues.push(`Sight lateral offset ${sx.toFixed(4)}m exceeds centerline tolerance`);
  }
  if (sy < 0.02 || sy > 0.22) {
    issues.push(`Sight height ${sy.toFixed(4)}m outside plausible bore-to-sight envelope [0.02, 0.22]m`);
  }
  if (meta.eyeReliefM <= cameraNearM + 0.05 || meta.eyeReliefM > 0.5) {
    issues.push(`Eye relief ${meta.eyeReliefM.toFixed(3)}m outside safe range`);
  }
  if (meta.adsFov < 8 || meta.adsFov > 62) {
    issues.push(`ADS FOV ${meta.adsFov} out of supported range [8, 62]`);
  }

  const res = computeAdsFpRootTransform([sx, sy, sz], meta.eyeReliefM);
  if (res.opticalAxisErrorM > 0.0005) {
    issues.push(`Computed ADS optical axis residual ${res.opticalAxisErrorM.toFixed(5)}m too high`);
  }
  if (res.sightCameraPos[2] >= -cameraNearM) {
    issues.push(`Sight camera Z ${res.sightCameraPos[2].toFixed(3)}m clips camera near plane`);
  }

  return { valid: issues.length === 0, issues };
}
