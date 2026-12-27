import { CaliberFamilyId, EnvironmentSettings, SurfaceMaterialType } from '../../types/game';

/**
 * Abstracted, game-oriented projectile simulation profiles.
 * Uses fictionalized caliber families and game-tuned parameters rather than
 * real-world ballistic tables or penetration engineering.
 */
export interface AbstractedCaliberProfile {
  id: CaliberFamilyId;
  displayName: string;
  initialSpeedMps: number;
  gravityScale: number;
  windDriftFactor: number;
  maxRangeM: number;
  pelletCount: number;
  spreadRad: number;
  tracerColor: number;
}

export const CALIBER_PROFILES: Record<CaliberFamilyId, AbstractedCaliberProfile> = {
  pulse_9x: {
    id: 'pulse_9x',
    displayName: '9X Duty',
    initialSpeedMps: 92,
    gravityScale: 1.05,
    windDriftFactor: 0.45,
    maxRangeM: 95,
    pelletCount: 1,
    spreadRad: 0.008,
    tracerColor: 0xffd27d,
  },
  velocity_45c: {
    id: 'velocity_45c',
    displayName: '45C Heavy',
    initialSpeedMps: 84,
    gravityScale: 1.15,
    windDriftFactor: 0.5,
    maxRangeM: 90,
    pelletCount: 1,
    spreadRad: 0.009,
    tracerColor: 0xffc66e,
  },
  compact_46p: {
    id: 'compact_46p',
    displayName: '46P Compact',
    initialSpeedMps: 112,
    gravityScale: 0.9,
    windDriftFactor: 0.4,
    maxRangeM: 115,
    pelletCount: 1,
    spreadRad: 0.007,
    tracerColor: 0xffe29c,
  },
  tactical_55t: {
    id: 'tactical_55t',
    displayName: '55T Carbine',
    initialSpeedMps: 148,
    gravityScale: 0.78,
    windDriftFactor: 0.34,
    maxRangeM: 185,
    pelletCount: 1,
    spreadRad: 0.004,
    tracerColor: 0xffd98a,
  },
  heavy_76h: {
    id: 'heavy_76h',
    displayName: '76H Battle',
    initialSpeedMps: 158,
    gravityScale: 0.74,
    windDriftFactor: 0.28,
    maxRangeM: 215,
    pelletCount: 1,
    spreadRad: 0.0035,
    tracerColor: 0xffb85c,
  },
  scatter_12s: {
    id: 'scatter_12s',
    displayName: '12S Utility',
    initialSpeedMps: 98,
    gravityScale: 1.15,
    windDriftFactor: 0.55,
    maxRangeM: 58,
    pelletCount: 6,
    spreadRad: 0.036,
    tracerColor: 0xffba63,
  },
  match_30m: {
    id: 'match_30m',
    displayName: '30M Match',
    initialSpeedMps: 192,
    gravityScale: 0.62,
    windDriftFactor: 0.22,
    maxRangeM: 280,
    pelletCount: 1,
    spreadRad: 0.0014,
    tracerColor: 0xffe9a6,
  },
};

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface SimulatedProjectile {
  id: number;
  caliber: CaliberFamilyId;
  pos: Vec3Like;
  prevPos: Vec3Like;
  vel: Vec3Like;
  origin: Vec3Like;
  distanceTraveled: number;
  ageSec: number;
  active: boolean;
}

export interface MaterialImpactResponse {
  particleCount: number;
  sparkIntensity: number;
  decalScale: number;
  decalHex: number;
  surfaceFeedback: string;
}

export function getWindVector(env: EnvironmentSettings): Vec3Like {
  const rad = (env.windDirectionDeg * Math.PI) / 180;
  const speed = env.weather === 'rain' ? env.windSpeed * 1.25 : env.windSpeed;
  return {
    x: Math.cos(rad) * speed,
    y: 0,
    z: Math.sin(rad) * speed,
  };
}

