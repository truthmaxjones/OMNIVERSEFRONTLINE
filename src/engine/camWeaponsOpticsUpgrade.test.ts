import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { SightOpticKind } from '../types/game';
import { DEFAULT_CAM_APPEARANCE } from '../state/saveStore';
import { createDefaultWeaponConfig, getWeaponById } from '../data/weapons';
import { CamJonesCharacter } from './character/camCharacter';
import {
  CAM_SCULPTED_HEAD_CONTRACT,
  validateCamHeadGeometry,
} from './character/camHeadAssetContract';
import { buildProceduralWeapon } from './weapons/weaponBuilder';
import {
  computeGripChannelPerpendicularDrift,
  computeMagazineDropOffsetLocal,
  getMagazinePresentationSpec,
  GRIP_FED_MAGAZINE_SPECS,
} from './weapons/magazinePresentation';
import { FpHandRig } from './weapons/fpHandRig';
import { resolveReloadStyle } from './weapons/weaponActionStateMachine';
import {
  computeScopeViewportGeometry,
  getOpticViewingSpec,
  OPTIC_VIEWING_SPECS,
} from './weapons/opticReticles';
import { validateSightAlignment } from './weapons/sightAlignment';
import { resolveWorkshopFaceCloseupPresentation } from './workshopCatalog';

test('Phase 1 — Cam Jones head contract, naturally open eyelids, anatomical ears, clear lenses, and non-overlapping beard', () => {
  assert.equal(CAM_SCULPTED_HEAD_CONTRACT.forwardAxis, '+Z');
  assert.equal(CAM_SCULPTED_HEAD_CONTRACT.upAxis, '+Y');
  assert.equal(CAM_SCULPTED_HEAD_CONTRACT.requiredMorphTargets.length, 7);

  const cam = new CamJonesCharacter({ ...DEFAULT_CAM_APPEARANCE, expression: 'focused' }, true, 'low');

  // Validate head geometry bounds & finite vertices via head-asset contract validator
  const headMesh = cam.root.getObjectByName('CamHeadMesh') as THREE.Mesh | undefined;
  assert.ok(headMesh && headMesh.isMesh, 'CamHeadMesh missing');
  const headValidation = validateCamHeadGeometry(headMesh.geometry);
  assert.equal(
    headValidation.valid,
    true,
    `Head geometry failed contract: ${headValidation.reasons.join('; ')}`
  );

  // Run neutral update frames in focused expression and inspect eyelids, beard, glasses, and ears
  for (let i = 0; i < 20; i++) {
    cam.update(0.05, {
      preset: 'idle',
      moveSpeed: 0,
      strafeSpeed: 0,
      isGrounded: true,
      isAiming: false,
      waterDepth: 0,
      recoilKick: 0,
      interactTimer: 0,
      weatherRain: false,
    });
  }

  const metrics = cam.getFaceInspectionMetrics();
  assert.equal(metrics.earCount, 2, 'Expected both left and right anatomical ear assemblies');
  assert.ok(
    metrics.glassesLensOpacity > 0 && metrics.glassesLensOpacity < 0.15,
    `Glasses lenses must remain subtly translucent/clear (<0.15), got ${metrics.glassesLensOpacity}`
  );
  assert.ok(
    metrics.eyelidLRotX < 0.05 && metrics.eyelidRRotX < 0.05,
    `Default focused eyelids should be naturally alert/open (<0.05 rad), got L=${metrics.eyelidLRotX.toFixed(3)} R=${metrics.eyelidRRotX.toFixed(3)}`
  );
  assert.ok(
    metrics.beardMaxYInHead < metrics.glassesMinYInHead,
    `Beard top (${metrics.beardMaxYInHead.toFixed(4)}) must sit strictly below glasses lower rim (${metrics.glassesMinYInHead.toFixed(4)})`
  );
  assert.ok(
    metrics.beardMinZInHead > -0.015,
    `Beard must stay strictly anterior in front of ears (minZ=${metrics.beardMinZInHead.toFixed(4)})`
  );

  // Portrait mode keeps head steady and arms relaxed without NaN rotations
  for (let i = 0; i < 15; i++) {
    cam.update(0.05, {
      preset: 'idle',
      moveSpeed: 0,
      strafeSpeed: 0,
      isGrounded: true,
      isAiming: false,
      waterDepth: 0,
      recoilKick: 0,
      interactTimer: 0,
      weatherRain: false,
      portraitMode: true,
    });
  }
  assert.ok(Number.isFinite(cam.rig.bones.Head.rotation.y));
  assert.ok(Number.isFinite(cam.rig.bones.ShoulderR.rotation.x));

  cam.dispose();
});

