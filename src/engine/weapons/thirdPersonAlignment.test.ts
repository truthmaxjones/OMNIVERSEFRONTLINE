import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WEAPONS } from '../../data/weapons';
import { CharacterAnimPreset } from '../../types/game';
import {
  computeDesiredThirdPersonWeaponPose,
  getCanonicalGripAnchor,
  getThirdPersonGripSpec,
  seatThirdPersonWeaponInMount,
  solveThirdPersonWeaponMountQuaternion,
} from './thirdPersonAlignment';

const ALL_PRESETS: CharacterAnimPreset[] = [
  'idle',
  'walk',
  'jog',
  'sprint',
  'crouch',
  'kneel',
  'prone',
  'jump',
  'interact',
  'swim',
  'weapon_ready',
  'weapon_aim',
  'reload',
  'sniper_stand',
  'sniper_kneel',
  'sniper_prone',
  'weather_react',
];

test('all 17 weapons have valid third-person grip specs and canonical grip seating', () => {
  assert.equal(WEAPONS.length, 17);
  for (const weapon of WEAPONS) {
    const spec = getThirdPersonGripSpec(weapon.id, weapon.category);
    const anchor = getCanonicalGripAnchor(weapon.id);
    assert.ok(Number.isFinite(spec.aimPitchBiasRad), `${weapon.id} aimPitchBiasRad finite`);
    assert.ok(Number.isFinite(spec.readyYawRad), `${weapon.id} readyYawRad finite`);
    assert.ok(Number.isFinite(anchor.x) && Number.isFinite(anchor.y) && Number.isFinite(anchor.z));

    const root = new THREE.Group();
    seatThirdPersonWeaponInMount(root, anchor, weapon.id, weapon.category);

    // Weapon root sits with identity rotation inside weaponMount and gripAnchor lands within 3cm of palm origin
    assert.ok(Math.abs(root.rotation.x) < 1e-6);
    assert.ok(Math.abs(root.rotation.y) < 1e-6);
    assert.ok(Math.abs(root.rotation.z) < 1e-6);

    const seatedGrip = anchor.clone().add(root.position);
    assert.ok(
      seatedGrip.length() < 0.03,
      `${weapon.id} seated gripAnchor distance ${seatedGrip.length()} exceeds 3cm`
    );
  }
});

test('parent-space mount quaternion solver aligns barrel straight forward in aim and sniper poses regardless of handR rotation', () => {
  const aimPresets: CharacterAnimPreset[] = ['weapon_aim', 'sniper_stand', 'sniper_kneel', 'sniper_prone'];
  const charRootQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.72, 0));
  const charForwardWorld = new THREE.Vector3(0, 0, 1).applyQuaternion(charRootQuat).normalize();
  const charUpWorld = new THREE.Vector3(0, 1, 0);

  // Test arbitrary awkward handR orientations (simulating bent wrist/arm bone chains)
  const handOrientations = [
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.1, 0.45, -0.32)),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.55, -0.62, 0.48)),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, 1.15, -0.78)),
  ];

  for (const weapon of WEAPONS) {
    for (const preset of aimPresets) {
      const desired = computeDesiredThirdPersonWeaponPose({
        weaponId: weapon.id,
        weaponCategory: weapon.category,
        preset,
        isAiming: true,
        isReloading: false,
        isSwimming: false,
        isInteract: false,
        isWeatherReact: false,
        moveSpeed: 0,
        reloadTilt01: 0,
        equipOffset01: 0,
        recoilKick: 0,
      });

      for (const handRWorldQuat of handOrientations) {
        const localMountQuat = new THREE.Quaternion();
        solveThirdPersonWeaponMountQuaternion(
          charRootQuat,
          handRWorldQuat,
          desired,
          localMountQuat
        );

        // Resulting weapon world quaternion = handRWorldQuat * localMountQuat
        const weaponWorldQuat = handRWorldQuat.clone().multiply(localMountQuat);
        const barrelWorld = new THREE.Vector3(0, 0, 1).applyQuaternion(weaponWorldQuat).normalize();
        const weaponUpWorld = new THREE.Vector3(0, 1, 0).applyQuaternion(weaponWorldQuat).normalize();

        // Barrel points forward (+Z in character space) with high precision (zero 25 deg yaw drift!)
        const forwardDot = barrelWorld.dot(charForwardWorld);
        assert.ok(
          forwardDot > 0.992,
          `${weapon.id} in ${preset} barrel alignment dot=${forwardDot.toFixed(4)} < 0.992`
        );
        // Weapon remains upright (+Y up, never flipped sideways or upside down)
        assert.ok(
          weaponUpWorld.dot(charUpWorld) > 0.95,
          `${weapon.id} in ${preset} weapon up dot=${weaponUpWorld.dot(charUpWorld).toFixed(4)} < 0.95`
        );
      }
    }
  }
});

test('all 17 animation presets produce finite non-NaN mount quaternions for every weapon', () => {
  const charRootQuat = new THREE.Quaternion();
  const handRWorldQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.7, 0.25, -0.15));
  const out = new THREE.Quaternion();

  for (const weapon of WEAPONS) {
    for (const preset of ALL_PRESETS) {
      const desired = computeDesiredThirdPersonWeaponPose({
        weaponId: weapon.id,
        weaponCategory: weapon.category,
        preset,
        isAiming: preset === 'weapon_aim' || preset.startsWith('sniper_'),
        isReloading: preset === 'reload',
        isSwimming: preset === 'swim',
        isInteract: preset === 'interact',
        isWeatherReact: preset === 'weather_react',
        moveSpeed: preset === 'sprint' ? 6.0 : preset === 'jog' ? 3.5 : 0,
        reloadTilt01: preset === 'reload' ? 0.6 : 0,
        equipOffset01: 0,
        recoilKick: 0.2,
      });
      solveThirdPersonWeaponMountQuaternion(charRootQuat, handRWorldQuat, desired, out);
      assert.ok(
        Number.isFinite(out.x) &&
          Number.isFinite(out.y) &&
          Number.isFinite(out.z) &&
          Number.isFinite(out.w),
        `${weapon.id} ${preset} produced NaN quaternion`
      );
      assert.ok(Math.abs(out.length() - 1) < 1e-4, `${weapon.id} ${preset} quaternion not unit length`);
    }
  }
});