export function stepProjectile(
  proj: SimulatedProjectile,
  dt: number,
  env: EnvironmentSettings
): void {
  if (!proj.active) return;
  const profile = CALIBER_PROFILES[proj.caliber];
  const wind = getWindVector(env);
  const safeDt = Math.min(Math.max(dt, 0), 0.05);

  proj.prevPos.x = proj.pos.x;
  proj.prevPos.y = proj.pos.y;
  proj.prevPos.z = proj.pos.z;

  // Game-controlled gravity arc + environmental wind drift + gentle distance drag
  const gravity = 9.81 * profile.gravityScale;
  const drag = env.weather === 'rain' ? 0.16 : env.weather === 'fog' ? 0.12 : 0.08;

  proj.vel.x += (wind.x * profile.windDriftFactor - proj.vel.x * drag) * safeDt;
  proj.vel.y -= gravity * safeDt;
  proj.vel.z += (wind.z * profile.windDriftFactor - proj.vel.z * drag) * safeDt;

  const dx = proj.vel.x * safeDt;
  const dy = proj.vel.y * safeDt;
  const dz = proj.vel.z * safeDt;

  proj.pos.x += dx;
  proj.pos.y += dy;
  proj.pos.z += dz;
  proj.distanceTraveled += Math.hypot(dx, dy, dz);
  proj.ageSec += safeDt;

  if (proj.distanceTraveled >= profile.maxRangeM || proj.ageSec > 3.5) {
    proj.active = false;
  }
}

export function getMaterialImpactResponse(material: SurfaceMaterialType): MaterialImpactResponse {
  const map: Record<SurfaceMaterialType, MaterialImpactResponse> = {
    soil: { particleCount: 14, sparkIntensity: 0, decalScale: 0.18, decalHex: 0x3b2a1b, surfaceFeedback: 'Soft Earth Plume' },
    mud: { particleCount: 16, sparkIntensity: 0, decalScale: 0.22, decalHex: 0x261a11, surfaceFeedback: 'Wet Mud Splatter' },
    grass: { particleCount: 12, sparkIntensity: 0, decalScale: 0.16, decalHex: 0x3a4224, surfaceFeedback: 'Turf Divot' },
    gravel: { particleCount: 16, sparkIntensity: 0.15, decalScale: 0.17, decalHex: 0x4b4840, surfaceFeedback: 'Aggregate Scatter' },
    rock: { particleCount: 15, sparkIntensity: 0.45, decalScale: 0.14, decalHex: 0x36393d, surfaceFeedback: 'Stone Chip & Dust' },
    concrete: { particleCount: 18, sparkIntensity: 0.2, decalScale: 0.16, decalHex: 0x4a4d4b, surfaceFeedback: 'Concrete Spall' },
    asphalt: { particleCount: 14, sparkIntensity: 0.25, decalScale: 0.15, decalHex: 0x1d1f21, surfaceFeedback: 'Tarmac Gouge' },
    wood: { particleCount: 16, sparkIntensity: 0, decalScale: 0.15, decalHex: 0x47301c, surfaceFeedback: 'Timber Splinter' },
    drywall: { particleCount: 20, sparkIntensity: 0, decalScale: 0.2, decalHex: 0x9c988f, surfaceFeedback: 'Gypsum Dust Burst' },
    brick: { particleCount: 18, sparkIntensity: 0.1, decalScale: 0.17, decalHex: 0x5c2b20, surfaceFeedback: 'Clay Masonry Chip' },
    glass: { particleCount: 22, sparkIntensity: 0.3, decalScale: 0.26, decalHex: 0xd9f0fa, surfaceFeedback: 'Glass Fracture' },
    metal: { particleCount: 18, sparkIntensity: 1.0, decalScale: 0.11, decalHex: 0x1e2226, surfaceFeedback: 'Steel Spark & Ping' },
    water: { particleCount: 20, sparkIntensity: 0, decalScale: 0.32, decalHex: 0x9fd0e2, surfaceFeedback: 'Water Splash Column' },
  };
  return map[material];
}
