import {
  AudioCategoryVolumes,
  CaliberFamilyId,
  SurfaceMaterialType,
  WeaponCategory,
  WeatherCondition,
} from '../../types/game';
import { GameEventBus, ReloadCueType } from '../events/gameEvents';
import {
  AudioCategory,
  AudioMixController,
  DEFAULT_AUDIO_CATEGORY_VOLUMES,
} from './audioRegistry';

interface PerWeaponAcousticProfile {
  crackHz: number;
  bodyHz: number;
  mechHz: number;
  decaySec: number;
  punchGain: number;
  tailSend: number;
}

const PER_WEAPON_PROFILES: Record<string, PerWeaponAcousticProfile> = {
  sig_m17: { crackHz: 2150, bodyHz: 245, mechHz: 1120, decaySec: 0.14, punchGain: 0.65, tailSend: 0.25 },
  glock_19: { crackHz: 2300, bodyHz: 265, mechHz: 1280, decaySec: 0.13, punchGain: 0.62, tailSend: 0.23 },
  beretta_m9: { crackHz: 1980, bodyHz: 230, mechHz: 980, decaySec: 0.15, punchGain: 0.68, tailSend: 0.26 },
  hk_mp5a3: { crackHz: 1850, bodyHz: 220, mechHz: 1050, decaySec: 0.15, punchGain: 0.66, tailSend: 0.28 },
  hk_mp7a2: { crackHz: 2650, bodyHz: 310, mechHz: 1480, decaySec: 0.12, punchGain: 0.60, tailSend: 0.24 },
  ump45: { crackHz: 1450, bodyHz: 165, mechHz: 840, decaySec: 0.18, punchGain: 0.78, tailSend: 0.32 },
  m4a1: { crackHz: 1920, bodyHz: 195, mechHz: 960, decaySec: 0.22, punchGain: 0.88, tailSend: 0.44 },
  hk416a5: { crackHz: 2040, bodyHz: 205, mechHz: 1040, decaySec: 0.21, punchGain: 0.86, tailSend: 0.42 },
  ak12: { crackHz: 1680, bodyHz: 175, mechHz: 860, decaySec: 0.24, punchGain: 0.90, tailSend: 0.46 },
  fn_scar_h: { crackHz: 1380, bodyHz: 135, mechHz: 780, decaySec: 0.29, punchGain: 1.02, tailSend: 0.56 },
  m27_iar: { crackHz: 1840, bodyHz: 188, mechHz: 920, decaySec: 0.23, punchGain: 0.90, tailSend: 0.46 },
  mossberg_500: { crackHz: 1120, bodyHz: 96, mechHz: 560, decaySec: 0.34, punchGain: 1.12, tailSend: 0.62 },
  benelli_m4: { crackHz: 1220, bodyHz: 108, mechHz: 680, decaySec: 0.31, punchGain: 1.08, tailSend: 0.58 },
  m110: { crackHz: 1420, bodyHz: 132, mechHz: 810, decaySec: 0.30, punchGain: 1.04, tailSend: 0.58 },
  m40a5: { crackHz: 1280, bodyHz: 118, mechHz: 740, decaySec: 0.36, punchGain: 1.10, tailSend: 0.66 },
};

