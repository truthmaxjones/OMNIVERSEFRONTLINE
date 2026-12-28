import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DEFAULT_CAM_APPEARANCE } from '../../state/saveStore';
import { WEAPONS } from '../../data/weapons';
import {
  buildCamHeadMorphAttributes,
  CAM_ANATOMY,
  CAM_FACIAL_MORPH_NAMES,
  sculptCamHeadPoint,
} from './camAnatomy';
import { CamJonesCharacter } from './camCharacter';

test('Cam head anatomy spec uses grounded masculine proportions (non-egg aspect ratio)', () => {
  const aspect = CAM_ANATOMY.headWidthM / CAM_ANATOMY.headHeightM;
  // Realistic adult male head width/height ratio sits around 0.74 - 0.84
  assert.ok(aspect >= 0.74 && aspect <= 0.84, `Unexpected head width/height aspect ratio: ${aspect.toFixed(3)}`);
  assert.ok(CAM_ANATOMY.jawWidthM >= 0.125 && CAM_ANATOMY.jawWidthM <= 0.148);
});

test('Cam head morph target builder generates all 7 named facial morph shapes with valid displacements', () => {
  const headGeo = new THREE.SphereGeometry(1, 24, 24);
  const posAttr = headGeo.attributes.position as THREE.BufferAttribute;
  const unitNormals = new Float32Array(posAttr.count * 3);
  const basePositions = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const nx = posAttr.getX(i);
    const ny = posAttr.getY(i);
    const nz = posAttr.getZ(i);
    unitNormals[i * 3] = nx;
    unitNormals[i * 3 + 1] = ny;
    unitNormals[i * 3 + 2] = nz;
    const sculpted = sculptCamHeadPoint(nx, ny, nz);
    basePositions[i * 3] = sculpted.x;
    basePositions[i * 3 + 1] = sculpted.y;
    basePositions[i * 3 + 2] = sculpted.z;
    posAttr.setXYZ(i, sculpted.x, sculpted.y, sculpted.z);
  }
  const morphs = buildCamHeadMorphAttributes(unitNormals, basePositions);

  assert.equal(morphs.length, CAM_FACIAL_MORPH_NAMES.length);
  assert.deepEqual(
    morphs.map((m) => m.name),
    [...CAM_FACIAL_MORPH_NAMES]
  );

  for (const attr of morphs) {
    assert.equal(attr.count, posAttr.count, `Morph ${attr.name} vertex count mismatch`);
    let maxDelta = 0;
    for (let i = 0; i < posAttr.count; i++) {
      const dx = attr.getX(i) - posAttr.getX(i);
      const dy = attr.getY(i) - posAttr.getY(i);
      const dz = attr.getZ(i) - posAttr.getZ(i);
      assert.ok(Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz), `NaN in morph ${attr.name}`);
      maxDelta = Math.max(maxDelta, Math.hypot(dx, dy, dz));
    }
    assert.ok(maxDelta > 0.002 && maxDelta < 0.035, `Morph ${attr.name} max displacement out of realistic range: ${maxDelta}`);
  }
  headGeo.dispose();
});

