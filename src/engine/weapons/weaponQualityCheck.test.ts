import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WEAPONS, createDefaultWeaponConfig } from '../../data/weapons';
import { WEAPON_EXTERIOR_SPECS } from './weaponSpecs';
import { buildWeaponModel } from './weaponBuilder';

describe('All 17 Weapons — Asset Integrity & Visual Presentation Quality Gate', () => {
  it('builds all 17 catalog weapons with valid geometry, consistent +Z forward orientation, hand/sight/mag anchors, and safe animation hooks', () => {
    assert.equal(WEAPONS.length, 17, 'Expected exactly 17 weapons in catalog');

    for (const def of WEAPONS) {
      const spec = WEAPON_EXTERIOR_SPECS[def.id];
      assert.ok(spec, `Missing WEAPON_EXTERIOR_SPECS entry for ${def.id}`);

      const cfg = createDefaultWeaponConfig(def);
      const rig = buildWeaponModel(cfg, 'low');
      rig.root.updateMatrixWorld(true);

      let meshCount = 0;
      let totalVerts = 0;
      let nanVertexCount = 0;
      const bbox = new THREE.Box3();

      rig.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          meshCount++;
          const pos = obj.geometry.getAttribute('position');
          if (pos) {
            totalVerts += pos.count;
            for (let i = 0; i < pos.count; i++) {
              const x = pos.getX(i);
              const y = pos.getY(i);
              const z = pos.getZ(i);
              if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
                nanVertexCount++;
              }
            }
          }
          bbox.expandByObject(obj);
        }
      });

      assert.equal(nanVertexCount, 0, `${def.id}: found ${nanVertexCount} NaN/Infinite vertices`);
      assert.ok(meshCount >= 12, `${def.id}: expected detailed multi-part assembly (>=12 meshes), got ${meshCount}`);
      assert.ok(totalVerts >= 500, `${def.id}: expected non-primitive vertex detail (>=500 verts), got ${totalVerts}`);

      const size = new THREE.Vector3();
      bbox.getSize(size);
      assert.ok(size.z > 0.14 && size.z < 1.55, `${def.id}: unexpected length ${size.z.toFixed(3)}m`);
      assert.ok(size.x > 0.02 && size.x < 0.30, `${def.id}: unexpected width ${size.x.toFixed(3)}m`);
      assert.ok(size.y > 0.09 && size.y < 0.50, `${def.id}: unexpected height ${size.y.toFixed(3)}m`);

      // Forward +Z muzzle must lie well ahead of the grip anchor
      assert.ok(
        rig.muzzleTip.position.z > rig.gripAnchor.position.z + 0.12,
        `${def.id}: muzzleTip.z (${rig.muzzleTip.position.z}) must be forward of gripAnchor.z (${rig.gripAnchor.position.z})`
      );

      // Sight anchor & mag anchor must exist
      assert.ok(rig.sightAnchor, `${def.id}: missing sightAnchor`);
      assert.ok(rig.magAnchor, `${def.id}: missing magAnchor`);

      // Long arms must have distinct separated foregrip anchor ahead of grip anchor
      if (def.category !== 'handgun') {
        const handSep = rig.foregripAnchor.position.z - rig.gripAnchor.position.z;
        assert.ok(
          handSep > 0.12,
          `${def.id}: long arm foregripAnchor must be >12cm ahead of gripAnchor (got ${handSep.toFixed(3)}m)`
        );
      }

      // M240B must expose hinged top feed-cover animation hook
      if (def.id === 'm240b') {
        assert.equal(typeof rig.setFeedCoverOpen, 'function', 'M240B must expose setFeedCoverOpen hook');
        rig.setFeedCoverOpen?.(1.0);
        rig.setFeedCoverOpen?.(0);
      }

      // Exercise bolt cycle, magazine drop, and gunsmith explode transforms without throwing or NaNs
      rig.setBoltCycle(0.85);
      rig.setMagDrop(0.75);
      rig.setExplode(0.5);
      rig.setBoltCycle(0);
      rig.setMagDrop(0);
      rig.setExplode(0);

      rig.dispose();
    }
  });
});
