import * as THREE from 'three';
import { WeaponCategory } from '../../types/game';
import { BuiltWeaponRig } from './weaponBuilder';
import { createTacticalFabricBundle } from '../materials/heroTextures';
import {
  computeMagazineDropOffsetLocal,
  getMagazinePresentationSpec,
} from './magazinePresentation';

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
  magDrop01?: number;
  feedCoverOpen01?: number;
}

export interface FpHandAuditSnapshot {
  rightHandPos: [number, number, number];
  leftHandPos: [number, number, number];
  rightAnchorPos: [number, number, number];
  leftAnchorPos: [number, number, number];
  magAnchorPos: [number, number, number];
  rightForearmLengthM: number;
  leftForearmLengthM: number;
  detachedPrimitiveCount: number;
}

export interface WeaponReloadInteractionMeta {
  /** Ergonomic left-hand offset from weapon.magAnchor in weapon-local space (+Z forward, +Y up) */
  magGrabOffsetLocal: [number, number, number];
  /** Left-hand target for action/charging/feed-cover manipulation in weapon-local space */
  actionPointLocal: [number, number, number];
  /** Vertical travel in meters when following a dropping detachable magazine */
  magDropFollowM: number;
  /** Whether the hand tracks the dropping magazine (false for tubular shotguns) */
  tracksMagDrop: boolean;
}

export function getWeaponReloadInteractionMeta(
  weaponId: string,
  category: WeaponCategory,
  reloadStyle: WeaponReloadStyle
): WeaponReloadInteractionMeta {
  if (category === 'handgun') {
    const magSpec = getMagazinePresentationSpec(weaponId, category);
    return {
      magGrabOffsetLocal: [0.008, -0.052, -0.012 - Math.sin(magSpec.gripRakeRad) * 0.012],
      actionPointLocal: [0.012, 0.022, -0.024],
      magDropFollowM: magSpec.totalDropDistanceM,
      tracksMagDrop: true,
    };
  }
  if (reloadStyle === 'shotgun_pump' || reloadStyle === 'shotgun_auto') {
    // Under-receiver shell loading gate sits just forward of trigger guard (behind forend tube)
    return {
      magGrabOffsetLocal: [0.012, -0.042, -0.175],
      actionPointLocal: [0.016, 0.012, 0.045],
      magDropFollowM: 0,
      tracksMagDrop: false,
    };
  }
  if (reloadStyle === 'lmg_belt') {
    // M240B: left-side belt ammo box + hinged top feed cover latch
    return {
      magGrabOffsetLocal: [0.024, -0.036, 0.0],
      actionPointLocal: [0.014, 0.092, 0.018],
      magDropFollowM: 0.14,
      tracksMagDrop: true,
    };
  }
  if (reloadStyle === 'lmg_mag' || weaponId === 'ak12') {
    // RPK / AK-12 rock-and-lock curved magazine + right-side charging handle reach
    return {
      magGrabOffsetLocal: [0.012, -0.088, 0.014],
      actionPointLocal: [-0.032, 0.032, 0.025],
      magDropFollowM: 0.16,
      tracksMagDrop: true,
    };
  }
  if (weaponId === 'hk_mp5a3') {
    // MP5 curved magazine + iconic forward left-side cocking handle slap
    return {
      magGrabOffsetLocal: [0.010, -0.068, 0.008],
      actionPointLocal: [0.026, 0.038, 0.215],
      magDropFollowM: 0.13,
      tracksMagDrop: true,
    };
  }
  if (weaponId === 'hk_mp7a2') {
    // MP7 grip-well elongated PDW magazine + rear charging handle
    const magSpec = getMagazinePresentationSpec(weaponId, category);
    return {
      magGrabOffsetLocal: [0.010, -0.068, -0.012],
      actionPointLocal: [0.018, 0.036, -0.068],
      magDropFollowM: magSpec.totalDropDistanceM,
      tracksMagDrop: true,
    };
  }
  if (weaponId === 'fn_scar_h') {
    // SCAR-H straight 7.62 box mag + left-side reciprocating charging handle
    return {
      magGrabOffsetLocal: [0.010, -0.072, 0.0],
      actionPointLocal: [0.034, 0.042, 0.115],
      magDropFollowM: 0.15,
      tracksMagDrop: true,
    };
  }
  if (weaponId === 'm40a5') {
    // M40A5 detachable 5-rd box mag + right-side bolt confirm
    return {
      magGrabOffsetLocal: [0.010, -0.056, 0.0],
      actionPointLocal: [0.016, 0.028, 0.020],
      magDropFollowM: 0.12,
      tracksMagDrop: true,
    };
  }
  // AR-15 / HK416 / M27 / M110 / UMP45 standard magazine well + left-side bolt release slap
  return {
    magGrabOffsetLocal: [0.010, -0.068, 0.004],
    actionPointLocal: [0.026, 0.026, 0.038],
    magDropFollowM: 0.14,
    tracksMagDrop: true,
  };
}

