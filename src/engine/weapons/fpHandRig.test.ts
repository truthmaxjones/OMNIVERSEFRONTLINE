import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../../data/weapons';
import { buildWeaponModel } from './weaponBuilder';
import { FpHandRig } from './fpHandRig';
import { resolveReloadStyle } from './weaponActionStateMachine';

test('FpHandRig eliminates detached floating primitives and locks cleanly to every weapon across all 17 models', () => {
  assert.equal(WEAPONS.length, 17);
  const rig = new FpHandRig();
  try {
    for (const def of WEAPONS) {
      const built = buildWeaponModel(
        {
          weaponId: def.id,
          attachments: { ...def.defaultAttachments },
          finish: def.defaultFinish,
          weathering: 0.15,
        },
        'low'
      );
      // Match FrontlineEngine first-person camera space mount
      built.root.rotation.set(0, Math.PI, 0);
      const reloadStyle = resolveReloadStyle(def.id, def.category);

      rig.update({
        weapon: built,
        category: def.category,
        weaponId: def.id,
        reloadStyle,
        reloadProgress01: 0,
        leftHandReloadBlend01: 0,
        boltCycle01: 0,
        isAiming: false,
      });

      const audit = rig.getAuditSnapshot();
      assert.equal(audit.detachedPrimitiveCount, 0, `${def.id}: must have zero detached FP primitives`);

      // Right hand must sit directly at weapon gripAnchor in fpRoot space
      const distR = Math.hypot(
        audit.rightHandPos[0] - audit.rightAnchorPos[0],
        audit.rightHandPos[1] - audit.rightAnchorPos[1],
        audit.rightHandPos[2] - audit.rightAnchorPos[2]
      );
      assert.ok(distR < 0.002, `${def.id}: right hand drifted ${distR.toFixed(4)}m from gripAnchor`);

      // Left hand must sit directly at foregripAnchor (or handgun cup grip) when not reloading
      const distL = Math.hypot(
        audit.leftHandPos[0] - audit.leftAnchorPos[0],
        audit.leftHandPos[1] - audit.leftAnchorPos[1],
        audit.leftHandPos[2] - audit.leftAnchorPos[2]
      );
      assert.ok(distL < 0.002, `${def.id}: left hand drifted ${distL.toFixed(4)}m from foregripAnchor`);

      // Forearms must maintain anatomically plausible continuous lengths (no stretched or collapsed arms)
      assert.ok(audit.rightForearmLengthM >= 0.18 && audit.rightForearmLengthM <= 0.55);
      assert.ok(audit.leftForearmLengthM >= 0.18 && audit.leftForearmLengthM <= 0.55);

      // Step through reload choreography and verify continuity
      for (const p of [0.15, 0.45, 0.78]) {
        rig.update({
          weapon: built,
          category: def.category,
          weaponId: def.id,
          reloadStyle,
          reloadProgress01: p,
          leftHandReloadBlend01: 1.0,
          boltCycle01: 0.5,
          isAiming: false,
        });
        const reloadAudit = rig.getAuditSnapshot();
        assert.equal(reloadAudit.detachedPrimitiveCount, 0);
        assert.ok(reloadAudit.leftForearmLengthM >= 0.18 && reloadAudit.leftForearmLengthM <= 0.55);
      }

      built.dispose();
    }
  } finally {
    rig.dispose();
  }
});