test('Phase 2 — All 3 handguns (SIG M17, Glock 19, Beretta M9) have distinct grip-rake magazine extraction with zero grip-wall clipping', () => {
  const handguns = ['sig_m17', 'glock_19', 'beretta_m9'] as const;
  const rakes = new Set<number>();
  const fpRig = new FpHandRig();

  for (const wid of handguns) {
    const spec = getMagazinePresentationSpec(wid);
    assert.ok(spec, `Missing MagazinePresentationSpec for ${wid}`);
    rakes.add(spec.gripRakeRad);
    assert.ok(spec.gripRakeRad > 0.2 && spec.gripRakeRad < 0.45);
    assert.ok(spec.clearDistanceM >= 0.11);

    // Verify extraction offset stays strictly collinear along the grip rake axis through full channel clearance
    const clearAmt = spec.clearDistanceM / spec.totalDropDistanceM;
    for (const amt of [0, 0.15, 0.35, 0.55, clearAmt]) {
      const drift = computeGripChannelPerpendicularDrift(spec, amt);
      assert.ok(
        drift < 0.0005,
        `${wid} magazine drifted ${(drift * 1000).toFixed(2)}mm perpendicular to grip channel at amount=${amt.toFixed(2)}`
      );
    }

    // Verify built 3D handgun contains its dedicated named magazine body, translates cleanly, and returns to exact seated basePos
    const def = getWeaponById(wid);
    const built = buildProceduralWeapon(createDefaultWeaponConfig(def), 'low');
    const magBody = built.root.getObjectByName(`${wid}_mag_body`);
    assert.ok(magBody, `Missing dedicated ${wid}_mag_body mesh`);

    built.root.updateMatrixWorld(true);
    const seatedPos = new THREE.Vector3();
    magBody.getWorldPosition(seatedPos);

    built.setMagDrop(0.5);
    built.root.updateMatrixWorld(true);
    const midPos = new THREE.Vector3();
    magBody.getWorldPosition(midPos);
    const midDelta = midPos.clone().sub(seatedPos);
    const expectedMid = computeMagazineDropOffsetLocal(spec, 0.5);
    assert.ok(
      midDelta.distanceTo(new THREE.Vector3(...expectedMid)) < 1e-4,
      `${wid} mid-reload magazine offset mismatch: got ${midDelta.toArray().map((n) => n.toFixed(4))} vs expected ${expectedMid.map((n) => n.toFixed(4))}`
    );
    assert.ok(
      midDelta.y < -0.05 && midDelta.z < -0.01,
      `${wid} magazine must extract downward and rearward along grip`
    );

    built.setMagDrop(1.0);
    built.root.updateMatrixWorld(true);
    const fullPos = new THREE.Vector3();
    magBody.getWorldPosition(fullPos);
    const fullDist = fullPos.distanceTo(seatedPos);
    assert.ok(fullDist >= spec.clearDistanceM, `${wid} magazine must clear grip magwell at amount=1`);

    built.setMagDrop(0);
    built.root.updateMatrixWorld(true);
    const returnPos = new THREE.Vector3();
    magBody.getWorldPosition(returnPos);
    assert.ok(
      returnPos.distanceTo(seatedPos) < 1e-6,
      `${wid} magazine failed to return strictly to seated position`
    );

    // Verify 1P gloved hand rig follows handgun reload smoothly with zero NaN
    built.root.rotation.set(0, Math.PI, 0);
    fpRig.update({
      weapon: built,
      category: def.category,
      weaponId: def.id,
      reloadStyle: resolveReloadStyle(def.id, def.category),
      reloadProgress01: 0.42,
      leftHandReloadBlend01: 1.0,
      boltCycle01: 0,
      isAiming: false,
      magDrop01: 0.65,
    });
    const snap = fpRig.getAuditSnapshot();
    assert.equal(snap.detachedPrimitiveCount, 0);
    assert.ok(snap.magAnchorPos.every((v) => Number.isFinite(v)));

    built.dispose();
  }

  assert.equal(rakes.size, 3, 'Each of the 3 handguns should have its own calibrated grip rake angle');
  fpRig.dispose();
});

