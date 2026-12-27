import { AudioCategoryVolumes } from '../../types/game';

export type AudioCategory = keyof AudioCategoryVolumes;

export interface AudioAssetManifestEntry {
  id: string;
  category: AudioCategory;
  /** Optional bundled file URL (omit when using original offline PCM synthesis) */
  url?: string;
  source: string;
  license: string;
  attribution: string;
  format: 'PCM-AudioBuffer' | 'audio/ogg' | 'audio/wav' | 'audio/mpeg';
  sampleRate: number;
  durationSec: number;
  intendedUse: string;
  isProceduralFallback: boolean;
}

export const DEFAULT_AUDIO_CATEGORY_VOLUMES: AudioCategoryVolumes = {
  weapons: 0.9,
  foley: 0.8,
  ambience: 0.65,
  ui: 0.7,
  cinematic: 0.85,
};

/**
 * Authoritative registry manifest for OmniVerse: FRONTLINE audio assets.
 * Currently backed by original offline-rendered multi-layered PCM AudioBuffers
 * (marked honestly as `isProceduralFallback: true`, `CC0-1.0 / Project Original`)
 * so external recorded OGG/WAV packs can be mounted by setting `url` without code changes.
 */
export const AUDIO_ASSET_MANIFEST: AudioAssetManifestEntry[] = [
  {
    id: 'weapon_shot_rifle_556',
    category: 'weapons',
    source: 'Original Multi-Layer Studio PCM Synthesis (Transient + Punch + Mech)',
    license: 'CC0-1.0 / Project Original',
    attribution: 'OmniVerse: FRONTLINE Audio Engine',
    format: 'PCM-AudioBuffer',
    sampleRate: 44100,
    durationSec: 0.42,
    intendedUse: '5.56 carbine/rifle firing layer (M4A1, HK416A5, AK-12, M27 IAR)',
    isProceduralFallback: true,
  },
  {
    id: 'weapon_shot_heavy_762',
    category: 'weapons',
    source: 'Original Multi-Layer Studio PCM Synthesis',
    license: 'CC0-1.0 / Project Original',
    attribution: 'OmniVerse: FRONTLINE Audio Engine',
    format: 'PCM-AudioBuffer',
    sampleRate: 44100,
    durationSec: 0.52,
    intendedUse: '7.62 / precision firing layer (FN SCAR-H, M110, M40A5)',
    isProceduralFallback: true,
  },
  {
    id: 'weapon_shot_handgun_smg',
    category: 'weapons',
    source: 'Original Multi-Layer Studio PCM Synthesis',
    license: 'CC0-1.0 / Project Original',
    attribution: 'OmniVerse: FRONTLINE Audio Engine',
    format: 'PCM-AudioBuffer',
    sampleRate: 44100,
    durationSec: 0.30,
    intendedUse: 'Handgun & SMG firing layer (SIG M17, Glock 19, Beretta M9, MP5A3, MP7A2, UMP45)',
    isProceduralFallback: true,
  },
  {
    id: 'weapon_shot_shotgun_12g',
    category: 'weapons',
    source: 'Original Multi-Layer Studio PCM Synthesis',
    license: 'CC0-1.0 / Project Original',
    attribution: 'OmniVerse: FRONTLINE Audio Engine',
    format: 'PCM-AudioBuffer',
    sampleRate: 44100,
    durationSec: 0.56,
    intendedUse: '12-gauge shotgun firing layer (Mossberg 500, Benelli M4)',
    isProceduralFallback: true,
  },
  {
    id: 'weapon_shot_suppressed',
    category: 'weapons',
    source: 'Original Multi-Layer Studio PCM Synthesis',
    license: 'CC0-1.0 / Project Original',
    attribution: 'OmniVerse: FRONTLINE Audio Engine',
    format: 'PCM-AudioBuffer',
    sampleRate: 44100,
    durationSec: 0.22,
    intendedUse: 'Suppressed weapon damped puff + mechanical bolt cycle',
    isProceduralFallback: true,
  },
  {
    id: 'reload_handling_cues',
    category: 'foley',
    source: 'Original Multi-Layer Studio PCM Synthesis',
    license: 'CC0-1.0 / Project Original',
    attribution: 'OmniVerse: FRONTLINE Audio Engine',
    format: 'PCM-AudioBuffer',
    sampleRate: 44100,
    durationSec: 0.16,
    intendedUse: 'Non-instructional weapon handling cues (handling_start, mag_detach, mag_insert, action_confirm, equip)',
    isProceduralFallback: true,
  },
  {
    id: 'foley_footsteps_13_surfaces',
    category: 'foley',
    source: 'Original Multi-Layer Studio PCM Synthesis',
    license: 'CC0-1.0 / Project Original',
    attribution: 'OmniVerse: FRONTLINE Audio Engine',
    format: 'PCM-AudioBuffer',
    sampleRate: 44100,
    durationSec: 0.14,
    intendedUse: 'Surface-specific footsteps across all 13 material types',
    isProceduralFallback: true,
  },
  {
    id: 'ambience_wind_rain_water',
    category: 'ambience',
    source: 'Original Seamless Looping PCM Beds + Stereo Reverb Impulse Responses',
    license: 'CC0-1.0 / Project Original',
    attribution: 'OmniVerse: FRONTLINE Audio Engine',
    format: 'PCM-AudioBuffer',
    sampleRate: 44100,
    durationSec: 3.0,
    intendedUse: 'Continuous Appalachian wind, rain shower, stream water proximity, and outdoor/indoor IR tails',
    isProceduralFallback: true,
  },
  {
    id: 'ui_navigation_clicks',
    category: 'ui',
    source: 'Original Studio PCM Synthesis',
    license: 'CC0-1.0 / Project Original',
    attribution: 'OmniVerse: FRONTLINE Audio Engine',
    format: 'PCM-AudioBuffer',
    sampleRate: 44100,
    durationSec: 0.06,
    intendedUse: 'Tactile UI selection, Gunsmith part swap, and confirmation cues',
    isProceduralFallback: true,
  },
];

