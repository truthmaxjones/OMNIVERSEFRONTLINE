import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDefaultWeaponConfig, getWeaponById, WEAPONS } from '../data/weapons';
import { deserializeSaveState, getGraphicsPreset } from '../state/saveStore';
import { getWorkshopWeaponGroups, resolveWorkshopPoseSelection } from './workshopCatalog';
import {
  createAdaptiveResState,
  resolveGraphicsRuntime,
  stepAdaptiveResolution,
} from './graphicsQuality';
import { buildProceduralWeapon } from './weapons/weaponBuilder';
import { FpHandRig, getWeaponReloadInteractionMeta } from './weapons/fpHandRig';
import { resolveReloadStyle } from './weapons/weaponActionStateMachine';

test('Character Workshop weapon selector dynamically includes all 17 weapons grouped by category', () => {
  const groups = getWorkshopWeaponGroups();
  const flattenedIds = groups.flatMap((g) => g.weapons.map((w) => w.id));
  const uniqueIds = new Set(flattenedIds);

  assert.equal(flattenedIds.length, 17);
  assert.equal(uniqueIds.size, 17);
  for (const w of WEAPONS) {
    assert.ok(uniqueIds.has(w.id), `Weapon ${w.id} missing from Workshop weapon groups`);
  }
});

test('Workshop pose selection preserves selected weapon across sniper and non-sniper poses', () => {
  const nonPrecisionWeapons = ['m4a1', 'rpk', 'sig_m17', 'hk_mp5a3', 'mossberg_500', 'm240b'];
  for (const wid of nonPrecisionWeapons) {
    const res = resolveWorkshopPoseSelection('sniper_prone', wid);
    assert.equal(res.nextWeaponId, wid, `Pose selection must NOT overwrite ${wid}`);
    assert.equal(res.nextPreset, 'sniper_prone');
    assert.ok(res.compatibilityNotice !== null, `Expected optional compatibility notice for ${wid}`);
    assert.equal(res.recommendedWeaponId, 'm40a5');
  }

  // Precision weapons trigger no compatibility warning
  const m40Res = resolveWorkshopPoseSelection('sniper_stand', 'm40a5');
  assert.equal(m40Res.nextWeaponId, 'm40a5');
  assert.equal(m40Res.compatibilityNotice, null);
  assert.equal(m40Res.recommendedWeaponId, null);
});

test('Graphics runtime clamps texture size, anisotropy, and shadow maps to WebGL capabilities', () => {
  const highPreset = getGraphicsPreset('high');
  const clamped = resolveGraphicsRuntime(highPreset, {
    maxTextureSize: 512,
    maxAnisotropy: 4,
    isSoftwareGl: false,
    isMobile: true,
    deviceMemoryGb: 3,
  });

  assert.ok(clamped.textureSizePx <= 512);
  assert.equal(clamped.textureTier, 'medium', 'Constrained 3GB mobile device clamps high textures to medium');
  assert.equal(clamped.anisotropy, 4, 'Anisotropy clamped to WebGL maxAnisotropy=4');
  assert.equal(clamped.shadowMapSizePx, 512, 'Shadow map clamped to maxTextureSize=512');

  const lowPreset = getGraphicsPreset('low');
  const androidLow = resolveGraphicsRuntime(lowPreset, {
    maxTextureSize: 4096,
    maxAnisotropy: 16,
    isSoftwareGl: false,
    isMobile: true,
    deviceMemoryGb: 4,
  });
  assert.equal(androidLow.shadowsEnabled, false);
  assert.equal(androidLow.vegetationDensity, 'low');
  assert.equal(androidLow.facialDetail, 'low');
  assert.equal(androidLow.fpsLimit, 30);
  assert.equal(androidLow.anisotropy, 2);
  assert.equal(androidLow.reflectionsEnabled, false);
  assert.ok(androidLow.environmentIntensityOutdoor < 0.3);

  // Legacy saves without new optional fields deserialize cleanly with defaults
  const legacy = deserializeSaveState(
    JSON.stringify({
      version: 1,
      graphics: { preset: 'low', resolutionScale: 0.75, shadowQuality: 'off' },
    })
  );
  assert.ok(legacy.graphics.textureQuality !== undefined);
  assert.ok(legacy.graphics.anisotropy !== undefined);
  assert.ok(legacy.graphics.facialDetail !== undefined);
});