test('Phase 3 — HK MP7A2 uses dedicated slim elongated through-grip PDW magazine model (never generic rifle/STANAG)', () => {
  const spec = GRIP_FED_MAGAZINE_SPECS.hk_mp7a2;
  assert.ok(spec, 'Missing GRIP_FED_MAGAZINE_SPECS.hk_mp7a2');
  assert.ok(spec.magWidthM < 0.023, `MP7A2 mag should be slim (<23mm), got ${spec.magWidthM * 1000}mm`);
  assert.ok(
    spec.magDepthM < 0.032,
    `MP7A2 mag depth should fit 4.6x30mm PDW (<32mm), got ${spec.magDepthM * 1000}mm`
  );
  assert.ok(
    spec.magLengthStdM >= 0.19,
    `MP7A2 mag should be elongated (>=190mm), got ${spec.magLengthStdM * 1000}mm`
  );

  const def = getWeaponById('hk_mp7a2');
  const built = buildProceduralWeapon(createDefaultWeaponConfig(def), 'low');

  const mp7MagBody = built.root.getObjectByName('mp7a2_magazine_body');
  const mp7Floorplate = built.root.getObjectByName('mp7a2_floorplate');
  const genericStanagBody = built.root.getObjectByName('magazine_body');

  assert.ok(mp7MagBody, 'Dedicated mp7a2_magazine_body mesh missing');
  assert.ok(mp7Floorplate, 'Dedicated mp7a2_floorplate mesh missing');
  assert.equal(
    genericStanagBody,
    undefined,
    'HK MP7A2 must NOT reuse generic STANAG/rifle magazine_body mesh'
  );

  // Verify MP7A2 through-grip collinear extraction & clean seating return
  const clearAmt = spec.clearDistanceM / spec.totalDropDistanceM;
  assert.ok(computeGripChannelPerpendicularDrift(spec, clearAmt) < 0.0005);

  built.root.updateMatrixWorld(true);
  const seatedPos = new THREE.Vector3();
  mp7MagBody.getWorldPosition(seatedPos);

  built.setMagDrop(0.75);
  built.root.updateMatrixWorld(true);
  const dropPos = new THREE.Vector3();
  mp7MagBody.getWorldPosition(dropPos);
  assert.ok(
    dropPos.y < seatedPos.y - 0.1 && dropPos.z < seatedPos.z - 0.02,
    `MP7A2 mag should slide down & rearward along grip: delta=${dropPos.clone().sub(seatedPos).toArray().map((n) => n.toFixed(4))}`
  );

  built.setMagDrop(0);
  built.root.updateMatrixWorld(true);
  const returnPos = new THREE.Vector3();
  mp7MagBody.getWorldPosition(returnPos);
  assert.ok(returnPos.distanceTo(seatedPos) < 1e-6);

  built.dispose();
});

