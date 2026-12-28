import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ATTACHMENTS, WEAPONS, createDefaultWeaponConfig } from '../../data/weapons';
import { buildWeaponModel } from './weaponBuilder';
import {
  buildActiveSightMeta,
  computeAdsFpRootTransform,
  resolveSightOpticKind,
  validateSightAlignment,
} from './sightAlignment';

describe('Mathematical 1P ADS Sight Alignment across all 17 weapons × every compatible optic', () => {
  it('resolves every optic visualStyle to the correct SightOpticKind and valid FOV/eye-relief', () => {
    assert.equal(resolveSightOpticKind(undefined), 'irons');
    assert.equal(resolveSightOpticKind('irons'), 'irons');
    assert.equal(resolveSightOpticKind('micro_red_dot'), 'micro_red_dot');
    assert.equal(resolveSightOpticKind('micro_dot'), 'micro_red_dot');
    assert.equal(resolveSightOpticKind('tube_red_dot'), 'tube_red_dot');
    assert.equal(resolveSightOpticKind('holo'), 'holo');
    assert.equal(resolveSightOpticKind('prism_4x'), 'prism_4x');
    assert.equal(resolveSightOpticKind('lpvo'), 'lpvo');
    assert.equal(resolveSightOpticKind('sniper_scope'), 'sniper_scope');

    const sniperMeta = buildActiveSightMeta(
      'optic_sniper_12x',
      ATTACHMENTS.optic_sniper_12x.visualStyle,
      'precision'
    );
    assert.equal(sniperMeta.magnification, 12);
    assert.ok(sniperMeta.adsFov <= 24 && sniperMeta.adsFov >= 10);
    assert.ok(sniperMeta.eyeReliefM >= 0.14 && sniperMeta.eyeReliefM <= 0.35);
  });

  it('aligns sightAnchor strictly onto the camera optical axis with zero near-plane clipping for all 17 weapons and all compatible optics', () => {
    assert.equal(WEAPONS.length, 17, 'Expected 17 weapons in catalog');

    let combinationsChecked = 0;

    for (const def of WEAPONS) {
      const compatibleOptics = def.compatibleAttachments.optic ?? ['optic_irons'];
      for (const opticId of compatibleOptics) {
        const base = createDefaultWeaponConfig(def);
        const cfg = {
          ...base,
          attachments: { ...base.attachments, optic: opticId },
        };
        const rig = buildWeaponModel(cfg, 'low');

        assert.ok(rig.sightAnchor, `${def.id} (${opticId}): missing sightAnchor`);
        assert.ok(rig.sightMeta, `${def.id} (${opticId}): missing sightMeta`);
        assert.ok(rig.magAnchor, `${def.id} (${opticId}): missing magAnchor`);

        const res = computeAdsFpRootTransform(
          rig.sightAnchor.position,
          rig.sightMeta.eyeReliefM
        );
        const check = validateSightAlignment(rig.sightAnchor.position, rig.sightMeta, 0.035);

        assert.equal(
          check.valid,
          true,
          `${def.id} (${opticId}) failed sight alignment: ${check.issues.join('; ')}`
        );
        assert.ok(
          res.opticalAxisErrorM < 0.0005,
          `${def.id} (${opticId}): optical axis error ${res.opticalAxisErrorM}m exceeds 0.5mm tolerance`
        );
        assert.ok(
          res.sightCameraPos[2] < -0.05,
          `${def.id} (${opticId}): sightAnchor clips camera near plane at z=${res.sightCameraPos[2]}`
        );
        assert.ok(
          res.fpRootPosition.every((v) => Number.isFinite(v)),
          `${def.id} (${opticId}): non-finite ADS transform`
        );

        rig.dispose();
        combinationsChecked++;
      }
    }

    assert.ok(
      combinationsChecked >= 55,
      `Expected >=55 weapon×optic combinations verified, got ${combinationsChecked}`
    );
  });
});
