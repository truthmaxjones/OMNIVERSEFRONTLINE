import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultSaveState,
  deserializeSaveState,
  getGraphicsPreset,
  serializeSaveState,
} from './saveStore';

test('Moto G Play low graphics preset targets 30 FPS mobile budget', () => {
  const low = getGraphicsPreset('low');
  assert.equal(low.fpsLimit, 30);
  assert.equal(low.shadowQuality, 'off');
  assert.equal(low.dynamicResolution, true);
  assert.equal(low.thermalAware, true);
  assert.ok(low.resolutionScale <= 0.8);
});

test('save state round-trips cleanly and recovers gracefully from corrupted JSON', () => {
  const initial = createDefaultSaveState();
  initial.camAppearance.glassesEnabled = false;
  initial.campaign.operationBestTimeSec = 74.2;
  initial.weaponConfigs.m4a1.weathering = 0.65;

  const raw = serializeSaveState(initial);
  const restored = deserializeSaveState(raw);
  assert.equal(restored.camAppearance.glassesEnabled, false);
  assert.equal(restored.campaign.operationBestTimeSec, 74.2);
  assert.equal(restored.weaponConfigs.m4a1.weathering, 0.65);

  const recovered = deserializeSaveState('{broken json!!!');
  assert.equal(recovered.version, 1);
  assert.equal(Object.keys(recovered.weaponConfigs).length, 15);
});
