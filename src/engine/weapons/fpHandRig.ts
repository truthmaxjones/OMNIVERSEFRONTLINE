import * as THREE from 'three';
import { WeaponCategory } from '../../types/game';
import { BuiltWeaponRig } from './weaponBuilder';
import { createTacticalFabricBundle } from '../materials/heroTextures';

export type WeaponReloadStyle =
  | 'handgun'
  | 'smg'
  | 'rifle'
  | 'shotgun_pump'
  | 'shotgun_auto'
  | 'precision_bolt'
  | 'precision_dmr'
  | 'lmg_mag'
  | 'lmg_belt';

export interface FpHandUpdateInput {
  weapon: BuiltWeaponRig | null;
  category: WeaponCategory;
  weaponId: string;
  reloadStyle: WeaponReloadStyle;
  reloadProgress01: number;
  leftHandReloadBlend01: number;
  boltCycle01: number;
  isAiming: boolean;
}

export interface FpHandAuditSnapshot {
  rightHandPos: [number, number, number];
  leftHandPos: [number, number, number];
  rightAnchorPos: [number, number, number];
  leftAnchorPos: [number, number, number];
  rightForearmLengthM: number;
  leftForearmLengthM: number;
  detachedPrimitiveCount: number;
}

const _vGrip = new THREE.Vector3();
const _vFore = new THREE.Vector3();
const _vShoulderR = new THREE.Vector3();
const _vShoulderL = new THREE.Vector3();
const _vTargetL = new THREE.Vector3();
const _vDelta = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _qAlign = new THREE.Quaternion();

function buildTacticalGlovedHand(
  side: 1 | -1,
  gloveMat: THREE.Material,
  knuckleMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const hand = new THREE.Group();
  hand.name = side === 1 ? 'FpHandL' : 'FpHandR';

  // Sculpted rounded palm + metacarpal pad (capsule/beveled form, zero sharp box corners!)
  const palm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.025, 0.044, 6, 12)), gloveMat);
  palm.scale.set(0.76, 1.0, 1.15);
  palm.rotation.x = Math.PI * 0.42;
  hand.add(palm);

  // Protective carbon knuckle bar along dorsum
  const knuckle = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.0085, 0.044, 4, 8)), knuckleMat);
  knuckle.rotation.x = Math.PI * 0.5;
  knuckle.position.set(side * -0.017, 0.012, -0.016);
  hand.add(knuckle);

  // 4 curled articulated gloved fingers wrapping grip/forend
  const fingerOffsets = [
    { y: 0.018, z: -0.026, len: 0.032, r: 0.0068 },
    { y: 0.004, z: -0.028, len: 0.035, r: 0.007 },
    { y: -0.010, z: -0.026, len: 0.032, r: 0.0066 },
    { y: -0.023, z: -0.022, len: 0.025, r: 0.0058 },
  ];
  for (const f of fingerOffsets) {
    const seg1 = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(f.r, f.len * 0.55, 4, 8)), gloveMat);
    seg1.rotation.z = side * 0.95;
    seg1.position.set(side * 0.012, f.y, f.z);
    const seg2 = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(f.r * 0.88, f.len * 0.48, 4, 8)), gloveMat);
    seg2.rotation.z = side * 1.48;
    seg2.position.set(side * 0.024, f.y - 0.004, f.z + 0.008);
    hand.add(seg1, seg2);
  }

  // Opposable thumb wrapping upper grip/handguard
  const thumb = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.0082, 0.034, 4, 8)), gloveMat);
  thumb.position.set(side * 0.014, 0.026, -0.006);
  thumb.rotation.set(-0.65, 0, side * 0.55);
  hand.add(thumb);

  // Wrist gauntlet cuff sealing cleanly into forearm sleeve
  const cuff = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.029, 0.033, 0.044, 12)).rotateX(Math.PI / 2),
    knuckleMat
  );
  cuff.position.set(0, -0.004, 0.036);
  hand.add(cuff);

  return hand;
}

/**
 * Articulated First-Person Tactical Arm & Gloved Hand Rig.
 * Replaces legacy detached floating BoxGeometry primitives by dynamically anchoring
 * both sculpted gloved hands and continuous tapered forearms to the active weapon's
 * gripAnchor and foregripAnchor in fpRoot space.
 */
