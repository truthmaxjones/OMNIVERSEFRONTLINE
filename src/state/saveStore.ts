import {
  CamAppearance,
  GraphicsPresetId,
  GraphicsSettings,
  SaveState,
  SavedOutfit,
  SavedWeaponPreset,
  WeaponConfiguration,
} from '../types/game';
import { createDefaultWeaponConfig, validateWeaponConfiguration, WEAPONS } from '../data/weapons';

export const SAVE_STORAGE_KEY = 'omniverse_frontline_save_v1';

export function getGraphicsPreset(preset: Exclude<GraphicsPresetId, 'custom'>): GraphicsSettings {
  if (preset === 'low') {
    // Tuned for Moto G Play XT2413V minimum target (stable 30 FPS priority)
    return {
      preset: 'low',
      resolutionScale: 0.75,
      dynamicResolution: true,
      shadowQuality: 'off',
      viewDistance: 95,
      reflections: false,
      fpsLimit: 30,
      thermalAware: true,
      vegetationDensity: 'low',
      interiorStreaming: true,
      textureQuality: 'low',
      anisotropy: 2,
      facialDetail: 'low',
    };
  }
  if (preset === 'high') {
    return {
      preset: 'high',
      resolutionScale: 1.25,
      dynamicResolution: false,
      shadowQuality: 'high',
      viewDistance: 210,
      reflections: true,
      fpsLimit: 0,
      thermalAware: false,
      vegetationDensity: 'high',
      interiorStreaming: true,
      textureQuality: 'high',
      anisotropy: 8,
      facialDetail: 'high',
    };
  }
  return {
    preset: 'medium',
    resolutionScale: 1.0,
    dynamicResolution: true,
    shadowQuality: 'medium',
    viewDistance: 145,
    reflections: true,
    fpsLimit: 60,
    thermalAware: true,
    vegetationDensity: 'medium',
    interiorStreaming: true,
    textureQuality: 'medium',
    anisotropy: 4,
    facialDetail: 'medium',
  };
}

export const DEFAULT_CAM_APPEARANCE: CamAppearance = {
  skinTone: 'fair_warm',
  beardStyle: 'full_auburn',
  glassesEnabled: true,
  glassesFrame: 'matte_black',
  expression: 'focused',
  headgear: 'none',
  shirtStyle: 'combat_od',
  vestStyle: 'plate_carrier_coyote',
  pantsStyle: 'tactical_khaki',
  glovesStyle: 'mechanix_black',
  bootsStyle: 'coyote_suede',
  watchAccessory: true,
};

export const PRESET_OUTFITS: SavedOutfit[] = [
  {
    id: 'preset_proving_standard',
    name: 'Proving Grounds Standard',
    appearance: { ...DEFAULT_CAM_APPEARANCE },
    savedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'preset_ridge_recon',
    name: 'Appalachian Recon',
    appearance: {
      ...DEFAULT_CAM_APPEARANCE,
      glassesEnabled: false,
      headgear: 'comms_headset',
      shirtStyle: 'combat_multicam',
      vestStyle: 'plate_carrier_ranger',
      pantsStyle: 'tactical_ranger',
      glovesStyle: 'coyote_leather',
      bootsStyle: 'weathered_brown',
    },
    savedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'preset_workshop_casual',
    name: 'Range & Workshop Casual',
    appearance: {
      ...DEFAULT_CAM_APPEARANCE,
      glassesEnabled: true,
      headgear: 'none',
      shirtStyle: 'henley_charcoal',
      vestStyle: 'none',
      pantsStyle: 'tactical_charcoal',
      glovesStyle: 'fingerless_olive',
      bootsStyle: 'black_tactical',
      expression: 'relaxed',
    },
    savedAt: '2026-01-01T00:00:00.000Z',
  },
];

