import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBuildingColliders,
  groundHeightAt,
  resolveCircleAabbCollision,
  streamCenterXAtZ,
  surfaceTypeAt,
  WATER_POND_CENTER,
  waterDepthAt,
  zoneNameAt,
} from './terrainMath';

test('installation compound and spawn plaza sit flat at datum y=0', () => {
  const spawnY = groundHeightAt(0, 14);
  const plazaY = groundHeightAt(0, 2);
  const gunsmithPadY = groundHeightAt(24, 2);
  assert.ok(Math.abs(spawnY) < 0.05, `Expected flat spawn pad, got ${spawnY}`);
  assert.ok(Math.abs(plazaY) < 0.05);
  assert.ok(Math.abs(gunsmithPadY) < 0.05);
});

test('Appalachian pond supports deep swimming and stream supports wading', () => {
  const pondDepth = waterDepthAt(WATER_POND_CENTER.x, WATER_POND_CENTER.z);
  assert.ok(pondDepth > 1.2, `Expected swimming depth > 1.2m in pond, got ${pondDepth}`);

  const streamX = streamCenterXAtZ(-20);
  const streamDepth = waterDepthAt(streamX, -20);
  assert.ok(streamDepth > 0.15 && streamDepth < 1.15, `Expected wading depth in stream, got ${streamDepth}`);
});

test('surface material classifier returns distinct terrain surfaces across Proving Grounds', () => {
  assert.equal(surfaceTypeAt(0, 30), 'asphalt');
  assert.equal(surfaceTypeAt(0, 4), 'concrete');
  assert.equal(surfaceTypeAt(WATER_POND_CENTER.x, WATER_POND_CENTER.z), 'water');
  assert.equal(surfaceTypeAt(48, 36), 'rock');
  assert.equal(zoneNameAt(0, 4), 'Central Compound Plaza');
  assert.equal(zoneNameAt(48, 36), 'Ridge Overlook Trail');
});

test('building colliders block solid walls while allowing entry through open doorways', () => {
  const cols = buildBuildingColliders();
  // Character studio (-24, 2) has open east doorway at x = -18, z = 2
  const thruDoor = resolveCircleAabbCollision(-18, 2, 0.42, cols);
  assert.ok(Math.abs(thruDoor.x - -18) < 0.05, 'Player should pass cleanly through east doorway');

  // Solid north wall of Character studio at x = -24, z = -4
  const againstWall = resolveCircleAabbCollision(-24, -4, 0.42, cols);
  assert.ok(Math.abs(againstWall.z - -4) > 0.2, 'Solid north wall should push player out');
});
