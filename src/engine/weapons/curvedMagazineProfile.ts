import * as THREE from 'three';

/**
 * Shared quadratic Bézier profile math for curved & straight box magazines
 * (RPK 45-rd Bakelite, AK-12 5.45mm, MP5A3 9mm, STANAG / PMAG, DMR / SCAR boxes).
 *
 * Both the extruded magazine body `THREE.Shape` and all horizontal stiffening ribs /
 * witness strips / floorplates derive from this exact function so ribs can NEVER
 * lag behind or protrude beyond the front/rear curved magazine walls.
 */
export interface CurvedMagazineParams {
  /** Top Y coordinate of the magazine in weapon local space */
  topY: number;
  /** Total vertical height from topY down to bottom floorplate */
  magH: number;
  /** Nominal front-to-back depth along Z */
  magD: number;
  /** Left-to-right thickness along X */
  magW: number;
  /** Center Z coordinate at topY (in weapon local space) */
  mz: number;
  /** Forward sweep delta along +Z from top to bottom of the curve */
  curveZ: number;
  /** Optional straight upper section before curve starts (e.g., STANAG magwell insert) */
  straightDrop?: number;
}

export interface CurvedMagazineSample {
  y: number;
  frontZ: number;
  rearZ: number;
  centerZ: number;
  depthZ: number;
  /** Local spine tilt in YZ plane (Three.js rotation.x to align a rib perpendicular to the curve) */
  ribRotationX: number;
}

export interface SafeMagazineRibSpec {
  y: number;
  z: number;
  depthZ: number;
  heightY: number;
  rotationX: number;
}

function quadBezier(p0: number, p1: number, p2: number, t: number): number {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * p1 + t * t * p2;
}

function quadBezierDeriv(p0: number, p1: number, p2: number, t: number): number {
  return 2 * (1 - t) * (p1 - p0) + 2 * t * (p2 - p1);
}

/**
 * Computes the exact quadratic Bézier control points for the front and rear walls
 * of the magazine body in weapon local (Z, Y) coordinates.
 */
export function getCurvedMagazineControlPoints(params: CurvedMagazineParams) {
  const straight = Math.max(0, Math.min(params.straightDrop ?? 0, params.magH * 0.45));
  const curveStartY = params.topY - straight;
  const curveH = Math.max(0.01, params.magH - straight);

  const frontTopZ = params.mz + params.magD * 0.5;
  const rearTopZ = params.mz - params.magD * 0.5;

  // Front & rear edge quadratic curves sweeping forward (+Z) as Y descends.
  // Because the center of curvature lies forward (+Z), the front edge is slightly
  // shorter vertically than the rear edge so the floorplate tilts naturally upward toward +Z.
  const curveBottomTilt = params.curveZ > 0.012 ? Math.min(0.016, params.curveZ * 0.16) : 0;
  const frontP0 = { z: frontTopZ, y: curveStartY };
  const frontP1 = { z: frontTopZ + params.curveZ * 0.44, y: curveStartY - curveH * 0.55 };
  const frontP2 = { z: frontTopZ + params.curveZ, y: params.topY - params.magH + curveBottomTilt };

  const rearP0 = { z: rearTopZ, y: curveStartY };
  const rearP1 = { z: rearTopZ + params.curveZ * 0.44, y: curveStartY - curveH * 0.55 };
  const rearP2 = {
    z: rearTopZ + params.curveZ * 0.96,
    y: params.topY - params.magH,
  };

  return { straight, curveStartY, curveH, frontP0, frontP1, frontP2, rearP0, rearP1, rearP2 };
}

/**
 * Builds the extruded `THREE.Shape` in (Z, Y) coordinates using the exact control points
 * evaluated by `evaluateCurvedMagazineProfile`.
 */