test('Adaptive resolution hysteresis scales down on sustained low FPS and avoids oscillation inside deadband', () => {
  let state = createAdaptiveResState(1.0);

  // Inside deadband (target 30, FPS 28): should NOT oscillate or change
  for (let i = 0; i < 30; i++) {
    const step = stepAdaptiveResolution(state, {
      dtSec: 0.1,
      smoothedFps: 28,
      targetFps: 30,
      minScale: 0.55,
      maxScale: 1.0,
      enabled: true,
    });
    state = step.nextState;
    assert.equal(step.changed, false);
  }
  assert.equal(state.currentScale, 1.0);

  // Sustained low FPS (20 FPS vs 30 target): drops by 0.05 after dwell time, then respects cooldown
  let changes = 0;
  for (let i = 0; i < 12; i++) {
    const step = stepAdaptiveResolution(state, {
      dtSec: 0.1,
      smoothedFps: 20,
      targetFps: 30,
      minScale: 0.55,
      maxScale: 1.0,
      enabled: true,
    });
    state = step.nextState;
    if (step.changed) changes++;
  }
  assert.equal(changes, 1, 'Expected exactly 1 controlled step down within 1.2s window');
  assert.equal(state.currentScale, 0.95);

  // Sustained high FPS recovers smoothly after cooldown + dwell
  for (let i = 0; i < 50; i++) {
    const step = stepAdaptiveResolution(state, {
      dtSec: 0.1,
      smoothedFps: 35,
      targetFps: 30,
      minScale: 0.55,
      maxScale: 1.0,
      enabled: true,
    });
    state = step.nextState;
  }
  assert.equal(state.currentScale, 1.0);
});

test('FpHandRig reload anchors derive directly from each weapon magAnchor across all categories', () => {
  const rig = new FpHandRig();
  const sampleWeapons = ['sig_m17', 'hk_mp5a3', 'm4a1', 'ak12', 'mossberg_500', 'm40a5', 'rpk', 'm240b'];
  const magPositions = new Map<string, [number, number, number]>();

  for (const wid of sampleWeapons) {
    const def = getWeaponById(wid);
    const cfg = createDefaultWeaponConfig(def);
    const built = buildProceduralWeapon(cfg, 'low');
    built.root.rotation.set(0, Math.PI, 0);
    const reloadStyle = resolveReloadStyle(def.id, def.category);
    const meta = getWeaponReloadInteractionMeta(def.id, def.category, reloadStyle);

    // Update at magazine detach phase (p = 0.33, full reload blend = 1)
    rig.update({
      weapon: built,
      category: def.category,
      weaponId: def.id,
      reloadStyle,
      reloadProgress01: 0.33,
      leftHandReloadBlend01: 1.0,
      boltCycle01: 0,
      isAiming: false,
      magDrop01: 0.4,
      feedCoverOpen01: reloadStyle === 'lmg_belt' ? 1 : 0,
    });

    const snap = rig.getAuditSnapshot();
    assert.equal(snap.detachedPrimitiveCount, 0);
    assert.ok(snap.leftForearmLengthM >= 0.18 && snap.leftForearmLengthM <= 0.55);
    assert.ok(snap.magAnchorPos.every((v) => Number.isFinite(v)));

    // Verify expected magAnchor transform matches fpRoot-space magAnchorPos
    const expected = built.magAnchor.position
      .clone()
      .add(new THREE.Vector3(...meta.magGrabOffsetLocal))
      .applyQuaternion(built.root.quaternion);
    const dist = expected.distanceTo(new THREE.Vector3(...snap.magAnchorPos));
    assert.ok(dist < 1e-4, `${wid} magAnchorPos mismatch: dist=${dist}`);

    magPositions.set(wid, snap.magAnchorPos);
    built.dispose();
  }

  // Confirm M240B side belt box and handgun grip-well produce genuinely distinct reload coordinates
  const m240Mag = new THREE.Vector3(...magPositions.get('m240b')!);
  const m17Mag = new THREE.Vector3(...magPositions.get('sig_m17')!);
  const m4Mag = new THREE.Vector3(...magPositions.get('m4a1')!);
  assert.ok(m240Mag.distanceTo(m4Mag) > 0.04, 'M240B reload anchor must differ from M4A1');
  assert.ok(m17Mag.distanceTo(m4Mag) > 0.06, 'Handgun reload anchor must differ from M4A1');

  rig.dispose();
});
