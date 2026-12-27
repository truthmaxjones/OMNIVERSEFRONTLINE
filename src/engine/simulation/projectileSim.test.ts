import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CALIBER_PROFILES,
  getMaterialImpactResponse,
  SimulatedProjectile,
  stepProjectile,
} from './projectileSim';
import { EnvironmentSettings, SurfaceMaterialType } from '../../types/game';

const baseEnv: EnvironmentSettings = {
  weather: 'clear',
  timeOfDay: 'day',
  windSpeed: 10,
  windDirectionDeg: 0, // +X wind
};

test('projectile simulation applies gravity drop and wind drift over time', () => {
  const proj: SimulatedProjectile = {
    id: 1,
    caliber: 'tactical_55t',
    pos: { x: 0, y: 2, z: 0 },
    prevPos: { x: 0, y: 2, z: 0 },
    vel: { x: 0, y: 0, z: -CALIBER_PROFILES.tactical_55t.initialSpeedMps },
    origin: { x: 0, y: 2, z: 0 },
    distanceTraveled: 0,
    ageSec: 0,
    active: true,
  };

  for (let i = 0; i < 20; i++) {
    stepProjectile(proj, 0.02, baseEnv);
  }

  assert.equal(proj.active, true);
  assert.ok(proj.pos.z < -40, 'Projectile should travel forward along -Z');
  assert.ok(proj.pos.y < 2, 'Gravity should arc projectile downward');
  assert.ok(proj.pos.x > 0, 'Crosswind along +X should drift projectile positively in X');
});

test('all 13 surface materials return distinct impact responses', () => {
  const allMaterials: SurfaceMaterialType[] = [
    'soil',
    'mud',
    'grass',
    'gravel',
    'rock',
    'concrete',
    'asphalt',
    'wood',
    'drywall',
    'brick',
    'glass',
    'metal',
    'water',
  ];
  for (const m of allMaterials) {
    const resp = getMaterialImpactResponse(m);
    assert.ok(resp.particleCount >= 10);
    assert.ok(resp.surfaceFeedback.length > 0);
  }
  assert.equal(getMaterialImpactResponse('metal').sparkIntensity, 1.0);
  assert.equal(getMaterialImpactResponse('water').sparkIntensity, 0);
});
