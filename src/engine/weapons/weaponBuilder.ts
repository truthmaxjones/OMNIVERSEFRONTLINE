import * as THREE from 'three';
import { validateWeaponConfiguration } from '../../data/weapons';
import { ActiveSightMeta, AttachmentSlot, WeaponConfiguration } from '../../types/game';
import { TextureQualityTier } from '../materials/heroTextures';
import { buildHeroM4A1 } from './m4a1HeroBuilder';
import { buildHeroExteriorWeapon } from './heroWeaponBuilders';
import type { MagazinePresentationSpec } from './magazinePresentation';

export interface BuiltWeaponRig {
  root: THREE.Group;
  muzzleTip: THREE.Object3D;
  /** Right-hand trigger/pistol-grip IK socket in weapon local space */
  gripAnchor: THREE.Object3D;
  /** Left-hand support foregrip/handguard IK socket in weapon local space */
  foregripAnchor: THREE.Object3D;
  /** Optical sightline alignment anchor placed at exact center of active iron/optic sight picture */
  sightAnchor: THREE.Object3D;
  /** Verified optical alignment & FOV metadata for the currently mounted sight */
  sightMeta: ActiveSightMeta;
  /** Documented magazine/ammunition seating anchor in weapon local space */
  magAnchor: THREE.Object3D;
  /** Per-weapon magazine geometry & grip-axis extraction metadata */
  magSpec?: MagazinePresentationSpec;
  parts: Partial<
    Record<
      AttachmentSlot | 'receiver',
      { group: THREE.Group; basePos: THREE.Vector3; explodeOffset: THREE.Vector3 }
    >
  >;
  setExplode: (amount: number) => void;
  setBoltCycle: (amount: number) => void;
  setMagDrop: (amount: number) => void;
  /** Optional hinged top feed-cover opening (0 = closed, 1 = raised open; used on M240B) */
  setFeedCoverOpen?: (amount: number) => void;
  dispose: () => void;
}

/**
 * Unified Hero Exterior Weapon Builder dispatching all 17 weapons in OmniVerse: FRONTLINE:
 * - M4A1 uses the verified Colt M4A1 / KAC M4 RAS Hero Builder (`m4a1HeroBuilder.ts`).
 * - All 16 other weapons (SIG M17, Glock 19, Beretta M9, HK MP5A3, HK MP7A2, UMP45,
 *   HK416A5, AK-12, FN SCAR-H, M27 IAR, Mossberg 500, Benelli M4, M110, M40A5, RPK, M240B)
 *   use dedicated contoured exterior builders (`heroWeaponBuilders.ts`) with full PBR maps,
 *   machined rails, stepped lathe barrels, animated actions, optical sight anchors, and IK sockets.
 */
export function buildWeaponModel(
  rawConfig: WeaponConfiguration,
  qualityTier: TextureQualityTier = 'medium'
): BuiltWeaponRig {
  const { sanitized: config } = validateWeaponConfiguration(rawConfig);
  if (config.weaponId === 'm4a1') {
    return buildHeroM4A1(config, qualityTier);
  }
  return buildHeroExteriorWeapon(config, qualityTier);
}

export const buildProceduralWeapon = buildWeaponModel;
