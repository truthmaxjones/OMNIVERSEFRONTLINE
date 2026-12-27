import * as THREE from 'three';
import { validateWeaponConfiguration } from '../../data/weapons';
import { AttachmentSlot, WeaponConfiguration } from '../../types/game';
import { TextureQualityTier } from '../materials/heroTextures';
import { buildHeroM4A1 } from './m4a1HeroBuilder';
import { buildHeroExteriorWeapon } from './heroWeaponBuilders';

export interface BuiltWeaponRig {
  root: THREE.Group;
  muzzleTip: THREE.Object3D;
  /** Right-hand trigger/pistol-grip IK socket in weapon local space */
  gripAnchor: THREE.Object3D;
  /** Left-hand support foregrip/handguard IK socket in weapon local space */
  foregripAnchor: THREE.Object3D;
  parts: Partial<
    Record<
      AttachmentSlot | 'receiver',
      { group: THREE.Group; basePos: THREE.Vector3; explodeOffset: THREE.Vector3 }
    >
  >;
  setExplode: (amount: number) => void;
  setBoltCycle: (amount: number) => void;
  setMagDrop: (amount: number) => void;
  dispose: () => void;
}

/**
 * Unified Hero Exterior Weapon Builder dispatching all 15 weapons in OmniVerse: FRONTLINE:
 * - M4A1 uses the verified Colt M4A1 / KAC M4 RAS Hero Builder (`m4a1HeroBuilder.ts`).
 * - All 14 other weapons (SIG M17, Glock 19, Beretta M9, HK MP5A3, HK MP7A2, UMP45,
 *   HK416A5, AK-12, FN SCAR-H, M27 IAR, Mossberg 500, Benelli M4, M110, M40A5) use
 *   dedicated contoured exterior builders (`heroWeaponBuilders.ts`) with full PBR maps,
 *   machined rails, stepped lathe barrels, animated actions, and hand IK sockets.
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
