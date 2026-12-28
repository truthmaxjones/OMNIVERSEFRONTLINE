export type AppScreen =
  | 'intro'
  | 'menu'
  | 'playing'
  | 'character_workshop'
  | 'gunsmith_studio'
  | 'settings';

export type CameraPerspective = 'third_person' | 'first_person';

export type PostureState = 'standing' | 'crouching' | 'kneeling' | 'prone' | 'wading' | 'swimming';

export type CharacterAnimPreset =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'sprint'
  | 'crouch'
  | 'kneel'
  | 'prone'
  | 'jump'
  | 'interact'
  | 'swim'
  | 'weapon_ready'
  | 'weapon_aim'
  | 'reload'
  | 'sniper_stand'
  | 'sniper_kneel'
  | 'sniper_prone'
  | 'weather_react';

export type FireMode = 'semi' | 'burst' | 'auto' | 'pump' | 'bolt';

export interface AudioCategoryVolumes {
  weapons: number; // 0 - 1
  foley: number; // 0 - 1
  ambience: number; // 0 - 1
  ui: number; // 0 - 1
  cinematic: number; // 0 - 1
}

export type FacialExpression =
  | 'neutral'
  | 'focused'
  | 'stern'
  | 'determined'
  | 'alert'
  | 'relaxed';

export type WorkshopLightingPreset =
  | 'studio_neutral'
  | 'appalachian_day'
  | 'golden_ridge'
  | 'tactical_night'
  | 'overcast_rain';

export type WorkshopCameraView =
  | 'full_front'
  | 'three_quarter'
  | 'side_profile'
  | 'rear_gear'
  | 'face_closeup'
  | 'upper_body';

export type GraphicsPresetId = 'low' | 'medium' | 'high' | 'custom';

export interface GraphicsSettings {
  preset: GraphicsPresetId;
  resolutionScale: number; // 0.55 - 1.5
  dynamicResolution: boolean;
  shadowQuality: 'off' | 'low' | 'medium' | 'high';
  viewDistance: number; // 70 - 240 meters
  reflections: boolean;
  fpsLimit: 30 | 45 | 60 | 0; // 0 = uncapped
  thermalAware: boolean;
  vegetationDensity: 'low' | 'medium' | 'high';
  interiorStreaming: boolean;
  textureQuality?: 'low' | 'medium' | 'high';
  anisotropy?: 1 | 2 | 4 | 8;
  facialDetail?: 'low' | 'medium' | 'high';
}

export interface ControlSettings {
  lookSensitivity: number; // 0.3 - 2.0
  invertY: boolean;
  touchControlsMode: 'auto' | 'always' | 'off';
  adsToggle: boolean;
  audioMuted: boolean;
  masterVolume: number; // 0 - 1
  audioVolumes?: AudioCategoryVolumes;
}

export type WeatherCondition = 'clear' | 'overcast' | 'rain' | 'fog';
export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

export interface EnvironmentSettings {
  weather: WeatherCondition;
  timeOfDay: TimeOfDay;
  windSpeed: number; // 0 - 18 m/s
  windDirectionDeg: number; // 0 - 360
}

export interface CamAppearance {
  skinTone: 'fair_warm' | 'weathered_tan' | 'olive_field';
  beardStyle: 'full_auburn' | 'trimmed_auburn' | 'heavy_rugged';
  glassesEnabled: boolean;
  glassesFrame: 'matte_black' | 'gunmetal' | 'tortoise';
  expression: FacialExpression;
  headgear: 'none' | 'comms_headset' | 'tactical_cap';
  shirtStyle: 'combat_od' | 'combat_multicam' | 'henley_charcoal' | 'field_tan';
  vestStyle: 'plate_carrier_coyote' | 'plate_carrier_ranger' | 'chest_rig_black' | 'none';
  pantsStyle: 'tactical_khaki' | 'tactical_ranger' | 'tactical_charcoal';
  glovesStyle: 'mechanix_black' | 'coyote_leather' | 'fingerless_olive';
  bootsStyle: 'coyote_suede' | 'black_tactical' | 'weathered_brown';
  watchAccessory: boolean;
}

export interface SavedOutfit {
  id: string;
  name: string;
  appearance: CamAppearance;
  savedAt: string;
}

export type WeaponCategory =
  | 'handgun'
  | 'smg'
  | 'rifle'
  | 'lmg'
  | 'shotgun'
  | 'precision';

export type AttachmentSlot =
  | 'barrel'
  | 'muzzle'
  | 'optic'
  | 'handguard'
  | 'underbarrel'
  | 'magazine'
  | 'stock'
  | 'grip';

export type WeaponFinishId =
  | 'matte_oxide'
  | 'flat_dark_earth'
  | 'coyote_tan'
  | 'ranger_green'
  | 'brushed_steel'
  | 'titanium_cerakote'
  | 'woodland_patrol';

export type CaliberFamilyId =
  | 'pulse_9x'
  | 'velocity_45c'
  | 'compact_46p'
  | 'tactical_55t'
  | 'heavy_76h'
  | 'scatter_12s'
  | 'match_30m';

export type SightOpticKind =
  | 'irons'
  | 'micro_red_dot'
  | 'tube_red_dot'
  | 'holo'
  | 'prism_4x'
  | 'lpvo'
  | 'sniper_scope';