export class FpHandRig {
  public readonly root = new THREE.Group();
  private readonly handR: THREE.Group;
  private readonly handL: THREE.Group;
  private readonly forearmR: THREE.Mesh;
  private readonly forearmL: THREE.Mesh;
  private readonly watchGroup: THREE.Group;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  private lastRightAnchor: [number, number, number] = [0, 0, 0];
  private lastLeftAnchor: [number, number, number] = [0, 0, 0];
  private lastForearmLenR = 0.32;
  private lastForearmLenL = 0.34;

  constructor() {
    this.root.name = 'FpArticulatedHandRig';

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    const sleeveMatOpts: THREE.MeshStandardMaterialParameters = {
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
    };
    if (typeof document !== 'undefined') {
      const sleeveBundle = createTacticalFabricBundle('#4c5440', 'multicam', 'low', 4);
      sleeveBundle.albedoMap.repeat.set(2, 2);
      sleeveBundle.normalMap.repeat.set(2, 2);
      sleeveBundle.roughnessMap.repeat.set(2, 2);
      sleeveMatOpts.map = sleeveBundle.albedoMap;
      sleeveMatOpts.normalMap = sleeveBundle.normalMap;
      sleeveMatOpts.normalScale = new THREE.Vector2(0.8, 0.8);
      sleeveMatOpts.roughnessMap = sleeveBundle.roughnessMap;
      this.textures.push(sleeveBundle.albedoMap, sleeveBundle.normalMap, sleeveBundle.roughnessMap);
    } else {
      sleeveMatOpts.color = 0x4c5440;
    }

    const sleeveMat = trackMat(new THREE.MeshStandardMaterial(sleeveMatOpts));
    const gloveMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x202326,
        roughness: 0.72,
        metalness: 0.06,
      })
    );
    const knuckleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x16181a,
        roughness: 0.56,
        metalness: 0.22,
      })
    );
    const watchFaceMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1c252b,
        roughness: 0.24,
        metalness: 0.45,
      })
    );

    this.handR = buildTacticalGlovedHand(-1, gloveMat, knuckleMat, trackGeo);
    this.handL = buildTacticalGlovedHand(1, gloveMat, knuckleMat, trackGeo);

    // Tapered unit-length forearms (scaled cleanly along local Y between wrist & shoulder anchor)
    const armGeo = trackGeo(new THREE.CylinderGeometry(0.031, 0.044, 1.0, 12));
    this.forearmR = new THREE.Mesh(armGeo, sleeveMat);
    this.forearmR.name = 'FpForearmR';
    this.forearmL = new THREE.Mesh(armGeo, sleeveMat);
    this.forearmL.name = 'FpForearmL';

    // Cam's left-wrist tactical field watch mounted directly on handL cuff
    this.watchGroup = new THREE.Group();
    const strap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.018, 12)).rotateX(Math.PI / 2),
      knuckleMat
    );
    const bezel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.017, 0.01, 12)), watchFaceMat);
    bezel.position.set(0, 0.032, 0);
    this.watchGroup.add(strap, bezel);
    this.watchGroup.position.set(0, -0.002, 0.056);
    this.handL.add(this.watchGroup);

    this.root.add(this.handR, this.handL, this.forearmR, this.forearmL);
  }

  /**
   * Computes weapon-local anchor position in fpRoot space (accounting for fpWeapon.root rotation.y = PI).
   */
  private resolveAnchorInFpSpace(anchor: THREE.Object3D, weaponRoot: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
    // weaponRoot is mounted directly under fpRoot with rotation.y = Math.PI, position (0,0,0), scale 1
    out.copy(anchor.position);
    out.applyQuaternion(weaponRoot.quaternion);
    out.multiply(weaponRoot.scale);
    out.add(weaponRoot.position);
    return out;
  }

  private positionForearmBetween(mesh: THREE.Mesh, wristPos: THREE.Vector3, shoulderPos: THREE.Vector3): number {
    _vDelta.subVectors(shoulderPos, wristPos);
    const len = Math.max(0.18, Math.min(0.55, _vDelta.length()));
    _vMid.addVectors(wristPos, shoulderPos).multiplyScalar(0.5);
    mesh.position.copy(_vMid);
    _vDelta.normalize();
    _qAlign.setFromUnitVectors(_vUp, _vDelta);
    mesh.quaternion.copy(_qAlign);
    mesh.scale.set(1, len, 1);
    return len;
  }

  public update(input: FpHandUpdateInput): void {
    if (!input.weapon) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    this.resolveAnchorInFpSpace(input.weapon.gripAnchor, input.weapon.root, _vGrip);
    this.resolveAnchorInFpSpace(input.weapon.foregripAnchor, input.weapon.root, _vFore);

    // Slight pistol cup-hand ergonomics so left hand cleanly supports handgun grip without clipping forward
    const isHandgun = input.category === 'handgun';
    if (isHandgun) {
      _vFore.set(_vGrip.x - 0.022, _vGrip.y - 0.006, _vGrip.z - 0.012);
    }

    // Pump shotgun forend slides rearward with action cycling
    if (input.weaponId === 'mossberg_500' && input.boltCycle01 > 0.001) {
      _vFore.z += input.boltCycle01 * 0.078;
    }

    this.lastRightAnchor = [_vGrip.x, _vGrip.y, _vGrip.z];
    this.lastLeftAnchor = [_vFore.x, _vFore.y, _vFore.z];

    // Right hand stays anchored cleanly to pistol grip (slight tactical bolt reach on M40A5 bolt cycling)
    this.handR.position.copy(_vGrip);
    if (input.weaponId === 'm40a5' && input.boltCycle01 > 0.02 && input.leftHandReloadBlend01 < 0.1) {
      this.handR.position.y += input.boltCycle01 * 0.072;
      this.handR.position.x += input.boltCycle01 * 0.042;
      this.handR.position.z += input.boltCycle01 * 0.065;
    }
    this.handR.rotation.set(isHandgun ? 0.16 : 0.24, 0, -0.08);

    // Left hand choreography: locked to foregripAnchor normally, smoothly choreographed during reload
    _vTargetL.copy(_vFore);
    if (input.leftHandReloadBlend01 > 0.01) {
      const p = THREE.MathUtils.clamp(input.reloadProgress01, 0, 1);
      const b = THREE.MathUtils.clamp(input.leftHandReloadBlend01, 0, 1);
      const magZ = isHandgun ? _vGrip.z : -0.065;
      const magY = isHandgun ? _vGrip.y - 0.06 : -0.095;

      let ox = 0;
      let oy = 0;
      let oz = 0;
      if (input.reloadStyle === 'shotgun_pump' || input.reloadStyle === 'shotgun_auto') {
        // Multi-shell under-receiver loading oscillation -> final rack
        const shellWave = Math.sin(p * Math.PI * 5.0);
        ox = -0.02;
        oy = -0.055 + Math.abs(shellWave) * 0.035;
        oz = (magZ - _vFore.z) * (p < 0.8 ? 0.85 : (1 - p) * 4.0);
      } else if (input.reloadStyle === 'lmg_belt') {
        // Belt-fed GPMG (M240B): lift hinged top feed cover -> detach spent box -> seat fresh belt pouch & drape linked brass -> slam cover shut -> return to handguard
        if (p < 0.22) {
          // Reach up over receiver top to lift hinged feed cover
          const u = p / 0.22;
          ox = -0.01 * u;
          oy = (0.095 - _vFore.y) * u;
          oz = (-0.06 - _vFore.z) * u;
        } else if (p < 0.40) {
          // Drop down to under-receiver ammo box & detach
          const u = (p - 0.22) / 0.18;
          ox = -0.035 * u;
          oy = (0.095 - _vFore.y) * (1 - u) + (magY - 0.04 - _vFore.y) * u;
          oz = (-0.06 - _vFore.z) * (1 - u) + (magZ - _vFore.z) * u;
        } else if (p < 0.56) {
          // Pull fresh belt pouch from rig
          const u = (p - 0.40) / 0.16;
          ox = -0.055 * Math.sin(u * Math.PI);
          oy = magY - 0.04 - _vFore.y - 0.12 * Math.sin(u * Math.PI);
          oz = magZ - _vFore.z + 0.05 * Math.sin(u * Math.PI);
        } else if (p < 0.72) {
          // Seat fresh ammo box and sweep brass belt across left feed tray
          const u = (p - 0.56) / 0.16;
          ox = -0.035 * (1 - u * 0.65);
          oy = (magY - 0.04 - _vFore.y) * (1 - u) + (0.055 - _vFore.y) * u;
          oz = (magZ - _vFore.z) * (1 - u * 0.25);
        } else if (p < 0.88) {
          // Slam hinged top feed cover shut from above
          const u = (p - 0.72) / 0.16;
          ox = -0.01 * (1 - u);
          oy = (0.095 - _vFore.y) * (1 - u * 0.85);
          oz = (-0.06 - _vFore.z) * (1 - u * 0.5);
        } else {
          // Return smoothly to heavy handguard foregrip
          const u = (p - 0.88) / 0.12;
          ox = -0.015 * (1 - u);
          oy = 0.018 * (1 - u);
          oz = (-0.06 - _vFore.z) * 0.5 * (1 - u);
        }
      } else if (input.reloadStyle === 'lmg_mag') {
        // RPK heavy curved 45-rd / 75-rd drum rock-and-lock choreography
        if (p < 0.36) {
          const u = p / 0.36;
          ox = -0.018 * u;
          oy = (magY - 0.025 - _vFore.y) * u;
          oz = (magZ - _vFore.z) * u;
        } else if (p < 0.56) {
          const u = (p - 0.36) / 0.20;
          ox = -0.052 * Math.sin(u * Math.PI);
          oy = magY - 0.025 - _vFore.y - 0.125 * Math.sin(u * Math.PI);
          oz = magZ - _vFore.z + 0.065 * Math.sin(u * Math.PI);
        } else if (p < 0.76) {
          const u = (p - 0.56) / 0.20;
          ox = -0.015 * (1 - u * 0.4);
          oy = (magY - 0.025 - _vFore.y) * (1 - u * 0.42);
          oz = (magZ - _vFore.z) * 0.92;
        } else {
          // Reach under/across to cycle AK/RPK charging handle and return
          const u = (p - 0.76) / 0.24;
          const arc = Math.sin(u * Math.PI);
          ox = 0.032 * arc;
          oy = 0.022 * arc;
          oz = (magZ - _vFore.z) * (1 - u);
        }
      } else if (p < 0.35) {
        // Move to magazine well & detach
        const u = p / 0.35;
        ox = -0.015 * u;
        oy = (magY - _vFore.y) * u;
        oz = (magZ - _vFore.z) * u;
      } else if (p < 0.58) {
        // Reach down to chest carrier pouch
        const u = (p - 0.35) / 0.23;
        ox = -0.045 * Math.sin(u * Math.PI);
        oy = magY - _vFore.y - 0.11 * Math.sin(u * Math.PI);
        oz = magZ - _vFore.z + 0.06 * Math.sin(u * Math.PI);
      } else if (p < 0.78) {
        // Seat fresh magazine into well
        const u = (p - 0.58) / 0.2;
        ox = -0.012 * (1 - u * 0.5);
        oy = (magY - _vFore.y) * (1 - u * 0.35);
        oz = (magZ - _vFore.z) * 0.95;
      } else {
        // Confirm action / return smoothly to foregrip
        const u = (p - 0.78) / 0.22;
        const arc = Math.sin(u * Math.PI);
        ox = -0.025 * arc;
        oy = 0.025 * arc;
        oz = (magZ - _vFore.z) * (1 - u);
      }

      _vTargetL.x += ox * b;
      _vTargetL.y += oy * b;
      _vTargetL.z += oz * b;
    }

    this.handL.position.copy(_vTargetL);
    this.handL.rotation.set(isHandgun ? 0.14 : -0.18, isHandgun ? -0.18 : 0.22, isHandgun ? 0.15 : 0.42);

    // Shoulder/elbow exit anchors positioned cleanly off lower screen corners so forearms stay continuous
    const adsTighten = input.isAiming ? 0.035 : 0;
    _vShoulderR.set(0.24 - adsTighten, -0.25, 0.34);
    _vShoulderL.set(-0.25 + adsTighten, -0.24, 0.28);

    this.lastForearmLenR = this.positionForearmBetween(this.forearmR, this.handR.position, _vShoulderR);
    this.lastForearmLenL = this.positionForearmBetween(this.forearmL, this.handL.position, _vShoulderL);
  }

  /**
   * Regression/QA audit helper confirming zero detached primitives and valid anchor contact.
   */
  public getAuditSnapshot(): FpHandAuditSnapshot {
    const expectedNames = new Set(['FpHandR', 'FpHandL', 'FpForearmR', 'FpForearmL']);
    let detached = 0;
    for (const child of this.root.children) {
      if (!expectedNames.has(child.name)) detached++;
    }
    return {
      rightHandPos: [this.handR.position.x, this.handR.position.y, this.handR.position.z],
      leftHandPos: [this.handL.position.x, this.handL.position.y, this.handL.position.z],
      rightAnchorPos: [...this.lastRightAnchor],
      leftAnchorPos: [...this.lastLeftAnchor],
      rightForearmLengthM: this.lastForearmLenR,
      leftForearmLengthM: this.lastForearmLenL,
      detachedPrimitiveCount: detached,
    };
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
  }
}