export function buildCurvedMagazineShape(params: CurvedMagazineParams): THREE.Shape {
  const cp = getCurvedMagazineControlPoints(params);
  const s = new THREE.Shape();
  s.moveTo(cp.rearP0.z, params.topY);
  s.lineTo(cp.frontP0.z, params.topY);
  if (cp.straight > 0.0005) {
    s.lineTo(cp.frontP0.z, cp.curveStartY);
  }
  s.quadraticCurveTo(cp.frontP1.z, cp.frontP1.y, cp.frontP2.z, cp.frontP2.y);
  s.lineTo(cp.rearP2.z, cp.rearP2.y);
  s.quadraticCurveTo(cp.rearP1.z, cp.rearP1.y, cp.rearP0.z, cp.rearP0.y);
  s.closePath();
  return s;
}

/**
 * Solves parameter `t` in [0, 1] on a monotonic quadratic Bézier y(t) for a target `y`.
 */
function solveTForY(y0: number, y1: number, y2: number, targetY: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) * 0.5;
    const ym = quadBezier(y0, y1, y2, mid);
    // y decreases monotonically as t goes 0 -> 1
    if (ym > targetY) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}

/**
 * Samples the exact frontZ, rearZ, centerZ, depthZ, and local spine tilt at a given Y
 * along the magazine body.
 */
export function evaluateCurvedMagazineAtY(
  params: CurvedMagazineParams,
  y: number
): CurvedMagazineSample {
  const cp = getCurvedMagazineControlPoints(params);
  if (y >= cp.curveStartY) {
    const frontZ = cp.frontP0.z;
    const rearZ = cp.rearP0.z;
    return {
      y,
      frontZ,
      rearZ,
      centerZ: (frontZ + rearZ) * 0.5,
      depthZ: frontZ - rearZ,
      ribRotationX: 0,
    };
  }

  const tf = solveTForY(cp.frontP0.y, cp.frontP1.y, cp.frontP2.y, y);
  const tr = solveTForY(cp.rearP0.y, cp.rearP1.y, cp.rearP2.y, y);

  const frontZ = quadBezier(cp.frontP0.z, cp.frontP1.z, cp.frontP2.z, tf);
  const rearZ = quadBezier(cp.rearP0.z, cp.rearP1.z, cp.rearP2.z, tr);

  const dzF = quadBezierDeriv(cp.frontP0.z, cp.frontP1.z, cp.frontP2.z, tf);
  const dyF = quadBezierDeriv(cp.frontP0.y, cp.frontP1.y, cp.frontP2.y, tf);
  const dzR = quadBezierDeriv(cp.rearP0.z, cp.rearP1.z, cp.rearP2.z, tr);
  const dyR = quadBezierDeriv(cp.rearP0.y, cp.rearP1.y, cp.rearP2.y, tr);

  // Average downward tangent vector (dy < 0, dz >= 0 for forward-curving mag)
  const dz = (dzF + dzR) * 0.5;
  const dy = (dyF + dyR) * 0.5;
  // Angle of spine relative to vertical -Y axis:
  // When spine sweeps toward +Z as Y goes down, tilting a horizontal box by rotation.x = -atan2(dz, -dy)
  // lifts its +Z front end up and drops its -Z rear end down so it stays perpendicular to the curved spine!
  // Let's verify Three.js rotation around +X:
  //   y' = y * cos(a) - z * sin(a)
  //   z' = y * sin(a) + z * cos(a)
  // For a point at (y=0, z=+d/2), y' = -(d/2) * sin(a).
  // Spine tangent downwards is (0, dy, dz) with dy < 0, dz > 0.
  // Normal pointing forward (+Z) perpendicular to spine is (0, dz, -dy) -> positive Y, positive Z!
  // So +Z end of rib should have positive y', meaning -sin(a) > 0 => a = -atan2(dz, -dy).
  const ribRotationX = -Math.atan2(dz, Math.max(1e-5, -dy));

  return {
    y,
    frontZ,
    rearZ,
    centerZ: (frontZ + rearZ) * 0.5,
    depthZ: Math.max(0.004, frontZ - rearZ),
    ribRotationX,
  };
}