/**
 * Spatial & Multi-Layered Web Audio Engine for OmniVerse: FRONTLINE.
 * - Subscribes cleanly to GameEventBus (single authoritative event source, zero duplicate triggers)
 * - Uses cached offline-synthesized PCM AudioBuffers + Stereo ConvolverNode IR reverb (outdoor vs indoor)
 * - Supports distinct acoustic identities across all 15 weapons, 13 footstep/impact surfaces,
 *   multi-stage non-instructional reload cues, and continuous crossfaded Appalachian ambience
 * - Enforces mobile-safe voice cap (16 voices) and strict cinematic audio isolation during intro playback
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private categoryGains: Partial<Record<AudioCategory, GainNode>> = {};
  private outdoorReverb: ConvolverNode | null = null;
  private indoorReverb: ConvolverNode | null = null;
  private outdoorSend: GainNode | null = null;
  private indoorSend: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private waterSource: AudioBufferSourceNode | null = null;
  private waterGain: GainNode | null = null;

  public readonly mix = new AudioMixController(16);
  private busUnsubscribers: Array<() => void> = [];
  private currentIndoor = false;
  private currentWeather: WeatherCondition = 'clear';
  private currentWaterProx = 0;
  private currentWindSpeed = 3.5;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);

      // Category mix buses
      const cats: AudioCategory[] = ['weapons', 'foley', 'ambience', 'ui', 'cinematic'];
      for (const c of cats) {
        const g = this.ctx.createGain();
        g.connect(this.masterGain);
        this.categoryGains[c] = g;
      }

      // Stereo convolution impulse responses (Outdoor valley reflection + Indoor concrete room)
      this.outdoorReverb = this.ctx.createConvolver();
      this.outdoorReverb.buffer = this.buildImpulseResponse(this.ctx, 1.35, 2.8, false);
      this.outdoorSend = this.ctx.createGain();
      this.outdoorSend.gain.value = 0.42;
      this.outdoorSend.connect(this.outdoorReverb);
      this.outdoorReverb.connect(this.categoryGains.weapons!);

      this.indoorReverb = this.ctx.createConvolver();
      this.indoorReverb.buffer = this.buildImpulseResponse(this.ctx, 0.58, 3.6, true);
      this.indoorSend = this.ctx.createGain();
      this.indoorSend.gain.value = 0.58;
      this.indoorSend.connect(this.indoorReverb);
      this.indoorReverb.connect(this.categoryGains.weapons!);

      this.noiseBuffer = this.buildNoiseBuffer(this.ctx, 3.0);
      this.initAmbientLoops();
      this.syncMixGains();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public attachEventBus(bus: GameEventBus): void {
    this.detachEventBus();
    this.busUnsubscribers.push(
      bus.on('weapon_fired', (e) => {
        this.playWeaponShot(e.weaponId, e.category, e.suppressed, e.isIndoor);
      }),
      bus.on('reload_cue', (e) => {
        this.playReloadCue(e.cue, e.category);
      }),
      bus.on('weapon_equipped', () => {
        this.playEquipRustle();
      }),
      bus.on('footstep', (e) => {
        this.playFootstep(e.surface, e.intensity, e.isIndoor);
      }),
      bus.on('impact_recorded', (e) => {
        this.playImpact(e.surface, e.distanceM);
      }),
      bus.on('environment_entered', (e) => {
        this.updateEnvironmentAmbience(
          e.zone === 'indoor',
          e.weather,
          e.waterProximity01,
          e.windSpeed
        );
      })
    );
  }

  public detachEventBus(): void {
    for (const unsub of this.busUnsubscribers) {
      unsub();
    }
    this.busUnsubscribers = [];
  }

  public setVolume(volume: number, muted: boolean, categories?: Partial<AudioCategoryVolumes>): void {
    this.mix.masterVolume = Math.max(0, Math.min(1, volume));
    this.mix.muted = muted;
    if (categories) {
      this.mix.setCategoryVolumes(categories);
    }
    this.syncMixGains();
  }

  public setConfig(muted: boolean, masterVolume: number, categories?: Partial<AudioCategoryVolumes>): void {
    this.setVolume(masterVolume, muted, categories);
  }

  public setCinematicIsolation(active: boolean): void {
    this.mix.cinematicIsolated = active;
    this.syncMixGains();
  }

  private syncMixGains(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.mix.muted ? 0 : 1, t, 0.03);
    const cats: AudioCategory[] = ['weapons', 'foley', 'ambience', 'ui', 'cinematic'];
    for (const c of cats) {
      const node = this.categoryGains[c];
      if (!node) continue;
      node.gain.setTargetAtTime(this.mix.getEffectiveGain(c), t, 0.04);
    }
    this.refreshAmbientLevels();
  }

  private buildNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return buffer;
  }

  private buildImpulseResponse(
    ctx: AudioContext,
    durationSec: number,
    decay: number,
    isIndoor: boolean
  ): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        // Outdoor mountain tail rolls off highs faster over distance; indoor retains slapback crispness
        lp = lp * (isIndoor ? 0.55 : 0.78) + white * (isIndoor ? 0.45 : 0.22);
        const earlyTap = isIndoor && i < ctx.sampleRate * 0.04 && i % 380 < 8 ? 0.7 : 0;
        out[i] = (lp + earlyTap * white) * env;
      }
    }
    return buf;
  }

  private initAmbientLoops(): void {
    if (!this.ctx || !this.noiseBuffer || !this.categoryGains.ambience) return;

    // 1. Appalachian Ridge Wind Bed
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 320;
    windFilter.Q.value = 1.6;
    const windGain = this.ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.categoryGains.ambience);
    windSrc.start();
    this.windSource = windSrc;
    this.windFilter = windFilter;
    this.windGain = windGain;

    // 2. Rain Shower Bed
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1950;
    rainFilter.Q.value = 0.65;
    const rainGain = this.ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(this.categoryGains.ambience);
    rainSrc.start();
    this.rainSource = rainSrc;
    this.rainGain = rainGain;

    // 3. Stream / Pond Water Proximity Bed
    const waterSrc = this.ctx.createBufferSource();
    waterSrc.buffer = this.noiseBuffer;
    waterSrc.loop = true;
    const waterFilter = this.ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 920;
    waterFilter.Q.value = 1.1;
    const waterGain = this.ctx.createGain();
    waterGain.gain.value = 0;
    waterSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(this.categoryGains.ambience);
    waterSrc.start();
    this.waterSource = waterSrc;
    this.waterGain = waterGain;
  }

  public updateEnvironmentAmbience(
    isIndoor: boolean,
    weather: WeatherCondition,
    waterProximity01: number,
    windSpeed: number
  ): void {
    this.currentIndoor = isIndoor;
    this.currentWeather = weather;
    this.currentWaterProx = Math.max(0, Math.min(1, waterProximity01));
    this.currentWindSpeed = Math.max(0, windSpeed);
    this.refreshAmbientLevels();
  }

  private refreshAmbientLevels(): void {
    if (!this.ctx || !this.windGain || !this.windFilter || !this.rainGain || !this.waterGain) return;
    const t = this.ctx.currentTime;
    const indoorAtten = this.currentIndoor ? 0.24 : 1.0;

    const windNorm = Math.min(1, this.currentWindSpeed / 14);
    const windLevel = (0.045 + windNorm * 0.14) * indoorAtten;
    this.windGain.gain.setTargetAtTime(windLevel, t, 0.35);
    this.windFilter.frequency.setTargetAtTime(
      this.currentIndoor ? 185 : 260 + windNorm * 320,
      t,
      0.35
    );

    const rainTarget = this.currentWeather === 'rain' ? 0.18 * indoorAtten : 0;
    this.rainGain.gain.setTargetAtTime(rainTarget, t, 0.4);

    const waterTarget = this.currentWaterProx * 0.16 * indoorAtten;
    this.waterGain.gain.setTargetAtTime(waterTarget, t, 0.25);
  }

  private withVoiceBudget(durationSec: number, fn: () => void): void {
    if (!this.ctx || this.mix.muted) return;
    if (!this.mix.tryAcquireVoice()) return;
    try {
      fn();
    } finally {
      window.setTimeout(() => {
        this.mix.releaseVoice();
      }, Math.max(40, Math.ceil(durationSec * 1000) + 40));
    }
  }

  /**
   * Multi-layered per-weapon shot synthesis:
   * Layer 1: Supersonic crack / muzzle transient
   * Layer 2: Low-frequency chest punch thump
   * Layer 3: Metallic bolt/slide mechanical cycle snap
   * Layer 4: Stereo outdoor mountain valley OR indoor room convolution reverb send
   */
  public playWeaponShot(
    weaponId: string,
    _category: WeaponCategory,
    suppressed: boolean,
    isIndoor = false
  ): void {
    this.unlock();
    if (!this.ctx || !this.noiseBuffer || !this.categoryGains.weapons) return;
    if (this.mix.getEffectiveGain('weapons') <= 0.001) return;

    const profile = PER_WEAPON_PROFILES[weaponId] ?? PER_WEAPON_PROFILES.m4a1;
    const t = this.ctx.currentTime;
    const pitchJitter = 0.96 + Math.random() * 0.08;
    const decay = suppressed ? profile.decaySec * 0.42 : profile.decaySec;

    this.withVoiceBudget(decay + 0.12, () => {
      const ctx = this.ctx!;
      const busOut = this.categoryGains.weapons!;

      // Layer 1: Filtered noise transient crack
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const crackFilter = ctx.createBiquadFilter();
      crackFilter.type = suppressed ? 'bandpass' : 'highpass';
      crackFilter.frequency.setValueAtTime(
        (suppressed ? profile.crackHz * 0.52 : profile.crackHz) * pitchJitter,
        t
      );
      crackFilter.Q.value = suppressed ? 1.8 : 0.7;

      const crackGain = ctx.createGain();
      const peak = (suppressed ? 0.24 : 0.62) * profile.punchGain;
      crackGain.gain.setValueAtTime(peak, t);
      crackGain.gain.exponentialRampToValueAtTime(0.001, t + decay);

      noise.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(busOut);

      // Route tail send to outdoor mountain reflection or indoor room IR
      const tailNode = isIndoor ? this.indoorSend : this.outdoorSend;
      if (tailNode && !suppressed) {
        const sendGain = ctx.createGain();
        sendGain.gain.value = profile.tailSend * (isIndoor ? 1.25 : 0.9);
        crackGain.connect(sendGain);
        sendGain.connect(tailNode);
      }
      noise.start(t);
      noise.stop(t + decay + 0.03);

      // Layer 2: Sub-bass chest punch oscillator sweep
      const punchOsc = ctx.createOscillator();
      punchOsc.type = 'triangle';
      punchOsc.frequency.setValueAtTime(
        (suppressed ? profile.bodyHz * 0.72 : profile.bodyHz) * pitchJitter,
        t
      );
      punchOsc.frequency.exponentialRampToValueAtTime(34, t + (suppressed ? 0.055 : 0.11));

      const punchGain = ctx.createGain();
      punchGain.gain.setValueAtTime((suppressed ? 0.16 : 0.52) * profile.punchGain, t);
      punchGain.gain.exponentialRampToValueAtTime(0.001, t + (suppressed ? 0.065 : 0.13));

      punchOsc.connect(punchGain);
      punchGain.connect(busOut);
      punchOsc.start(t);
      punchOsc.stop(t + 0.15);

      // Layer 3: Crisp mechanical bolt / slide cycling metallic clack (delayed ~22ms)
      const mechTime = t + 0.022;
      const mechOsc = ctx.createOscillator();
      mechOsc.type = 'square';
      mechOsc.frequency.setValueAtTime(profile.mechHz * pitchJitter, mechTime);
      mechOsc.frequency.exponentialRampToValueAtTime(profile.mechHz * 0.45, mechTime + 0.035);
      const mechFilter = ctx.createBiquadFilter();
      mechFilter.type = 'bandpass';
      mechFilter.frequency.value = profile.mechHz * 1.3;
      const mechGain = ctx.createGain();
      mechGain.gain.setValueAtTime(suppressed ? 0.14 : 0.11, mechTime);
      mechGain.gain.exponentialRampToValueAtTime(0.001, mechTime + 0.042);

      mechOsc.connect(mechFilter);
      mechFilter.connect(mechGain);
      mechGain.connect(busOut);
      mechOsc.start(mechTime);
      mechOsc.stop(mechTime + 0.05);
    });
  }

  /**
   * Backwards-compatible helper called from older Gunsmith test buttons.
   */
  public playShot(caliber: CaliberFamilyId, suppressed: boolean): void {
    const idMap: Record<CaliberFamilyId, string> = {
      pulse_9x: 'sig_m17',
      velocity_45c: 'ump45',
      compact_46p: 'hk_mp7a2',
      tactical_55t: 'm4a1',
      heavy_76h: 'fn_scar_h',
      scatter_12s: 'mossberg_500',
      match_30m: 'm40a5',
    };
    this.playWeaponShot(idMap[caliber] ?? 'm4a1', 'rifle', suppressed, this.currentIndoor);
  }

  public playWeaponFire(caliber: CaliberFamilyId, suppressed: boolean): void {
    this.playShot(caliber, suppressed);
  }

  public playObjectiveComplete(): void {
    this.unlock();
    if (!this.ctx || !this.categoryGains.ui) return;
    if (this.mix.getEffectiveGain('ui') <= 0.001) return;
    const t = this.ctx.currentTime;
    this.withVoiceBudget(0.32, () => {
      const ctx = this.ctx!;
      const out = this.categoryGains.ui!;
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t + idx * 0.065);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.11, t + idx * 0.065);
        g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.065 + 0.16);
        osc.connect(g);
        g.connect(out);
        osc.start(t + idx * 0.065);
        osc.stop(t + idx * 0.065 + 0.18);
      });
    });
  }

  /**
   * Non-instructional reload & weapon handling cue synthesis synchronized to timeline events.
   */
  public playReloadCue(cue: ReloadCueType, category: WeaponCategory): void {
    this.unlock();
    if (!this.ctx || !this.noiseBuffer || !this.categoryGains.foley) return;
    if (this.mix.getEffectiveGain('foley') <= 0.001) return;

    const pitchScale = category === 'handgun' ? 1.25 : category === 'precision' ? 0.82 : 1.0;
    const t = this.ctx.currentTime;

    this.withVoiceBudget(0.18, () => {
      const ctx = this.ctx!;
      const out = this.categoryGains.foley!;

      if (cue === 'handling_start') {
        // Soft nylon/glove weapon shift rustle
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = 640 * pitchScale;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.08, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        src.connect(flt);
        flt.connect(g);
        g.connect(out);
        src.start(t);
        src.stop(t + 0.1);
      } else if (cue === 'mag_detach') {
        // Metallic catch click + slide-out friction
        this.scheduleMetallicTap(ctx, out, t, 880 * pitchScale, 0.14, 0.045);
        this.scheduleMetallicTap(ctx, out, t + 0.04, 520 * pitchScale, 0.10, 0.06);
      } else if (cue === 'mag_insert') {
        // Firm polymer/steel seating thud + positive latch lock
        this.scheduleMetallicTap(ctx, out, t, 410 * pitchScale, 0.18, 0.055);
        this.scheduleMetallicTap(ctx, out, t + 0.045, 1180 * pitchScale, 0.16, 0.04);
      } else if (cue === 'action_confirm') {
        // Crisp two-step metallic slide/bolt return snap
        this.scheduleMetallicTap(ctx, out, t, 1020 * pitchScale, 0.15, 0.05);
        this.scheduleMetallicTap(ctx, out, t + 0.075, 1480 * pitchScale, 0.20, 0.06);
      }
    });
  }

  private scheduleMetallicTap(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    freq: number,
    gainVal: number,
    dur: number
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.42, startTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.01);
  }

  public playEquipRustle(): void {
    this.unlock();
    if (!this.ctx || !this.noiseBuffer || !this.categoryGains.foley) return;
    if (this.mix.getEffectiveGain('foley') <= 0.001) return;
    const t = this.ctx.currentTime;
    this.withVoiceBudget(0.18, () => {
      const ctx = this.ctx!;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(520, t);
      flt.frequency.exponentialRampToValueAtTime(980, t + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.categoryGains.foley!);
      src.start(t);
      src.stop(t + 0.16);
    });
  }

  public playFootstep(surface: SurfaceMaterialType, intensity = 0.65, isIndoor = false): void {
    this.unlock();
    if (!this.ctx || !this.noiseBuffer || !this.categoryGains.foley) return;
    if (this.mix.getEffectiveGain('foley') <= 0.001) return;

    const t = this.ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;

    const freqMap: Record<SurfaceMaterialType, number> = {
      soil: 460,
      mud: 310,
      grass: 680,
      gravel: 1680,
      rock: 1120,
      concrete: 920,
      asphalt: 980,
      wood: 520,
      drywall: 640,
      brick: 1050,
      glass: 2400,
      metal: 1850,
      water: 760,
    };

    const dur = surface === 'water' || surface === 'mud' ? 0.14 : surface === 'gravel' ? 0.11 : 0.075;
    this.withVoiceBudget(dur + 0.05, () => {
      const ctx = this.ctx!;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = (freqMap[surface] ?? 700) * jitter;
      filter.Q.value = surface === 'metal' || surface === 'glass' ? 3.2 : 1.3;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.18 * intensity * (isIndoor ? 1.15 : 1.0), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.categoryGains.foley!);
      src.start(t);
      src.stop(t + dur + 0.02);
    });
  }

  public playImpact(surface: SurfaceMaterialType, distanceM = 20): void {
    this.unlock();
    if (!this.ctx || !this.noiseBuffer || !this.categoryGains.weapons) return;
    if (this.mix.getEffectiveGain('weapons') <= 0.001) return;

    const delay = Math.min(0.28, Math.max(0, distanceM / 340));
    const atten = Math.max(0.18, 1 - distanceM / 180);
    const t = this.ctx.currentTime + delay;

    this.withVoiceBudget(delay + 0.25, () => {
      const ctx = this.ctx!;
      const out = this.categoryGains.weapons!;

      if (surface === 'metal') {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1420 + Math.random() * 240, t);
        osc.frequency.exponentialRampToValueAtTime(640, t + 0.28);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.28 * atten, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 0.32);
        return;
      }

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value =
        surface === 'glass'
          ? 3400
          : surface === 'water'
            ? 940
            : surface === 'wood'
              ? 680
              : surface === 'rock' || surface === 'concrete' || surface === 'brick'
                ? 1750
                : 520;
      filter.Q.value = surface === 'glass' ? 2.4 : 1.0;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24 * atten, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (surface === 'water' ? 0.22 : 0.12));

      src.connect(filter);
      filter.connect(g);
      g.connect(out);
      src.start(t);
      src.stop(t + 0.24);
    });
  }

  public playMechanicalClick(pitchHz = 900): void {
    this.unlock();
    if (!this.ctx || !this.categoryGains.ui) return;
    if (this.mix.getEffectiveGain('ui') <= 0.001) return;
    const t = this.ctx.currentTime;
    this.withVoiceBudget(0.06, () => {
      const ctx = this.ctx!;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(pitchHz, t);
      osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.45, t + 0.036);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
      osc.connect(g);
      g.connect(this.categoryGains.ui!);
      osc.start(t);
      osc.stop(t + 0.05);
    });
  }

  public dispose(): void {
    this.detachEventBus();
    try {
      this.windSource?.stop();
      this.rainSource?.stop();
      this.waterSource?.stop();
    } catch {
      // Ignore already stopped sources
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const soundEngine = new SoundEngine();
export { DEFAULT_AUDIO_CATEGORY_VOLUMES };