const _vGrip = new THREE.Vector3();
const _vFore = new THREE.Vector3();
const _vMag = new THREE.Vector3();
const _vAction = new THREE.Vector3();
const _vShoulderR = new THREE.Vector3();
const _vShoulderL = new THREE.Vector3();
const _vTargetL = new THREE.Vector3();
const _vReloadL = new THREE.Vector3();
const _vPouchL = new THREE.Vector3();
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
 * Dynamically anchors both sculpted gloved hands and continuous tapered forearms
 * to the active weapon's gripAnchor, foregripAnchor, and per-weapon magAnchor /
 * action interaction points in fpRoot space.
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
  private lastMagAnchor: [number, number, number] = [0, 0, 0];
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
   * Computes weapon-local coordinate in fpRoot space (accounting for fpWeapon.root rotation/scale/position).
   */
  private resolveLocalPointInFpSpace(
    localPos: THREE.Vector3,
    weaponRoot: THREE.Object3D,
    out: THREE.Vector3
  ): THREE.Vector3 {
    out.copy(localPos);
    out.applyQuaternion(weaponRoot.quaternion);
    out.multiply(weaponRoot.scale);
    out.add(weaponRoot.position);
    return out;
  }

  private resolveAnchorInFpSpace(anchor: THREE.Object3D, weaponRoot: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
    return this.resolveLocalPointInFpSpace(anchor.position, weaponRoot, out);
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

    const reloadMeta = getWeaponReloadInteractionMeta(input.weaponId, input.category, input.reloadStyle);
    this.resolveAnchorInFpSpace(input.weapon.gripAnchor, input.weapon.root, _vGrip);
    this.resolveAnchorInFpSpace(input.weapon.foregripAnchor, input.weapon.root, _vFore);

    // Derive exact magazine/ammo interaction anchor directly from weapon.magAnchor + per-weapon ergonomic grab offset
    _vDelta
      .copy(input.weapon.magAnchor.position)
      .add(
        _vMid.set(
          reloadMeta.magGrabOffsetLocal[0],
          reloadMeta.magGrabOffsetLocal[1],
          reloadMeta.magGrabOffsetLocal[2]
        )
      );
    this.resolveLocalPointInFpSpace(_vDelta, input.weapon.root, _vMag);
    this.lastMagAnchor = [_vMag.x, _vMag.y, _vMag.z];

    // Derive weapon-specific charging handle / feed cover / bolt release point in fpRoot space
    _vDelta.set(
      reloadMeta.actionPointLocal[0],
      reloadMeta.actionPointLocal[1],
      reloadMeta.actionPointLocal[2]
    );
    this.resolveLocalPointInFpSpace(_vDelta, input.weapon.root, _vAction);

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

    // Left hand choreography: locked to foregripAnchor normally, driven by weapon.magAnchor + actionPoint during reload
    _vTargetL.copy(_vFore);
    if (input.leftHandReloadBlend01 > 0.01) {
      const p = THREE.MathUtils.clamp(input.reloadProgress01, 0, 1);
      const b = THREE.MathUtils.clamp(input.leftHandReloadBlend01, 0, 1);
      const magDrop = THREE.MathUtils.clamp(input.magDrop01 ?? 0, 0, 1);

      // Chest pouch fetch point relative to each weapon's magAnchor
      _vPouchL.set(_vMag.x - 0.055, _vMag.y - 0.135, _vMag.z + 0.065);
      _vReloadL.copy(_vFore);

      if (input.reloadStyle === 'shotgun_pump' || input.reloadStyle === 'shotgun_auto') {
        // Multi-shell under-receiver loading port oscillation anchored to weapon.magAnchor -> final forend rack
        if (p < 0.82) {
          const shellWave = Math.sin((p / 0.82) * Math.PI * 4.0);
          const insertAlpha = Math.max(0, shellWave);
          const approach = Math.min(1, p / 0.14);
          _vReloadL.lerpVectors(_vFore, _vMag, approach);
          _vReloadL.y -= (1 - insertAlpha) * 0.048;
          _vReloadL.x -= (1 - insertAlpha) * 0.018;
        } else {
          const u = (p - 0.82) / 0.18;
          _vReloadL.lerpVectors(_vMag, _vFore, u);
          _vReloadL.z += Math.sin(u * Math.PI) * 0.045;
        }
      } else if (input.reloadStyle === 'lmg_belt') {
        // Belt-fed GPMG (M240B): lift hinged top feed cover (_vAction) -> detach spent box (_vMag) -> fresh pouch -> seat box -> slam cover -> foregrip
        if (p < 0.22) {
          const u = p / 0.22;
          _vReloadL.lerpVectors(_vFore, _vAction, u);
        } else if (p < 0.40) {
          const u = (p - 0.22) / 0.18;
          _vReloadL.lerpVectors(_vAction, _vMag, u);
          _vReloadL.y -= magDrop * reloadMeta.magDropFollowM * 0.55;
        } else if (p < 0.56) {
          const u = (p - 0.40) / 0.16;
          const arc = Math.sin(u * Math.PI);
          _vReloadL.lerpVectors(_vMag, _vPouchL, arc);
        } else if (p < 0.72) {
          const u = (p - 0.56) / 0.16;
          _vReloadL.lerpVectors(_vMag, _vAction, u * 0.75);
          _vReloadL.y -= magDrop * reloadMeta.magDropFollowM * (1 - u);
        } else if (p < 0.88) {
          const u = (p - 0.72) / 0.16;
          _vReloadL.copy(_vAction);
          _vReloadL.y += Math.sin(u * Math.PI) * 0.025;
        } else {
          const u = (p - 0.88) / 0.12;
          _vReloadL.lerpVectors(_vAction, _vFore, u);
        }
      } else {
        // Detachable magazine platforms (Rifles, SMGs, Handguns, RPK, Precision):
        // Track the weapon's exact local magazine extraction offset (angled along grip channel for handguns & MP7A2!)
        const magSpec = input.weapon.magSpec ?? getMagazinePresentationSpec(input.weaponId, input.category);
        const [dropLx, dropLy, dropLz] = reloadMeta.tracksMagDrop
          ? computeMagazineDropOffsetLocal(magSpec, magDrop)
          : [0, 0, 0];
        // Transform local extraction delta into fpRoot space using weaponRoot rotation/scale
        _vDelta.set(dropLx, dropLy, dropLz).applyQuaternion(input.weapon.root.quaternion).multiply(input.weapon.root.scale);

        if (p < 0.34) {
          const u = p / 0.34;
          _vReloadL.lerpVectors(_vFore, _vMag, u);
          _vReloadL.addScaledVector(_vDelta, 0.85);
        } else if (p < 0.56) {
          const u = (p - 0.34) / 0.22;
          const arc = Math.sin(u * Math.PI);
          _vReloadL.copy(_vMag).addScaledVector(_vDelta, 0.92).lerp(_vPouchL, arc);
        } else if (p < 0.76) {
          const u = (p - 0.56) / 0.20;
          // Guide fresh magazine smoothly straight back up the angled grip channel without sideways snap
          _vReloadL.copy(_vMag).addScaledVector(_vDelta, Math.max(0, 1 - u * 0.95));
        } else if (p < 0.90) {
          const u = (p - 0.76) / 0.14;
          _vReloadL.lerpVectors(_vMag, _vAction, u);
        } else {
          const u = (p - 0.90) / 0.10;
          _vReloadL.lerpVectors(_vAction, _vFore, u);
        }
      }

      _vTargetL.lerp(_vReloadL, b);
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
      magAnchorPos: [...this.lastMagAnchor],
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
