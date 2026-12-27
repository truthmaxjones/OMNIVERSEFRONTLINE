import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyArmTwoBoneIK,
  createHumanoidSkeletonRig,
  createSkinnedAnatomicalLoft,
  HUMANOID_BONE_NAMES,
  solveTwoBoneIK,
} from './humanoidRig.ts';

describe('HumanoidSkeletonRig & 2-Bone IK', () => {
  it('constructs a connected 19-bone THREE.Skeleton hierarchy', () => {
    const rig = createHumanoidSkeletonRig();
    assert.equal(rig.skeleton.bones.length, HUMANOID_BONE_NAMES.length);
    assert.equal(rig.skeleton.bones.length, 19);
    assert.equal(rig.bones.Spine.parent, rig.bones.Pelvis);
    assert.equal(rig.bones.Chest.parent, rig.bones.Spine);
    assert.equal(rig.bones.Head.parent, rig.bones.Neck);
    assert.equal(rig.bones.HandL.parent, rig.bones.WristL);
    assert.equal(rig.bones.WristL.parent, rig.bones.ElbowL);
    assert.equal(rig.bones.AnkleR.parent, rig.bones.KneeR);
  });

  it('normalizes skinWeight vertex attributes to sum strictly to 1.0', () => {
    const rig = createHumanoidSkeletonRig();
    const mat = new THREE.MeshStandardMaterial();
    const mesh = createSkinnedAnatomicalLoft(
      [
        { y: 0.96, rx: 0.15, rz: 0.11, weights: [{ bone: 'Pelvis', weight: 0.8 }, { bone: 'Spine', weight: 0.2 }] },
        { y: 1.12, rx: 0.16, rz: 0.12, weights: [{ bone: 'Spine', weight: 0.5 }, { bone: 'Chest', weight: 0.5 }] },
        { y: 1.35, rx: 0.20, rz: 0.13, weights: [{ bone: 'Chest', weight: 1.0 }] },
      ],
      10,
      rig,
      mat
    );

    assert.equal(mesh.isSkinnedMesh, true);
    const weights = mesh.geometry.getAttribute('skinWeight');
    assert.ok(weights.count > 0);
    for (let i = 0; i < weights.count; i++) {
      const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i);
      assert.ok(Math.abs(sum - 1.0) < 1e-4, `Vertex ${i} skinWeight sum ${sum} !== 1.0`);
    }
    mesh.geometry.dispose();
    mat.dispose();
  });

  it('solves 2-bone arm IK accurately within reach and clamps over-extension', () => {
    const shoulder = new THREE.Vector3(0.215, 1.435, 0);
    const target = new THREE.Vector3(0.08, 1.24, 0.34);
    const pole = new THREE.Vector3(0.36, 1.15, -0.05);
    const L1 = 0.30;
    const L2 = 0.255;

    const res = solveTwoBoneIK(shoulder, target, pole, L1, L2);
    const d1 = res.elbowPos.distanceTo(shoulder);
    const d2 = res.handPos.distanceTo(res.elbowPos);
    assert.ok(Math.abs(d1 - L1) < 1e-4, `Upper arm length drift: ${d1}`);
    assert.ok(Math.abs(d2 - L2) < 1e-4, `Lower arm length drift: ${d2}`);
    assert.ok(res.handPos.distanceTo(target) < 1e-4, 'Reachable target must be reached accurately');
    assert.ok(res.elbowFlexRad > 0.1 && res.elbowFlexRad < Math.PI);

    // Over-extended target should clamp cleanly without NaN
    const farTarget = new THREE.Vector3(0, 1.2, 2.5);
    const clamped = solveTwoBoneIK(shoulder, farTarget, pole, L1, L2);
    assert.ok(Number.isFinite(clamped.elbowPos.x));
    assert.ok(clamped.clampedDistance <= L1 + L2);
  });

  it('applies 2-bone IK onto live Three.js Bone chain so WristL hits target world position', () => {
    const rig = createHumanoidSkeletonRig();
    const container = new THREE.Group();
    container.add(rig.rootBone);
    container.updateMatrixWorld(true);

    const target = new THREE.Vector3(0.05, 1.26, 0.36);
    const pole = new THREE.Vector3(0.42, 1.14, 0.05);
    applyArmTwoBoneIK(
      rig.bones.ShoulderL,
      rig.bones.ElbowL,
      target,
      pole,
      rig.upperArmLength,
      rig.lowerArmLength,
      1.0
    );

    const actualWrist = new THREE.Vector3();
    rig.bones.WristL.getWorldPosition(actualWrist);
    assert.ok(
      actualWrist.distanceTo(target) < 0.008,
      `Expected WristL near target, error=${actualWrist.distanceTo(target).toFixed(4)}m`
    );
  });
});
