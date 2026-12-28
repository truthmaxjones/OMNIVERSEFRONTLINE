import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../../data/weapons.ts';
import { WEAPON_EXTERIOR_SPECS } from './weaponSpecs.ts';

describe('All 17 Weapon Exterior Specifications', () => {
  it('provides a complete exterior specification record for every weapon in the catalog', () => {
    assert.equal(WEAPONS.length, 17);
    for (const w of WEAPONS) {
      const spec = WEAPON_EXTERIOR_SPECS[w.id];
      assert.ok(spec, `Missing exterior spec for ${w.id}`);
      assert.equal(spec.category, w.category);
      assert.ok(spec.overallLengthM > 0.15 && spec.overallLengthM < 1.35, `OAL out of range for ${w.id}`);
      assert.ok(spec.barrelLengthM > 0.08 && spec.barrelLengthM < spec.overallLengthM, `Barrel length invalid for ${w.id}`);
      assert.ok(spec.receiverWidthM >= 0.028 && spec.receiverWidthM <= 0.085, `receiverWidthM out of range for ${w.id}`);
      assert.ok(Array.isArray(spec.magAnchor) && spec.magAnchor.length === 3, `Missing magAnchor for ${w.id}`);
      // Foregrip anchor must sit forward of right-hand grip anchor (+Z)
      assert.ok(
        spec.foregripAnchor[2] > spec.gripAnchor[2],
        `foregripAnchor.z must be forward of gripAnchor.z for ${w.id}`
      );
    }
  });
});