/**
 * Pure audio mixer & voice-budget controller (testable without Web Audio globals).
 */
export class AudioMixController {
  public masterVolume = 0.75;
  public muted = false;
  public cinematicIsolated = false;
  public readonly maxActiveVoices: number;
  private activeVoices = 0;
  private categoryVolumes: AudioCategoryVolumes = { ...DEFAULT_AUDIO_CATEGORY_VOLUMES };
  private readonly entries = new Map<string, AudioAssetManifestEntry>();

  constructor(maxActiveVoices = 16) {
    this.maxActiveVoices = Math.max(4, maxActiveVoices);
    for (const entry of AUDIO_ASSET_MANIFEST) {
      this.entries.set(entry.id, entry);
    }
  }

  public registerAsset(entry: AudioAssetManifestEntry): void {
    this.entries.set(entry.id, entry);
  }

  public getAsset(id: string): AudioAssetManifestEntry | undefined {
    return this.entries.get(id);
  }

  public listAssets(): AudioAssetManifestEntry[] {
    return Array.from(this.entries.values());
  }

  public setCategoryVolumes(patch: Partial<AudioCategoryVolumes>): void {
    this.categoryVolumes = {
      ...this.categoryVolumes,
      ...patch,
    };
  }

  public getCategoryVolumes(): AudioCategoryVolumes {
    return { ...this.categoryVolumes };
  }

  /**
   * Computes final linear gain for a category respecting master volume, mute,
   * and cinematic isolation (silences gameplay ambience/weapons/foley while intro plays).
   */
  public getEffectiveGain(category: AudioCategory): number {
    if (this.muted) return 0;
    if (this.cinematicIsolated && category !== 'cinematic' && category !== 'ui') {
      return 0;
    }
    const catVol = this.categoryVolumes[category] ?? 0.8;
    return Math.max(0, Math.min(1, this.masterVolume * catVol));
  }

  public tryAcquireVoice(): boolean {
    if (this.activeVoices >= this.maxActiveVoices) {
      return false;
    }
    this.activeVoices++;
    return true;
  }

  public releaseVoice(): void {
    this.activeVoices = Math.max(0, this.activeVoices - 1);
  }

  public getActiveVoiceCount(): number {
    return this.activeVoices;
  }
}
