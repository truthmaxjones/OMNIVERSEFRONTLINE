import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GameEventBus, ReloadCueType } from '../events/gameEvents.ts';
import { WeaponActionStateMachine } from './weaponActionStateMachine.ts';

describe('WeaponActionStateMachine', () => {
  it('emits non-instructional reload cues strictly once in order and refills ammo only on completion', () => {
    const bus = new GameEventBus();
    const sm = new WeaponActionStateMachine(bus);
    sm.equipWeapon('m4a1', 'rifle', true);

    const cues: ReloadCueType[] = [];
    let completedCount = 0;
    let ammo = 12;
    let reserve = 90;

    bus.on('reload_cue', (e) => cues.push(e.cue));
    bus.on('reload_completed', (e) => {
      completedCount++;
      assert.equal(e.ammoAfter, 30);
      assert.equal(e.reserveAfter, 72);
    });

    const started = sm.startReload(false, () => {
      const needed = 30 - ammo;
      ammo += needed;
      reserve -= needed;
      return { ammoAfter: ammo, reserveAfter: reserve };
    });
    assert.equal(started, true);
    assert.equal(sm.canFire(), false);

    // Advance halfway — ammo must NOT have refilled yet, magazine should be dropped
    let maxMagDrop = 0;
    let maxBoltCycle = 0;
    for (let i = 0; i < 20; i++) {
      const pose = sm.update(0.05);
      maxMagDrop = Math.max(maxMagDrop, pose.magDrop01);
      maxBoltCycle = Math.max(maxBoltCycle, pose.boltCycle01);
    }
    assert.equal(ammo, 12, 'Ammo must not refill before reload finishes');
    assert.ok(maxMagDrop > 0.9, `Expected magDrop01 > 0.9 mid-reload, got ${maxMagDrop}`);

    // Finish the remaining duration
    for (let i = 0; i < 25; i++) {
      const pose = sm.update(0.05);
      maxBoltCycle = Math.max(maxBoltCycle, pose.boltCycle01);
    }

    assert.equal(completedCount, 1);
    assert.equal(ammo, 30);
    assert.equal(sm.getState(), 'ready');
    assert.equal(sm.canFire(), true);
    assert.ok(maxBoltCycle > 0.5, `Expected boltCycle01 > 0.5 during action_confirm, got ${maxBoltCycle}`);
    assert.deepEqual(cues, ['handling_start', 'mag_detach', 'mag_insert', 'action_confirm']);
  });

  it('cancels reload cleanly on weapon switch without refilling ammo or firing stale cues', () => {
    const bus = new GameEventBus();
    const sm = new WeaponActionStateMachine(bus);
    sm.equipWeapon('m4a1', 'rifle', true);

    const cues: ReloadCueType[] = [];
    let cancelled = 0;
    let refilled = false;

    bus.on('reload_cue', (e) => cues.push(e.cue));
    bus.on('reload_cancelled', () => cancelled++);

    sm.startReload(false, () => {
      refilled = true;
      return { ammoAfter: 30, reserveAfter: 60 };
    });

    sm.update(0.35);
    assert.ok(cues.includes('handling_start'));

    // Switching weapon cancels reload cleanly
    sm.equipWeapon('sig_m17', 'handgun', false);
    assert.equal(cancelled, 1);
    assert.equal(sm.getState(), 'equip');

    // Step forward well past original reload duration
    for (let i = 0; i < 40; i++) {
      sm.update(0.1);
    }
    assert.equal(refilled, false, 'Cancelled reload must never refill ammo');
    assert.equal(cues.includes('action_confirm'), false, 'Cancelled reload must never fire late cues');
    assert.equal(sm.getState(), 'ready');
  });

  it('cycles bolt and recoil impulse during firing and returns smoothly to ready/aim', () => {
    const sm = new WeaponActionStateMachine();
    sm.equipWeapon('m4a1', 'rifle', true);
    sm.setAiming(true);
    assert.equal(sm.getState(), 'aim');

    assert.equal(sm.triggerFire(0.08), true);
    assert.equal(sm.getState(), 'fire');
    const mid = sm.update(0.04);
    assert.ok(mid.boltCycle01 > 0.8);
    assert.ok(mid.recoilImpulse01 > 0.5);

    sm.update(0.12);
    assert.equal(sm.getState(), 'aim');
    assert.equal(sm.getVisualPose().boltCycle01, 0);
  });

  it('produces distinct reload styles per weapon family and keeps tubular shotgun magDrop01 at 0', () => {
    const sm = new WeaponActionStateMachine();

    // Mossberg 500 pump shotgun: tubular under-receiver shell cadence, never detaches box mag
    sm.equipWeapon('mossberg_500', 'shotgun', true);
    sm.startReload(false, () => ({ ammoAfter: 8, reserveAfter: 24 }));
    let maxShotgunMagDrop = 0;
    let maxShotgunPumpCycle = 0;
    let styleSeen = '';
    for (let i = 0; i < 50; i++) {
      const pose = sm.update(0.05);
      styleSeen = pose.reloadStyle;
      maxShotgunMagDrop = Math.max(maxShotgunMagDrop, pose.magDrop01);
      maxShotgunPumpCycle = Math.max(maxShotgunPumpCycle, pose.boltCycle01);
    }
    assert.equal(styleSeen, 'shotgun_pump');
    assert.equal(maxShotgunMagDrop, 0, 'Tubular pump shotgun must never detach a box magazine');
    assert.ok(maxShotgunPumpCycle > 0.5, 'Pump shotgun reload should conclude with a pump cycle');

    // M40A5 precision bolt rifle: distinct precision_bolt style with detachable AICS box mag & bolt confirm
    sm.equipWeapon('m40a5', 'precision', true);
    sm.startReload(false, () => ({ ammoAfter: 5, reserveAfter: 25 }));
    let boltStyleSeen = '';
    let maxBoltMagDrop = 0;
    for (let i = 0; i < 55; i++) {
      const pose = sm.update(0.05);
      boltStyleSeen = pose.reloadStyle;
      maxBoltMagDrop = Math.max(maxBoltMagDrop, pose.magDrop01);
    }
    assert.equal(boltStyleSeen, 'precision_bolt');
    assert.ok(maxBoltMagDrop > 0.9, 'M40A5 detachable box magazine should drop during mag_detach');

    // RPK light machine gun: lmg_mag heavy curved/drum reload (feedCoverOpen01 remains 0)
    sm.equipWeapon('rpk', 'lmg', true);
    sm.startReload(false, () => ({ ammoAfter: 45, reserveAfter: 135 }));
    let rpkStyleSeen = '';
    let rpkMaxCover = 0;
    let rpkMaxMagDrop = 0;
    for (let i = 0; i < 60; i++) {
      const pose = sm.update(0.05);
      rpkStyleSeen = pose.reloadStyle;
      rpkMaxCover = Math.max(rpkMaxCover, pose.feedCoverOpen01);
      rpkMaxMagDrop = Math.max(rpkMaxMagDrop, pose.magDrop01);
    }
    assert.equal(rpkStyleSeen, 'lmg_mag');
    assert.equal(rpkMaxCover, 0);
    assert.ok(rpkMaxMagDrop > 0.9);

    // M240B belt-fed GPMG: lmg_belt lifts hinged top feed cover, swaps ammo box, and closes cover before finish
    sm.equipWeapon('m240b', 'lmg', true);
    sm.startReload(false, () => ({ ammoAfter: 100, reserveAfter: 200 }));
    let m240StyleSeen = '';
    let m240MaxCover = 0;
    let m240MaxMagDrop = 0;
    for (let i = 0; i < 75; i++) {
      const pose = sm.update(0.05);
      m240StyleSeen = pose.reloadStyle;
      m240MaxCover = Math.max(m240MaxCover, pose.feedCoverOpen01);
      m240MaxMagDrop = Math.max(m240MaxMagDrop, pose.magDrop01);
    }
    assert.equal(m240StyleSeen, 'lmg_belt');
    assert.ok(m240MaxCover > 0.95, 'M240B belt reload must open hinged top feed cover');
    assert.ok(m240MaxMagDrop > 0.9, 'M240B belt reload must swap under-receiver belt box');
    assert.equal(sm.getVisualPose().feedCoverOpen01, 0, 'M240B feed cover must close after reload completes');
  });
});