export function createDefaultSaveState(): SaveState {
  const weaponConfigs: Record<string, WeaponConfiguration> = {};
  for (const w of WEAPONS) {
    weaponConfigs[w.id] = createDefaultWeaponConfig(w);
  }

  const defaultPresets: SavedWeaponPreset[] = [
    {
      id: 'preset_m4a1_cqb',
      name: 'M4A1 CQB Entry',
      config: {
        weaponId: 'm4a1',
        attachments: {
          barrel: 'barrel_carbine_105',
          muzzle: 'muzzle_suppressor_rifle',
          optic: 'optic_holo',
          handguard: 'hg_mlok_slim',
          underbarrel: 'ub_angled_grip',
          magazine: 'mag_polymer_window',
          stock: 'stock_crane',
          grip: 'grip_stippled',
        },
        finish: 'flat_dark_earth',
        weathering: 0.35,
      },
      savedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'preset_m40a5_ridge',
      name: 'M40A5 Ridge Overlook',
      config: {
        weaponId: 'm40a5',
        attachments: {
          barrel: 'barrel_precision_24',
          muzzle: 'muzzle_suppressor_rifle',
          optic: 'optic_sniper_12x',
          handguard: 'hg_chassis_shroud',
          underbarrel: 'ub_bipod',
          magazine: 'mag_std',
          stock: 'stock_precision_adj',
        },
        finish: 'woodland_patrol',
        weathering: 0.45,
      },
      savedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  return {
    version: 1,
    graphics: getGraphicsPreset('medium'),
    controls: {
      lookSensitivity: 1.0,
      invertY: false,
      touchControlsMode: 'auto',
      adsToggle: false,
      audioMuted: false,
      masterVolume: 0.75,
      audioVolumes: {
        weapons: 0.9,
        foley: 0.8,
        ambience: 0.65,
        ui: 0.7,
        cinematic: 0.85,
      },
    },
    environment: {
      weather: 'clear',
      timeOfDay: 'day',
      windSpeed: 3.5,
      windDirectionDeg: 65,
    },
    camAppearance: { ...DEFAULT_CAM_APPEARANCE },
    savedOutfits: [...PRESET_OUTFITS],
    weaponConfigs,
    savedWeaponPresets: defaultPresets,
    loadout: {
      primaryWeaponId: 'm4a1',
      secondaryWeaponId: 'sig_m17',
      precisionWeaponId: 'm40a5',
      activeSlot: 'primary',
    },
    campaign: {
      introSeen: false,
      guidedTourCompleted: false,
      operationBestTimeSec: null,
      operationCompletions: 0,
    },
  };
}

export function serializeSaveState(state: SaveState): string {
  return JSON.stringify(state);
}

export function deserializeSaveState(raw: string | null): SaveState {
  const defaults = createDefaultSaveState();
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const mergedWeaponConfigs: Record<string, WeaponConfiguration> = { ...defaults.weaponConfigs };
    if (parsed.weaponConfigs && typeof parsed.weaponConfigs === 'object') {
      for (const w of WEAPONS) {
        const candidate = parsed.weaponConfigs[w.id];
        if (candidate) {
          mergedWeaponConfigs[w.id] = validateWeaponConfiguration({
            ...candidate,
            weaponId: w.id,
          }).sanitized;
        }
      }
    }

    return {
      version: 1,
      graphics: { ...defaults.graphics, ...(parsed.graphics ?? {}) },
      controls: {
        ...defaults.controls,
        ...(parsed.controls ?? {}),
        audioVolumes: {
          ...defaults.controls.audioVolumes!,
          ...(parsed.controls?.audioVolumes ?? {}),
        },
      },
      environment: { ...defaults.environment, ...(parsed.environment ?? {}) },
      camAppearance: { ...defaults.camAppearance, ...(parsed.camAppearance ?? {}) },
      savedOutfits:
        Array.isArray(parsed.savedOutfits) && parsed.savedOutfits.length > 0
          ? parsed.savedOutfits
          : defaults.savedOutfits,
      weaponConfigs: mergedWeaponConfigs,
      savedWeaponPresets:
        Array.isArray(parsed.savedWeaponPresets) && parsed.savedWeaponPresets.length > 0
          ? parsed.savedWeaponPresets
          : defaults.savedWeaponPresets,
      loadout: { ...defaults.loadout, ...(parsed.loadout ?? {}) },
      campaign: { ...defaults.campaign, ...(parsed.campaign ?? {}) },
    };
  } catch {
    return defaults;
  }
}

export function loadSaveState(): SaveState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultSaveState();
  }
  return deserializeSaveState(window.localStorage.getItem(SAVE_STORAGE_KEY));
}

export function persistSaveState(state: SaveState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, serializeSaveState(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