export interface ActiveSightMeta {
  opticId: string;
  sightType: SightOpticKind;
  /** Distance in meters from camera eye to sightAnchor in 1P ADS */
  eyeReliefM: number;
  /** Target camera FOV in degrees when fully aimed down sights */
  adsFov: number;
  /** Nominal optical magnification factor (1 = unmagnified) */
  magnification: number;
  /** Visual reticle style rendered inside the 3D optic */
  reticleStyle: 'irons_post' | 'dot' | 'holo_ring' | 'chevron_4x' | 'mil_crosshair';
}

export interface AttachmentOption {
  id: string;
  slot: AttachmentSlot;
  name: string;
  lengthDelta?: number; // meters
  weightDeltaKg: number;
  handlingDelta: number; // -15..+15
  stabilityDelta: number; // -15..+15
  rangeDelta: number; // -15..+15
  concealmentDelta: number; // -15..+15
  visualStyle: string;
}

export interface WeaponDefinition {
  id: string;
  name: string;
  manufacturer: string;
  category: WeaponCategory;
  caliberFamily: CaliberFamilyId;
  caliberLabel: string;
  magCapacity: number;
  fireModes: ('semi' | 'burst' | 'auto' | 'pump' | 'bolt')[];
  rpmGame: number;
  baseWeightKg: number;
  baseStats: {
    handling: number; // 0..100
    stability: number; // 0..100
    range: number; // 0..100
    concealment: number; // 0..100
  };
  silhouette: {
    bodyLength: number;
    bodyHeight: number;
    bodyWidth: number;
    barrelLength: number;
    barrelRadius: number;
    stockStyle:
      | 'none'
      | 'fixed'
      | 'telescoping'
      | 'folding'
      | 'scar_boot'
      | 'precision_chassis'
      | 'wood_sporter'
      | 'rpk_clubfoot'
      | 'm240_buttstock';
    magStyle:
      | 'pistol_grip'
      | 'curved_smg'
      | 'straight_smg'
      | 'stanag'
      | 'ak_curved'
      | 'box_762'
      | 'tube'
      | 'dmr_box'
      | 'rpk_45_curved'
      | 'm240_belt_box';
    receiverStyle:
      | 'pistol_closed'
      | 'pistol_open'
      | 'mp5'
      | 'mp7'
      | 'ump'
      | 'ar15'
      | 'ak12'
      | 'scar'
      | 'shotgun_pump'
      | 'shotgun_semi'
      | 'bolt_action'
      | 'rpk'
      | 'm240b';
  };
  supportedSlots: AttachmentSlot[];
  compatibleAttachments: Partial<Record<AttachmentSlot, string[]>>;
  defaultAttachments: Partial<Record<AttachmentSlot, string>>;
  defaultFinish: WeaponFinishId;
  description: string;
}

export interface WeaponConfiguration {
  weaponId: string;
  attachments: Partial<Record<AttachmentSlot, string>>;
  finish: WeaponFinishId;
  weathering: number; // 0 (factory) to 1 (battle worn)
}

export interface SavedWeaponPreset {
  id: string;
  name: string;
  config: WeaponConfiguration;
  savedAt: string;
}

export interface LoadoutState {
  primaryWeaponId: string;
  secondaryWeaponId: string;
  precisionWeaponId: string;
  activeSlot: 'primary' | 'secondary' | 'precision';
}

export interface OperationObjective {
  id: string;
  title: string;
  detail: string;
  completed: boolean;
  progress: number;
  target: number;
}

export interface OperationState {
  active: boolean;
  completed: boolean;
  startedAtMs: number;
  elapsedSec: number;
  shotsFired: number;
  targetsHit: number;
  materialsTested: string[];
  crossedStream: boolean;
  reachedOverlook: boolean;
  objectives: OperationObjective[];
}

export interface CampaignProgress {
  introSeen: boolean;
  guidedTourCompleted: boolean;
  operationBestTimeSec: number | null;
  operationCompletions: number;
}

export interface SaveState {
  version: number;
  graphics: GraphicsSettings;
  controls: ControlSettings;
  environment: EnvironmentSettings;
  camAppearance: CamAppearance;
  savedOutfits: SavedOutfit[];
  weaponConfigs: Record<string, WeaponConfiguration>;
  savedWeaponPresets: SavedWeaponPreset[];
  loadout: LoadoutState;
  campaign: CampaignProgress;
}

export type SurfaceMaterialType =
  | 'soil'
  | 'mud'
  | 'grass'
  | 'gravel'
  | 'rock'
  | 'concrete'
  | 'asphalt'
  | 'wood'
  | 'drywall'
  | 'brick'
  | 'glass'
  | 'metal'
  | 'water';

export interface PerformanceMetrics {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  heapMb: number | null;
  bootLoadMs: number;
  resolutionScale: number;
  isSoftwareGl: boolean;
  activeInteriors: number;
  weatherActive: WeatherCondition;
  waterMode: string;
  lodTier: string;
}

export interface HudSnapshot {
  zoneName: string;
  surfaceType: SurfaceMaterialType;
  posture: PostureState;
  perspective: CameraPerspective;
  speedMps: number;
  inWaterDepth: number;
  weaponName: string;
  caliberLabel: string;
  ammoInMag: number;
  magCapacity: number;
  reloading: boolean;
  aiming: boolean;
  adsBlend01: number;
  activeSlot: 'primary' | 'secondary' | 'precision';
  activeSight?: ActiveSightMeta;
  headingDeg: number;
  interactPrompt: string | null;
  interactTargetId: string | null;
  lastImpactMaterial: SurfaceMaterialType | null;
  lastImpactDistanceM: number | null;
  operation: OperationState;
  guidedStepIndex: number;
  guidedTourActive: boolean;
  playerX: number;
  playerY: number;
  playerZ: number;
}
