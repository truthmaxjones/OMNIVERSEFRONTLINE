import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareWeaponConfigs,
  computeWeaponMetrics,
  createDefaultWeaponConfig,
  getWeaponById,
  isAttachmentCompatible,
  validateWeaponConfiguration,
  WEAPONS,
} from './weapons';

test('weapon catalog contains all 17 required models including RPK and M240B LMGs', () => {
  assert.equal(WEAPONS.length, 17);
  const expectedNames = [
    'SIG M17',
    'Glock 19',
    'Beretta M9',
    'HK MP5A3',
    'HK MP7A2',
    'UMP45',
    'M4A1',
    'HK416A5',
    'AK-12',
    'FN SCAR-H',
    'M27 IAR',
    'Mossberg 500',
    'Benelli M4',
    'M110',
    'M40A5',
    'RPK',
    'M240B',
  ];
  for (const name of expectedNames) {
    assert.ok(
      WEAPONS.some((w) => w.name === name),
      `Missing required weapon model: ${name}`
    );
  }
  const rpk = getWeaponById('rpk');
  const m240b = getWeaponById('m240b');
  assert.equal(rpk.category, 'lmg');
  assert.equal(m240b.category, 'lmg');
  assert.equal(isAttachmentCompatible(rpk, 'magazine', 'mag_rpk_drum'), true);
  assert.equal(isAttachmentCompatible(m240b, 'magazine', 'mag_m240_belt_200'), true);
});

test('weapon-specific attachment compatibility rejects invalid cross-class parts', () => {
  const sig = getWeaponById('sig_m17');
  const m40 = getWeaponById('m40a5');
  const mossberg = getWeaponById('mossberg_500');

  assert.equal(isAttachmentCompatible(sig, 'optic', 'optic_sniper_12x'), false);
  assert.equal(isAttachmentCompatible(sig, 'optic', 'optic_mini_reflex'), true);
  assert.equal(isAttachmentCompatible(sig, 'stock', 'stock_crane'), false);
  assert.equal(isAttachmentCompatible(m40, 'optic', 'optic_sniper_12x'), true);
  assert.equal(isAttachmentCompatible(mossberg, 'muzzle', 'muzzle_shotgun_choke'), true);
  assert.equal(isAttachmentCompatible(m40, 'muzzle', 'muzzle_shotgun_choke'), false);
});

test('pistol suppressor validation auto-selects threaded barrel', () => {
  const sig = getWeaponById('sig_m17');
  const base = createDefaultWeaponConfig(sig);
  const res = validateWeaponConfiguration({
    ...base,
    attachments: {
      ...base.attachments,
      barrel: 'barrel_pistol_std',
      muzzle: 'muzzle_suppressor_pistol',
    },
  });
  assert.equal(res.sanitized.attachments.barrel, 'barrel_pistol_threaded');
  assert.ok(res.issues.length > 0);
});

test('weapon metrics and configuration comparison compute accurate deltas', () => {
  const m4 = getWeaponById('m4a1');
  const factory = createDefaultWeaponConfig(m4);
  const modified = {
    ...factory,
    attachments: {
      ...factory.attachments,
      barrel: 'barrel_rifle_165',
      optic: 'optic_lpvo_6x',
      magazine: 'mag_extended',
    },
  };
  const mFactory = computeWeaponMetrics(factory);
  const mMod = computeWeaponMetrics(modified);
  assert.ok(mMod.range > mFactory.range);
  assert.ok(mMod.weightKg > mFactory.weightKg);
  assert.ok(mMod.effectiveMagCapacity > mFactory.effectiveMagCapacity);

  const cmp = compareWeaponConfigs(factory, modified);
  assert.equal(cmp.delta.range, mMod.range - mFactory.range);
});
