import test from 'node:test';
import assert from 'node:assert/strict';
import { CAM_ANATOMY, computeStandingSoleBottomY, sculptCamHeadPoint } from './camAnatomy';

test('Cam Jones standing anatomy grounds boot soles precisely at y = 0.00m', () => {
  const soleY = computeStandingSoleBottomY();
  assert.ok(Math.abs(soleY) < 1e-6, `Expected sole bottom at 0.00m, got ${soleY}`);
});

test('Sculpted Cam head projects brow & nose forward and recesses eye sockets', () => {
  const forehead = sculptCamHeadPoint(0, 0.45, 0.89);
  const noseTip = sculptCamHeadPoint(0, -0.24, 0.97);
  const leftEyeSocket = sculptCamHeadPoint(0.32, 0.04, 0.946);
  const leftCheek = sculptCamHeadPoint(0.5, -0.14, 0.854);

  // Nose tip protrudes further forward than forehead and recessed eye sockets
  assert.ok(noseTip.z > forehead.z + 0.015, 'Nose tip should project cleanly past forehead');
  assert.ok(noseTip.z > leftEyeSocket.z + 0.025, 'Nose tip should project well past eye sockets');
  // Eye socket is recessed relative to brow ridge above it
  const brow = sculptCamHeadPoint(0.28, 0.19, 0.94);
  assert.ok(brow.z > leftEyeSocket.z + 0.008, 'Supraorbital brow should overhang eye socket');
  // Symmetry check
  const rightEyeSocket = sculptCamHeadPoint(-0.32, 0.04, 0.946);
  assert.ok(Math.abs(leftEyeSocket.z - rightEyeSocket.z) < 1e-6);
  assert.ok(Math.abs(leftEyeSocket.x + rightEyeSocket.x) < 1e-6);
  assert.ok(leftCheek.x > 0.04);
  assert.equal(CAM_ANATOMY.totalHeightM, 1.82);
});
