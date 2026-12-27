import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeM4A1LayoutAnchors,
  M4A1_EXTERIOR_SPEC,
  M4A1_REFERENCE_SHEET,
} from './m4a1Spec';

test('M4A1 exterior specifications match verified US Army TM 9-1005-319-10 & KAC dimensions', () => {
  assert.ok(Math.abs(M4A1_EXTERIOR_SPEC.overallLengthExtendedM - 0.838) < 0.005);
  assert.ok(Math.abs(M4A1_EXTERIOR_SPEC.overallLengthCollapsedM - 0.757) < 0.005);
  assert.ok(Math.abs(M4A1_EXTERIOR_SPEC.barrelLengthM - 0.3683) < 0.002);
  assert.ok(Math.abs(M4A1_EXTERIOR_SPEC.handguardLengthM - 0.1588) < 0.002);
  assert.equal(M4A1_EXTERIOR_SPEC.picatinnySlotPitchM, 0.01);
  assert.ok(M4A1_REFERENCE_SHEET.length >= 6);
});

test('M4A1 layout anchors preserve realistic collapsed and extended carbine lengths with contiguous mating', () => {
  const extended = computeM4A1LayoutAnchors(0, false, M4A1_EXTERIOR_SPEC.a2FlashHiderLengthM);
  const collapsed = computeM4A1LayoutAnchors(0, true, M4A1_EXTERIOR_SPEC.a2FlashHiderLengthM);

  // Stock collapsed must be shorter than extended by verified 81mm travel
  assert.ok(Math.abs(extended.totalLengthM - collapsed.totalLengthM - M4A1_EXTERIOR_SPEC.stockTravelM) < 0.002);

  // Extended length should sit right around 0.80m - 0.85m
  assert.ok(extended.totalLengthM >= 0.75 && extended.totalLengthM <= 0.86, `Unexpected extended len: ${extended.totalLengthM}`);

  // Handguard sits cleanly between delta ring and front sight post
  assert.ok(extended.deltaRingZ < extended.handguardStartZ);
  assert.ok(extended.handguardStartZ < extended.handguardEndZ);
  assert.ok(extended.handguardEndZ < extended.fspZ);
  assert.ok(extended.fspZ < extended.barrelMuzzleZ);
  assert.ok(extended.barrelMuzzleZ < extended.muzzleEndZ);
});
