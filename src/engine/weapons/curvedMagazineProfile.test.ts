import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDefaultWeaponConfig, getWeaponById } from '../../data/weapons';
import { buildProceduralWeapon } from './weaponBuilder';
import {
  computeCurvedMagazineFloorplate,
  computeSafeMagazineRib,
  CurvedMagazineParams,
  evaluateCurvedMagazineAtY,
} from './curvedMagazineProfile';

const CURVED_MAG_CONFIGS: Array<{ name: string; params: CurvedMagazineParams; ribCount: number }> = [
  { name: 'RPK 45-rd Curved', params: { topY: -0.02, magH: 0.235, magD: 0.060, magW: 0.027, mz: 0.14, curveZ: 0.105 }, ribCount: 4 },
  { name: 'AK-12 30-rd Curved', params: { topY: -0.02, magH: 0.165, magD: 0.060, magW: 0.027, mz: 0.12, curveZ: 0.068 }, ribCount: 3 },
  { name: 'MP5A3 30-rd Curved', params: { topY: -0.02, magH: 0.145, magD: 0.034, magW: 0.023, mz: 0.11, curveZ: 0.044 }, ribCount: 3 },
  { name: 'M4A1 STANAG 30-rd', params: { topY: -0.01, magH: 0.142, magD: 0.058, magW: 0.023, mz: 0.062, curveZ: 0.024, straightDrop: 0.042 }, ribCount: 4 },
  { name: 'M4A1 PMAG Windowed', params: { topY: -0.01, magH: 0.142, magD: 0.058, magW: 0.023, mz: 0.062, curveZ: 0.026, straightDrop: 0.042 }, ribCount: 5 },
  { name: 'M4A1 Extended 40-rd', params: { topY: -0.01, magH: 0.192, magD: 0.058, magW: 0.023, mz: 0.062, curveZ: 0.033, straightDrop: 0.042 }, ribCount: 5 },
];

test('every curved magazine rib stays strictly inside front/rear Bézier body bounds at all 4 rotated YZ corners', () => {
  for (const cfg of CURVED_MAG_CONFIGS) {
    for (let r = 1; r <= cfg.ribCount; r++) {
      const frac = 0.20 + (r / (cfg.ribCount + 1)) * 0.62;
      const rib = computeSafeMagazineRib(cfg.params, frac, 0.0048, 0.0045);
      assert.ok(rib.depthZ > 0.012, `${cfg.name} rib ${r} depth collapsed: ${rib.depthZ}`);

      const cosX = Math.cos(rib.rotationX);
      const sinX = Math.sin(rib.rotationX);
      const halfY = rib.heightY * 0.5;
      const halfZ = rib.depthZ * 0.5;

      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const ly = sy * halfY;
          const lz = sz * halfZ;
          // Three.js rotation around +X: y' = y*cos - z*sin, z' = y*sin + z*cos
          const wy = rib.y + (ly * cosX - lz * sinX);
          const wz = rib.z + (ly * sinX + lz * cosX);
          const bounds = evaluateCurvedMagazineAtY(cfg.params, wy);

          assert.ok(
            wz >= bounds.rearZ + 0.001,
            `${cfg.name} rib ${r} corner (${sy},${sz}) protrudes past rear spine: wz=${wz.toFixed(5)} < rearZ=${bounds.rearZ.toFixed(5)}`
          );
          assert.ok(
            wz <= bounds.frontZ - 0.001,
            `${cfg.name} rib ${r} corner (${sy},${sz}) protrudes past front face: wz=${wz.toFixed(5)} > frontZ=${bounds.frontZ.toFixed(5)}`
          );
        }
      }
    }
  }
});

test('curved magazine floorplate follows forward curvature geometry cleanly', () => {
  for (const cfg of CURVED_MAG_CONFIGS) {
    const fp = computeCurvedMagazineFloorplate(cfg.params);
    assert.ok(fp.depthZ >= cfg.params.magD, `${cfg.name} floorplate depth too narrow (${fp.depthZ} < ${cfg.params.magD})`);
    assert.ok(fp.rotationX < 0, `${cfg.name} floorplate should tilt front-up along forward curve (rotX=${fp.rotationX})`);
    assert.ok(fp.z > cfg.params.mz, `${cfg.name} floorplate z should shift forward (+Z) relative to mz`);
  }
});

test('built curved-magazine weapons (RPK, AK-12, MP5A3, M4A1 STANAG & PMAG) contain named non-protruding ribs', () => {
  const weaponChecks = [
    { id: 'rpk', mag: undefined },
    { id: 'ak12', mag: undefined },
    { id: 'hk_mp5a3', mag: undefined },
    { id: 'm4a1', mag: 'mag_std' },
    { id: 'm4a1', mag: 'mag_polymer_window' },
  ];

  for (const check of weaponChecks) {
    const def = getWeaponById(check.id);
    const cfg = createDefaultWeaponConfig(def);
    if (check.mag) cfg.attachments.magazine = check.mag;
    const rig = buildProceduralWeapon(cfg, 'low');

    let magBody: THREE.Mesh | null = null;
    const ribs: THREE.Mesh[] = [];
    rig.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        if (obj.name === 'magazine_body') magBody = obj as THREE.Mesh;
        if (obj.name.startsWith('magazine_rib_')) ribs.push(obj as THREE.Mesh);
      }
    });

    assert.ok(magBody !== null, `${check.id} (${check.mag ?? 'default'}) missing magazine_body mesh`);
    assert.ok(ribs.length >= 2, `${check.id} (${check.mag ?? 'default'}) expected >= 2 named ribs, got ${ribs.length}`);

    rig.root.updateMatrixWorld(true);
    const bodyBox = new THREE.Box3().setFromObject(magBody!);
    for (const rib of ribs) {
      const ribBox = new THREE.Box3().setFromObject(rib);
      // Every rib's Z min/max must stay strictly within the magazine body's Z span
      assert.ok(
        ribBox.min.z >= bodyBox.min.z - 0.001,
        `${check.id} ${rib.name} protrudes past rear of magazine_body (${ribBox.min.z.toFixed(4)} < ${bodyBox.min.z.toFixed(4)})`
      );
      assert.ok(
        ribBox.max.z <= bodyBox.max.z + 0.001,
        `${check.id} ${rib.name} protrudes past front of magazine_body (${ribBox.max.z.toFixed(4)} > ${bodyBox.max.z.toFixed(4)})`
      );
    }

    rig.dispose();
  }
});