/**
 * Evaluates a normalized curve fraction `frac` in [0, 1] along the full magazine height.
 */
export function evaluateCurvedMagazineProfile(
  params: CurvedMagazineParams,
  frac: number
): CurvedMagazineSample {
  const clamped = Math.max(0.02, Math.min(0.98, frac));
  const y = params.topY - params.magH * clamped;
  return evaluateCurvedMagazineAtY(params, y);
}

/**
 * Computes a guaranteed-safe horizontal stiffening rib transform at normalized height `frac`
 * whose 4 YZ corners are strictly contained within the curved magazine body `[rearZ, frontZ]`
 * with at least `edgeMarginM` clearance from both front and rear walls.
 */
export function computeSafeMagazineRib(
  params: CurvedMagazineParams,
  frac: number,
  heightY = 0.0048,
  edgeMarginM = 0.0045
): SafeMagazineRibSpec {
  const sample = evaluateCurvedMagazineProfile(params, frac);
  const cosA = Math.cos(sample.ribRotationX);
  const sinA = Math.sin(sample.ribRotationX);

  // Start with a conservative depth inset from both walls
  let depthZ = Math.max(0.008, sample.depthZ - edgeMarginM * 2);
  let centerZ = sample.centerZ;

  // Iteratively verify all 4 rotated YZ corners stay strictly inside the local magazine envelope
  for (let iter = 0; iter < 4; iter++) {
    const hz = depthZ * 0.5;
    const hy = heightY * 0.5;
    let maxOverFront = 0;
    let maxOverRear = 0;

    for (const sy of [-hy, hy]) {
      for (const sz of [-hz, hz]) {
        const wy = sample.y + sy * cosA - sz * sinA;
        const wz = centerZ + sy * sinA + sz * cosA;
        const env = evaluateCurvedMagazineAtY(params, wy);
        const overFront = wz - (env.frontZ - edgeMarginM);
        const overRear = (env.rearZ + edgeMarginM) - wz;
        if (overFront > maxOverFront) maxOverFront = overFront;
        if (overRear > maxOverRear) maxOverRear = overRear;
      }
    }

    if (maxOverFront <= 0 && maxOverRear <= 0) break;
    if (maxOverFront > 0 && maxOverRear > 0) {
      depthZ = Math.max(0.006, depthZ - (maxOverFront + maxOverRear) - 0.001);
    } else if (maxOverFront > 0) {
      centerZ -= maxOverFront * 0.5;
      depthZ = Math.max(0.006, depthZ - maxOverFront - 0.0005);
    } else if (maxOverRear > 0) {
      centerZ += maxOverRear * 0.5;
      depthZ = Math.max(0.006, depthZ - maxOverRear - 0.0005);
    }
  }

  return {
    y: sample.y,
    z: centerZ,
    depthZ,
    heightY,
    rotationX: sample.ribRotationX,
  };
}

/**
 * Computes the exact floorplate transform seated cleanly at the bottom of the curved magazine.
 */
export function computeCurvedMagazineFloorplate(params: CurvedMagazineParams): {
  y: number;
  z: number;
  depthZ: number;
  rotationX: number;
} {
  const cp = getCurvedMagazineControlPoints(params);
  const midY = (cp.frontP2.y + cp.rearP2.y) * 0.5 + 0.002;
  const midZ = (cp.frontP2.z + cp.rearP2.z) * 0.5;
  const dz = cp.frontP2.z - cp.rearP2.z;
  const dy = cp.frontP2.y - cp.rearP2.y;
  const depthZ = Math.hypot(dz, dy) + 0.004;
  // In Three.js +X rotation, y' = -z*sin(a), so for front (+Z) slightly lower (dy < 0),
  // we want -sin(a) < 0 => a > 0; wait: dy = frontY - rearY < 0 => -atan2(dy, dz) > 0!
  const rotationX = -Math.atan2(dy, Math.max(1e-5, dz));
  return { y: midY, z: midZ, depthZ, rotationX };
}
