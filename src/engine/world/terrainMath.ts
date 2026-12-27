import { SurfaceMaterialType } from '../../types/game';

export interface WorldLandmark {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  interactLabel?: string;
  action?: 'open_character_workshop' | 'open_gunsmith' | 'open_material_lab' | 'start_operation';
}

export interface AabbCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  material: SurfaceMaterialType;
}

export const WORLD_PLAYABLE_RADIUS = 84;
export const WATER_POND_CENTER = { x: -42, z: 26, radius: 13.5, surfaceY: -0.35 };

export const WORLD_LANDMARKS: WorldLandmark[] = [
  {
    id: 'plaza',
    name: 'Central Compound Plaza',
    x: 0,
    z: 4,
    radius: 14,
  },
  {
    id: 'command_tower',
    name: 'Command & Ops Tower',
    x: 0,
    z: -15,
    radius: 7,
    interactLabel: 'Launch Operation: Ridge Line',
    action: 'start_operation',
  },
  {
    id: 'character_studio',
    name: 'Character Inspection Studio',
    x: -24,
    z: 2,
    radius: 8,
    interactLabel: 'Open Character Workshop',
    action: 'open_character_workshop',
  },
  {
    id: 'gunsmith_workshop',
    name: 'Gunsmith Workshop',
    x: 24,
    z: 2,
    radius: 8,
    interactLabel: 'Open Gunsmith Studio',
    action: 'open_gunsmith',
  },
  {
    id: 'material_lab',
    name: 'Indoor Material Testing Lab',
    x: -22,
    z: -24,
    radius: 9,
    interactLabel: 'Inspect Material Lab Panels',
    action: 'open_material_lab',
  },
  {
    id: 'outdoor_range',
    name: 'Outdoor Ballistics Testing Grounds',
    x: 28,
    z: -32,
    radius: 18,
  },
  {
    id: 'main_gate',
    name: 'Main Gate & Security Post',
    x: 0,
    z: 46,
    radius: 10,
  },
  {
    id: 'pond',
    name: 'Appalachian Retention Pond',
    x: WATER_POND_CENTER.x,
    z: WATER_POND_CENTER.z,
    radius: 16,
  },
  {
    id: 'ridge_overlook',
    name: 'Ridge Overlook Trail',
    x: 48,
    z: 36,
    radius: 12,
  },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Signed distance to the curved Appalachian stream centerline.
 * Runs from NW hills (-68, -56) across north of compound (-4, -40) down to the pond (-42, 26).
 */
export function streamCenterXAtZ(z: number): number {
  // Smooth S-curve running from north-central down to west pond
  return -36 + Math.sin(z * 0.055 + 0.6) * 14 - smoothstep(-50, 26, z) * 6;
}

export function distanceToStream(x: number, z: number): number {
  if (z < -68 || z > 32) {
    const clampedZ = Math.max(-68, Math.min(32, z));
    const cx = streamCenterXAtZ(clampedZ);
    return Math.hypot(x - cx, z - clampedZ);
  }
  const cx = streamCenterXAtZ(z);
  return Math.abs(x - cx);
}

export function distanceToRoad(x: number, z: number): number {
  // Main paved road along x=0 from z=75 to z=-10, plus cross-compound avenue at z=2 from x=-22 to x=22
  const distNorthSouth =
    z >= -12 && z <= 75 ? Math.abs(x) : Math.hypot(x, z < -12 ? z + 12 : z - 75);
  const distEastWest =
    x >= -22 && x <= 22 ? Math.abs(z - 2) : Math.hypot(x < -22 ? x + 22 : x - 22, z - 2);
  return Math.min(distNorthSouth, distEastWest);
}

export function distanceToWoodlandTrail(x: number, z: number): number {
  // Curved dirt trail from east side of compound (16, 12) up to Ridge Overlook (48, 36)
  // Parametrized linearly in t in [0, 1]
  let minD = 999;
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const tx = 14 + t * 34 + Math.sin(t * Math.PI) * 5;
    const tz = 10 + t * 26 - Math.sin(t * Math.PI) * 4;
    const d = Math.hypot(x - tx, z - tz);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Deterministic heightfield for the Appalachian Proving Grounds.
 * Flat installation compound pads blend smoothly into rolling Appalachian ridges,
 * carved stream channel, and pond basin.
 */
export function groundHeightAt(x: number, z: number): number {
  // Base Appalachian rolling hills (deterministic trigonometric multi-octave)
  const h1 = Math.sin(x * 0.032 + 0.5) * Math.cos(z * 0.028 - 0.3) * 3.8;
  const h2 = Math.sin(x * 0.075 - z * 0.06) * 1.1;
  const h3 = Math.cos(x * 0.14 + z * 0.12) * 0.28;

  // Elevated SE Ridge Overlook hill around (48, 36)
  const dRidge = Math.hypot(x - 48, z - 36);
  const ridgeBoost = (1 - smoothstep(6, 36, dRidge)) * 7.4;

  // Outer perimeter Appalachian mountains beyond playable radius (natural horizon containment)
  const distFromCenter = Math.hypot(x, z);
  const perimeterMountain = smoothstep(74, 145, distFromCenter) * (12 + Math.sin(Math.atan2(z, x) * 5) * 4.5);

  let rawH = Math.max(0.2, h1 + h2 + h3 + 1.6 + ridgeBoost + perimeterMountain);

  // Flatten central installation compound + range + main gate approach to clean datum y = 0.0
  const inCompoundRect =
    Math.max(Math.abs(x - 0) - 34, Math.abs(z + 6) - 34);
  const compoundBlend = smoothstep(0, 16, inCompoundRect);

  // Flatten main gate entrance road corridor
  const distRoad = distanceToRoad(x, z);
  const roadBlend = smoothstep(4.5, 13, distRoad);

  // Flatten outdoor range lane (x: 16..42, z: -60..-14)
  const rangeRect = Math.max(Math.abs(x - 28) - 14, Math.abs(z + 36) - 24);
  const rangeBlend = smoothstep(0, 10, rangeRect);

  const flatFactor = Math.min(compoundBlend, roadBlend, rangeBlend);
  let h = rawH * flatFactor;

  // Carve Appalachian pond basin at (-42, 26)
  const dPond = Math.hypot(x - WATER_POND_CENTER.x, z - WATER_POND_CENTER.z);
  if (dPond < WATER_POND_CENTER.radius + 7) {
    const pondCarve = 1 - smoothstep(3.5, WATER_POND_CENTER.radius + 6, dPond);
    h = h * (1 - pondCarve) + -2.25 * pondCarve;
  }

  // Carve flowing stream channel
  const dStream = distanceToStream(x, z);
  if (z > -68 && z < 30 && dStream < 7.5) {
    const streamCarve = 1 - smoothstep(1.8, 7.2, dStream);
    const streamBedY = -0.95 + Math.max(0, (-z - 15) * 0.012);
    h = h * (1 - streamCarve) + Math.min(h, streamBedY) * streamCarve;
  }

  return Math.round(h * 1000) / 1000;
}

export function waterSurfaceHeightAt(x: number, z: number): number | null {
  const dPond = Math.hypot(x - WATER_POND_CENTER.x, z - WATER_POND_CENTER.z);
  if (dPond <= WATER_POND_CENTER.radius + 2.5) {
    return WATER_POND_CENTER.surfaceY;
  }
  const dStream = distanceToStream(x, z);
  if (z > -66 && z < 28 && dStream < 4.5) {
    return -0.35 + Math.max(0, (-z - 15) * 0.012);
  }
  return null;
}

export function waterDepthAt(x: number, z: number): number {
  const surf = waterSurfaceHeightAt(x, z);
  if (surf === null) return 0;
  const bed = groundHeightAt(x, z);
  return Math.max(0, surf - bed);
}

export function surfaceTypeAt(x: number, z: number): SurfaceMaterialType {
  // Check water first
  const depth = waterDepthAt(x, z);
  if (depth > 0.05) return 'water';

  // Shoreline mud around pond and stream
  const dPond = Math.hypot(x - WATER_POND_CENTER.x, z - WATER_POND_CENTER.z);
  const dStream = distanceToStream(x, z);
  if (
    (dPond < WATER_POND_CENTER.radius + 3.2 && dPond > WATER_POND_CENTER.radius - 1) ||
    (z > -66 && z < 28 && dStream < 5.6 && dStream > 2.6)
  ) {
    return 'mud';
  }

  // Building concrete floors
  if (
    (x > -31 && x < -17 && z > -5 && z < 9) || // Character studio
    (x > 17 && x < 31 && z > -5 && z < 9) || // Gunsmith workshop
    (x > -30 && x < -14 && z > -31 && z < -17) || // Material lab
    (Math.abs(x) < 6 && Math.abs(z + 15) < 6) // Command tower pad
  ) {
    return 'concrete';
  }

  // Central compound concrete plaza
  if (Math.abs(x) < 12.5 && z > -10 && z < 14.5) return 'concrete';

  // Main asphalt road
  const dRoad = distanceToRoad(x, z);
  if (dRoad < 3.6) return 'asphalt';
  if (dRoad < 5.2) return 'gravel';

  // Outdoor testing range gravel & dirt lane
  if (x > 16 && x < 40 && z > -58 && z < -16) {
    return z > -24 ? 'concrete' : 'gravel';
  }

  // Rocky elevation near ridge summit
  const h = groundHeightAt(x, z);
  if (h > 6.2) return 'rock';

  // Woodland dirt trail
  if (distanceToWoodlandTrail(x, z) < 2.6) return 'soil';

  if (h > 4.8) return 'rock';

  return 'grass';
}

export function zoneNameAt(x: number, z: number): string {
  for (const lm of WORLD_LANDMARKS) {
    if (Math.hypot(x - lm.x, z - lm.z) <= lm.radius) {
      return lm.name;
    }
  }
  const dStream = distanceToStream(x, z);
  if (z > -66 && z < 28 && dStream < 6.5) return 'Appalachian Stream Crossing';
  if (distanceToWoodlandTrail(x, z) < 5) return 'Woodland Trail';
  return 'Appalachian Proving Grounds';
}

/**
 * Generates building wall AABBs with wide open doorways so Cam can seamlessly walk
 * inside the Character Studio, Gunsmith Workshop, and Indoor Material Lab.
 */
export function buildBuildingColliders(): AabbCollider[] {
  const cols: AabbCollider[] = [];

  const addRoomWithDoor = (
    id: string,
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    doorSide: 'east' | 'west' | 'south' | 'north',
    material: SurfaceMaterialType
  ) => {
    const t = 0.45;
    const hw = w / 2;
    const hd = d / 2;
    const doorHalf = 1.8;

    // North wall (z = cz - hd)
    if (doorSide === 'north') {
      cols.push({ id: `${id}_n1`, minX: cx - hw, maxX: cx - doorHalf, minZ: cz - hd - t, maxZ: cz - hd + t, minY: 0, maxY: h, material });
      cols.push({ id: `${id}_n2`, minX: cx + doorHalf, maxX: cx + hw, minZ: cz - hd - t, maxZ: cz - hd + t, minY: 0, maxY: h, material });
    } else {
      cols.push({ id: `${id}_n`, minX: cx - hw, maxX: cx + hw, minZ: cz - hd - t, maxZ: cz - hd + t, minY: 0, maxY: h, material });
    }

    // South wall (z = cz + hd)
    if (doorSide === 'south') {
      cols.push({ id: `${id}_s1`, minX: cx - hw, maxX: cx - doorHalf, minZ: cz + hd - t, maxZ: cz + hd + t, minY: 0, maxY: h, material });
      cols.push({ id: `${id}_s2`, minX: cx + doorHalf, maxX: cx + hw, minZ: cz + hd - t, maxZ: cz + hd + t, minY: 0, maxY: h, material });
    } else {
      cols.push({ id: `${id}_s`, minX: cx - hw, maxX: cx + hw, minZ: cz + hd - t, maxZ: cz + hd + t, minY: 0, maxY: h, material });
    }

    // West wall (x = cx - hw)
    if (doorSide === 'west') {
      cols.push({ id: `${id}_w1`, minX: cx - hw - t, maxX: cx - hw + t, minZ: cz - hd, maxZ: cz - doorHalf, minY: 0, maxY: h, material });
      cols.push({ id: `${id}_w2`, minX: cx - hw - t, maxX: cx - hw + t, minZ: cz + doorHalf, maxZ: cz + hd, minY: 0, maxY: h, material });
    } else {
      cols.push({ id: `${id}_w`, minX: cx - hw - t, maxX: cx - hw + t, minZ: cz - hd, maxZ: cz + hd, minY: 0, maxY: h, material });
    }

    // East wall (x = cx + hw)
    if (doorSide === 'east') {
      cols.push({ id: `${id}_e1`, minX: cx + hw - t, maxX: cx + hw + t, minZ: cz - hd, maxZ: cz - doorHalf, minY: 0, maxY: h, material });
      cols.push({ id: `${id}_e2`, minX: cx + hw - t, maxX: cx + hw + t, minZ: cz + doorHalf, maxZ: cz + hd, minY: 0, maxY: h, material });
    } else {
      cols.push({ id: `${id}_e`, minX: cx + hw - t, maxX: cx + hw + t, minZ: cz - hd, maxZ: cz + hd, minY: 0, maxY: h, material });
    }
  };

  // Character Studio (-24, 2), door facing east toward plaza
  addRoomWithDoor('char_studio', -24, 2, 12, 12, 4.8, 'east', 'concrete');
  // Gunsmith Workshop (24, 2), door facing west toward plaza
  addRoomWithDoor('gunsmith', 24, 2, 12, 12, 4.8, 'west', 'brick');
  // Material Testing Lab (-22, -24), door facing south toward compound
  addRoomWithDoor('mat_lab', -22, -24, 14, 12, 4.6, 'south', 'concrete');
  // Command Tower base (0, -15) solid core
  cols.push({ id: 'cmd_tower', minX: -4.2, maxX: 4.2, minZ: -19.2, maxZ: -10.8, minY: 0, maxY: 14, material: 'metal' });
  // Main Gate Guardhouse (-7, 46)
  cols.push({ id: 'gate_house', minX: -10.5, maxX: -4.5, minZ: 43, maxZ: 49, minY: 0, maxY: 3.6, material: 'concrete' });

  return cols;
}

export function resolveCircleAabbCollision(
  x: number,
  z: number,
  radius: number,
  colliders: AabbCollider[]
): { x: number; z: number } {
  let outX = x;
  let outZ = z;
  for (const box of colliders) {
    const closestX = Math.max(box.minX, Math.min(outX, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(outZ, box.maxZ));
    const dx = outX - closestX;
    const dz = outZ - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        outX += (dx / dist) * push;
        outZ += (dz / dist) * push;
      } else {
        outZ += radius;
      }
    }
  }
  // Keep within playable perimeter
  const r = Math.hypot(outX, outZ);
  if (r > WORLD_PLAYABLE_RADIUS) {
    const scale = WORLD_PLAYABLE_RADIUS / r;
    outX *= scale;
    outZ *= scale;
  }
  return { x: outX, z: outZ };
}