test('CamJonesCharacter attaches genuine morph targets, respects facialDetail tiers, and drives expressions cleanly', () => {
  const cam = new CamJonesCharacter({ ...DEFAULT_CAM_APPEARANCE, expression: 'stern' }, true, 'low');

  // Verify headMesh has live morphTargetDictionary & morphTargetInfluences
  const foundHead = cam.root.getObjectByName('CamHeadMesh') as THREE.Mesh | undefined;
  assert.ok(foundHead && foundHead.isMesh, 'CamHeadMesh not found in character rig');
  assert.ok(foundHead.morphTargetDictionary, 'CamHeadMesh missing morphTargetDictionary');
  assert.ok(foundHead.morphTargetInfluences, 'CamHeadMesh missing morphTargetInfluences');
  for (const name of CAM_FACIAL_MORPH_NAMES) {
    assert.ok(name in foundHead.morphTargetDictionary, `Missing morph target "${name}" on CamHeadMesh`);
  }

  // High detail: stern expression drives browFurrow positively
  cam.setFacialDetail('high');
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
    });
  }
  const sternFurrow = cam.getMorphTargetWeight('browFurrow');
  assert.ok(sternFurrow > 0.25, `Expected browFurrow > 0.25 in stern expression, got ${sternFurrow}`);

  // Low detail scales down secondary morphs while keeping rig stable
  cam.setFacialDetail('low');
  for (let i = 0; i < 20; i++) {
    cam.update(0.05, {
      preset: 'sniper_stand',
      moveSpeed: 0,
      strafeSpeed: 0,
      isGrounded: true,
      isAiming: true,
      waterDepth: 0,
      recoilKick: 0.4,
      interactTimer: 0,
      weatherRain: false,
      weaponId: WEAPONS[0].id,
      weaponCategory: WEAPONS[0].category,
    });
  }
  const lowFurrow = cam.getMorphTargetWeight('browFurrow');
  assert.ok(lowFurrow < sternFurrow, `Expected low facial detail to reduce browFurrow (${lowFurrow} < ${sternFurrow})`);

  // Verify sculpted inner beard volume stays strictly on the front face/jaw (never wraps around back of skull!)
  const beardVol = cam.root.getObjectByName('CamBeardVolume') as THREE.Mesh | undefined;
  assert.ok(beardVol && beardVol.isMesh, 'CamBeardVolume mesh missing');
  const bPos = beardVol.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) {
    assert.ok(
      bPos.getZ(i) > 0.005,
      `CamBeardVolume vertex ${i} wrapped behind skull: z=${bPos.getZ(i).toFixed(4)}`
    );
  }

  cam.dispose();
});

test('3P right-handed shoulder stance allows 2-bone left-arm IK to reach weapon foregrips on M4A1, RPK, and M40A5', async () => {
  const { createDefaultWeaponConfig, getWeaponById } = await import('../../data/weapons');
  const { buildProceduralWeapon } = await import('../weapons/weaponBuilder');
  const { seatThirdPersonWeaponInMount } = await import('../weapons/thirdPersonAlignment');

  const cam = new CamJonesCharacter({ ...DEFAULT_CAM_APPEARANCE }, true, 'low');
  const checkIds = ['m4a1', 'rpk', 'm40a5'];
  const checkPresets: Array<'weapon_aim' | 'sniper_stand' | 'weapon_ready'> = [
    'weapon_aim',
    'sniper_stand',
    'weapon_ready',
  ];

  const handLWorld = new THREE.Vector3();
  const foregripWorld = new THREE.Vector3();

  for (const wid of checkIds) {
    const def = getWeaponById(wid);
    const rig = buildProceduralWeapon(createDefaultWeaponConfig(def), 'low');
    seatThirdPersonWeaponInMount(rig.root, rig.gripAnchor.position, def.id, def.category);
    cam.weaponMount.add(rig.root);

    for (const preset of checkPresets) {
      for (let step = 0; step < 30; step++) {
        cam.update(0.05, {
          preset,
          moveSpeed: 0,
          strafeSpeed: 0,
          isGrounded: true,
          isAiming: preset !== 'weapon_ready',
          waterDepth: 0,
          recoilKick: 0,
          interactTimer: 0,
          weatherRain: false,
          weaponId: def.id,
          weaponCategory: def.category,
          foregripAnchorObj: rig.foregripAnchor,
        });
      }
      cam.root.updateMatrixWorld(true);
      // Gloved palm center is at (0, -0.038, 0) in handL local space
      handLWorld.set(0, -0.038, 0);
      cam.rig.bones.HandL.localToWorld(handLWorld);
      rig.foregripAnchor.getWorldPosition(foregripWorld);

      const dist = handLWorld.distanceTo(foregripWorld);
      assert.ok(
        dist < 0.085,
        `${wid} in ${preset}: left hand palm missed foregripAnchor by ${(dist * 100).toFixed(1)}cm`
      );
    }

    cam.weaponMount.remove(rig.root);
    rig.dispose();
  }
  cam.dispose();
});
