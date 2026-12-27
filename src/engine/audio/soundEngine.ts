import { CaliberFamilyId, SurfaceMaterialType } from '../../types/game';

/**
 * 100% procedural Web Audio API sound engine for OmniVerse: FRONTLINE.
 * Zero external audio assets; safe against autoplay blocks and mute state.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.75;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      // Generate reusable 1s white noise buffer
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < sr; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setConfig(muted: boolean, volume: number): void {
    this.muted = muted;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  playWeaponFire(caliber: CaliberFamilyId, suppressed: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const pitchJitter = 0.93 + Math.random() * 0.14;
    const master = ctx.createGain();
    master.gain.setValueAtTime(this.volume * (suppressed ? 0.28 : 0.52), now);
    master.connect(ctx.destination);

    // Punch oscillator
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    const baseFreq =
      caliber === 'scatter_12s'
        ? 95
        : caliber === 'match_30m' || caliber === 'heavy_76h'
          ? 120
          : caliber === 'tactical_55t'
            ? 155
            : 195;

    osc.type = suppressed ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(baseFreq * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (suppressed ? 0.08 : 0.16));

    oscGain.gain.setValueAtTime(suppressed ? 0.4 : 0.85, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (suppressed ? 0.09 : 0.19));

    osc.connect(oscGain);
    oscGain.connect(master);
    osc.start(now);
    osc.stop(now + 0.2);

    // Filtered crack noise
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(suppressed ? 1600 * pitchJitter : 920 * pitchJitter, now);
    filter.Q.setValueAtTime(suppressed ? 1.8 : 0.7, now);

    const nGain = ctx.createGain();
    const dur = caliber === 'scatter_12s' ? 0.28 : suppressed ? 0.09 : 0.18;
    nGain.gain.setValueAtTime(0.95, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(master);
    noise.start(now);
    noise.stop(now + dur + 0.02);
  }

  playImpact(material: SurfaceMaterialType, distanceM: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const atten = Math.max(0.12, 1 / (1 + distanceM * 0.035));
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.volume * 0.45 * atten, now);
    gain.connect(ctx.destination);

    if (material === 'metal') {
      // Crisp AR500 steel ping
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc.type = 'triangle';
      osc2.type = 'sine';
      const f = 1420 + Math.random() * 240;
      osc.frequency.setValueAtTime(f, now);
      osc2.frequency.setValueAtTime(f * 1.49, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.7, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(g);
      osc2.connect(g);
      g.connect(gain);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.38);
      osc2.stop(now + 0.38);
      return;
    }

    if (material === 'glass') {
      // High crystalline shatter burst
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3400, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.85, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      noise.connect(hp);
      hp.connect(g);
      g.connect(gain);
      noise.start(now);
      noise.stop(now + 0.24);
      return;
    }

    // Thud / chip / splash noise
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = material === 'water' || material === 'mud' ? 'bandpass' : 'lowpass';
    const freqMap: Record<SurfaceMaterialType, number> = {
      soil: 420,
      mud: 650,
      grass: 500,
      gravel: 1400,
      rock: 1850,
      concrete: 1600,
      asphalt: 1300,
      wood: 760,
      drywall: 920,
      brick: 1500,
      glass: 3500,
      metal: 2200,
      water: 950,
    };
    filter.frequency.setValueAtTime(freqMap[material] * (0.9 + Math.random() * 0.2), now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.75, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (material === 'water' ? 0.26 : 0.11));
    noise.connect(filter);
    filter.connect(g);
    g.connect(gain);
    noise.start(now);
    noise.stop(now + 0.28);
  }

  playFootstep(surface: SurfaceMaterialType, sprinting: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq =
      surface === 'water'
        ? 850
        : surface === 'gravel'
          ? 1650
          : surface === 'asphalt' || surface === 'concrete'
            ? 620
            : surface === 'metal'
              ? 1250
              : 380;
    filter.frequency.setValueAtTime(baseFreq * (0.88 + Math.random() * 0.24), now);
    filter.Q.setValueAtTime(surface === 'water' ? 1.1 : 1.8, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(this.volume * (sprinting ? 0.16 : 0.09), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'water' ? 0.18 : 0.07));

    noise.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.2);
  }

  playMechanicalClick(pitchHz = 780): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitchHz, now);
    osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.45, now + 0.045);
    g.gain.setValueAtTime(this.volume * 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playObjectiveComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      g.gain.setValueAtTime(this.volume * 0.16, now + idx * 0.085);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.24);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.26);
    });
  }
}

export const soundEngine = new SoundEngine();
