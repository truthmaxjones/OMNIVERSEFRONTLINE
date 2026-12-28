import { WEAPONS, getWeaponById } from '../data/weapons';
import {
  CharacterAnimPreset,
  WeaponCategory,
  WeaponDefinition,
  WorkshopCameraView,
} from '../types/game';

export interface WorkshopWeaponGroup {
  category: WeaponCategory;
  label: string;
  weapons: WeaponDefinition[];
}

const CATEGORY_ORDER: Array<{ category: WeaponCategory; label: string }> = [
  { category: 'rifle', label: 'Assault & Battle Rifles' },
  { category: 'smg', label: 'Submachine Guns' },
  { category: 'handgun', label: 'Handguns' },
  { category: 'lmg', label: 'Light Machine Guns' },
  { category: 'shotgun', label: 'Shotguns' },
  { category: 'precision', label: 'Precision & DMR' },
];

/**
 * Dynamically groups the entire WEAPONS catalog (all 17 weapons) by category
 * for the Character Workshop weapon selector so no hardcoded weapon list can drift.
 */
export function getWorkshopWeaponGroups(catalog: WeaponDefinition[] = WEAPONS): WorkshopWeaponGroup[] {
  return CATEGORY_ORDER.map(({ category, label }) => ({
    category,
    label,
    weapons: catalog.filter((w) => w.category === category),
  })).filter((group) => group.weapons.length > 0);
}

export interface PoseWeaponSelectionResult {
  nextPreset: CharacterAnimPreset;
  nextWeaponId: string;
  compatibilityNotice: string | null;
  recommendedWeaponId: string | null;
}

/**
 * Non-destructive Character Workshop pose selection policy:
 * Always preserves the user's selected weapon across all pose changes,
 * including sniper poses. Returns an optional reversible recommendation
 * when a sniper study pose is paired with a non-precision weapon.
 */
export function resolveWorkshopPoseSelection(
  preset: CharacterAnimPreset,
  currentWeaponId: string
): PoseWeaponSelectionResult {
  const weapon = getWeaponById(currentWeaponId);
  if (preset.startsWith('sniper_') && weapon.category !== 'precision') {
    return {
      nextPreset: preset,
      nextWeaponId: currentWeaponId,
      compatibilityNotice: `Previewing ${preset.replace('_', ' ')} with ${weapon.name}. Precision rifle recommended for bolt-action posture.`,
      recommendedWeaponId: 'm40a5',
    };
  }
  return {
    nextPreset: preset,
    nextWeaponId: currentWeaponId,
    compatibilityNotice: null,
    recommendedWeaponId: null,
  };
}

export interface WorkshopFaceCloseupPresentation {
  isFaceCloseup: boolean;
  hideWeaponAndEquipment: boolean;
  portraitMode: boolean;
  effectiveAdsPreview: boolean;
  allowMuzzleFlash: boolean;
  effectiveAnimPreset: CharacterAnimPreset;
  shortLandscapeShiftFactor: number;
}

/**
 * Pure presentation resolver for Character Studio camera views.
 * In `face_closeup`, temporarily hides active weapon/optic/muzzle flash and switches
 * Cam to relaxed portrait posture without mutating the saved loadout or workshop weapon selection.
 * Switching to any other view or leaving the workshop restores exact prior weapon presentation.
 */
export function resolveWorkshopFaceCloseupPresentation(
  cameraView: WorkshopCameraView,
  adsPreview: boolean,
  animPreset: CharacterAnimPreset
): WorkshopFaceCloseupPresentation {
  if (cameraView === 'face_closeup') {
    return {
      isFaceCloseup: true,
      hideWeaponAndEquipment: true,
      portraitMode: true,
      effectiveAdsPreview: false,
      allowMuzzleFlash: false,
      effectiveAnimPreset: 'idle',
      shortLandscapeShiftFactor: 0.08,
    };
  }
  return {
    isFaceCloseup: false,
    hideWeaponAndEquipment: false,
    portraitMode: false,
    effectiveAdsPreview: adsPreview,
    allowMuzzleFlash: true,
    effectiveAnimPreset: animPreset,
    shortLandscapeShiftFactor: 0.16,
  };
}