test('Phase 4 — Optics have distinct reticles, enlarged circular magnified scope apertures across wide & short landscape, and aligned 3D sights', () => {
  const poweredKinds: SightOpticKind[] = [
    'micro_red_dot',
    'tube_red_dot',
    'holo',
    'prism_4x',
    'lpvo',
    'sniper_scope',
  ];
  const styleIds = new Set<string>();

  for (const kind of poweredKinds) {
    const spec = getOpticViewingSpec(kind);
    assert.ok(spec, `Missing optic viewing spec for ${kind}`);
    styleIds.add(spec.reticleStyleId);
    assert.ok(spec.displayLabel.length > 0);
  }
  assert.equal(styleIds.size, poweredKinds.length, 'Every powered optic must have a distinct reticle style');

  // Magnified scopes must have enlarged strictly circular viewing apertures (>= 78% viewport min dimension vs old 54%)
  const magnifiedKinds: SightOpticKind[] = ['prism_4x', 'lpvo', 'sniper_scope'];
  const viewports: Array<[number, number]> = [
    [1440, 900],
    [844, 390],
  ];
  for (const kind of magnifiedKinds) {
    const spec = OPTIC_VIEWING_SPECS[kind];
    assert.equal(spec.isMagnifiedScope, true);
    assert.ok(
      spec.apertureFractionOfMinDim >= 0.78,
      `${kind} apertureFractionOfMinDim (${spec.apertureFractionOfMinDim}) must be >= 0.78`
    );

    for (const [w, h] of viewports) {
      for (const tier of ['low', 'medium', 'high'] as const) {
        const geom = computeScopeViewportGeometry(kind, w, h, tier, 2);
        assert.equal(geom.centerX, w / 2);
        assert.equal(geom.centerY, h / 2);
        assert.equal(
          geom.apertureDiameterPx,
          Math.round(Math.min(w, h) * spec.apertureFractionOfMinDim)
        );
        assert.ok(geom.apertureRadiusPx > Math.min(w, h) * 0.38, 'Scope aperture must be generously enlarged');
        assert.ok(geom.fineStrokePx >= 0.85 && geom.fineStrokePx <= 1.8);
        assert.ok(geom.mediumStrokePx >= 1.5 && geom.mediumStrokePx <= 2.8);
      }
    }
  }

  // Verify 3D sight alignment passes for representative weapons equipped with each optic
  const opticSamples: Array<[string, string]> = [
    ['sig_m17', 'optic_micro_rd'],
    ['hk_mp7a2', 'optic_red_dot'],
    ['m4a1', 'optic_holo'],
    ['m4a1', 'optic_acog_4x'],
    ['mk18', 'optic_lpvo_1_6'],
    ['m40a5', 'optic_sniper_8x'],
  ];
  for (const [weaponId, opticId] of opticSamples) {
    const def = getWeaponById(weaponId);
    const cfg = createDefaultWeaponConfig(def);
    cfg.attachments.optic = opticId;
    const built = buildProceduralWeapon(cfg, 'low');
    const check = validateSightAlignment(built.sightAnchor.position, built.sightMeta);
    assert.equal(
      check.valid,
      true,
      `Sight alignment failed for ${weaponId} + ${opticId}: ${check.issues.join('; ')}`
    );
    built.dispose();
  }
});

test('Phase 5 — Character Studio face_closeup hides active weapon/optic in portrait mode and cleanly restores on exit', () => {
  const closeup = resolveWorkshopFaceCloseupPresentation('face_closeup', true, 'weapon_aim');
  assert.equal(closeup.isFaceCloseup, true);
  assert.equal(closeup.hideWeaponAndEquipment, true);
  assert.equal(closeup.portraitMode, true);
  assert.equal(closeup.effectiveAdsPreview, false);
  assert.equal(closeup.allowMuzzleFlash, false);
  assert.equal(closeup.effectiveAnimPreset, 'idle');

  const otherViews = ['full_front', 'three_quarter', 'side_profile', 'rear_gear', 'upper_body'] as const;
  for (const view of otherViews) {
    const restored = resolveWorkshopFaceCloseupPresentation(view, true, 'weapon_aim');
    assert.equal(restored.isFaceCloseup, false);
    assert.equal(restored.hideWeaponAndEquipment, false);
    assert.equal(restored.portraitMode, false);
    assert.equal(restored.effectiveAdsPreview, true);
    assert.equal(restored.allowMuzzleFlash, true);
    assert.equal(restored.effectiveAnimPreset, 'weapon_aim');
  }
});

test('Phase 6 — Repository hygiene: zero prompt .txt files in public/ and all 6 prompt docs preserved in docs/aistudio-prompts/', () => {
  const publicDir = path.resolve(process.cwd(), 'public');
  const docsPromptsDir = path.resolve(process.cwd(), 'docs', 'aistudio-prompts');

  const walkTxt = (dir: string): string[] => {
    if (!fs.existsSync(dir)) return [];
    const results: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) results.push(...walkTxt(full));
      else if (entry.name.toLowerCase().endsWith('.txt')) results.push(full);
    }
    return results;
  };

  const publicTxtFiles = walkTxt(publicDir);
  assert.equal(
    publicTxtFiles.length,
    0,
    `Expected zero .txt files in public/, found: ${publicTxtFiles.join(', ')}`
  );

  const archivedTxtFiles = walkTxt(docsPromptsDir);
  assert.ok(
    archivedTxtFiles.length >= 6,
    `Expected all 6 prompt .txt files archived in docs/aistudio-prompts/, found ${archivedTxtFiles.length}`
  );
});
