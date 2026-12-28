import { WeaponCategory } from '../../types/game';
import { GameEventBus, ReloadCancelReason, ReloadCueType } from '../events/gameEvents';
import { WeaponReloadStyle } from './fpHandRig';

export type { WeaponReloadStyle };

export type WeaponActionState =
  | 'ready'
  | 'aim'
  | 'fire'
  | 'reload'
  | 'equip'
  | 'unequip';

export type ReloadPhase =
  | 'none'
  | 'handling_start'
  | 'mag_detach'
  | 'mag_swap'
  | 'mag_insert'
  | 'action_confirm'
  | 'recover';

export interface WeaponActionVisualPose {
  state: WeaponActionState;
  reloadStyle: WeaponReloadStyle;
  reloadPhase: ReloadPhase;
  reloadProgress01: number;
  /** 0 = closed/forward, 1 = fully cycled rearward */
  boltCycle01: number;
  /** 0 = seated in magwell, 1 = fully detached/dropped (0 for tubular shotguns) */
  magDrop01: number;
  /** 0 = raised ready, 1 = stowed/lowered during equip/unequip */
  equipOffset01: number;
  /** 0..1 visual firing recoil impulse */
  recoilImpulse01: number;
  /** 0 = left hand on foregrip/handguard, 1 = left hand manipulating magazine/action */
  leftHandReloadBlend01: number;
  /** 0..1 right-hand tilt angle for reload presentation */
  reloadTilt01: number;
  /** 0 = closed, 1 = fully lifted hinged top feed cover (M240B belt reload) */
  feedCoverOpen01: number;
}

export interface ReloadTimingProfile {
  durationSec: number;
  cueTimes: Record<ReloadCueType, number>; // normalized 0..1
}

export function resolveReloadStyle(weaponId: string, category: WeaponCategory): WeaponReloadStyle {
  if (weaponId === 'm240b') return 'lmg_belt';
  if (weaponId === 'rpk' || category === 'lmg') return 'lmg_mag';
  if (weaponId === 'mossberg_500') return 'shotgun_pump';
  if (weaponId === 'benelli_m4' || category === 'shotgun') return 'shotgun_auto';
  if (weaponId === 'm40a5') return 'precision_bolt';
  if (weaponId === 'm110' || category === 'precision') return 'precision_dmr';
  if (category === 'handgun') return 'handgun';
  if (category === 'smg') return 'smg';
  return 'rifle';
}

const DEFAULT_RELOAD_PROFILES: Record<WeaponReloadStyle, ReloadTimingProfile> = {
  handgun: {
    durationSec: 1.50,
    cueTimes: {
      handling_start: 0.05,
      mag_detach: 0.22,
      mag_insert: 0.58,
      action_confirm: 0.82,
    },
  },
  smg: {
    durationSec: 1.72,
    cueTimes: {
      handling_start: 0.06,
      mag_detach: 0.25,
      mag_insert: 0.60,
      action_confirm: 0.84,
    },
  },
  rifle: {
    durationSec: 1.95,
    cueTimes: {
      handling_start: 0.06,
      mag_detach: 0.25,
      mag_insert: 0.62,
      action_confirm: 0.85,
    },
  },
  shotgun_pump: {
    durationSec: 2.25,
    cueTimes: {
      handling_start: 0.08,
      mag_detach: 0.28,
      mag_insert: 0.62,
      action_confirm: 0.86,
    },
  },
  shotgun_auto: {
    durationSec: 2.10,
    cueTimes: {
      handling_start: 0.08,
      mag_detach: 0.30,
      mag_insert: 0.65,
      action_confirm: 0.88,
    },
  },
  precision_bolt: {
    durationSec: 2.45,
    cueTimes: {
      handling_start: 0.07,
      mag_detach: 0.26,
      mag_insert: 0.62,
      action_confirm: 0.84,
    },
  },
  precision_dmr: {
    durationSec: 2.20,
    cueTimes: {
      handling_start: 0.07,
      mag_detach: 0.27,
      mag_insert: 0.64,
      action_confirm: 0.86,
    },
  },
  lmg_mag: {
    durationSec: 2.55,
    cueTimes: {
      handling_start: 0.06,
      mag_detach: 0.26,
      mag_insert: 0.62,
      action_confirm: 0.85,
    },
  },
  lmg_belt: {
    durationSec: 3.40,
    cueTimes: {
      handling_start: 0.08,
      mag_detach: 0.28,
      mag_insert: 0.62,
      action_confirm: 0.86,
    },
  },
};

export function getReloadTimingProfile(
  category: WeaponCategory,
  tactical = false,
  weaponId = ''
): ReloadTimingProfile {
  const style = resolveReloadStyle(weaponId, category);
  const base = DEFAULT_RELOAD_PROFILES[style] ?? DEFAULT_RELOAD_PROFILES.rifle;
  return {
    durationSec: tactical ? base.durationSec * 0.88 : base.durationSec,
    cueTimes: { ...base.cueTimes },
  };
}

/**
 * Authoritative deterministic state machine driving synchronized weapon & character
 * presentation for firing, cycling, aiming, equipping, and multi-phase reloads.
 * Ammo replenishment happens strictly through the completion callback at progress >= 1.0.
 */
export class WeaponActionStateMachine {
  private state: WeaponActionState = 'ready';
  private weaponId = 'm4a1';
  private category: WeaponCategory = 'rifle';
  private reloadStyle: WeaponReloadStyle = 'rifle';

  private fireTimer = 0;
  private fireDuration = 0.095;
  private boltCycle01 = 0;
  private recoilImpulse01 = 0;

  private reloadElapsed = 0;
  private reloadDuration = 1.95;
  private reloadProfile: ReloadTimingProfile = getReloadTimingProfile('rifle', false, 'm4a1');
  private firedCues = new Set<ReloadCueType>();
  private onReloadCompleteCallback: (() => { ammoAfter: number; reserveAfter: number }) | null = null;

  private equipElapsed = 0;
  private equipDuration = 0.34;
  private aiming = false;

  constructor(private readonly bus?: GameEventBus) {}

  public getState(): WeaponActionState {
    return this.state;
  }

  public isReloading(): boolean {
    return this.state === 'reload';
  }

  public isEquipping(): boolean {
    return this.state === 'equip' || this.state === 'unequip';
  }

  public canFire(): boolean {
    return this.state !== 'reload' && this.state !== 'equip' && this.state !== 'unequip';
  }

  public setAiming(aim: boolean): void {
    this.aiming = aim;
    if (this.state === 'ready' && aim) {
      this.state = 'aim';
    } else if (this.state === 'aim' && !aim) {
      this.state = 'ready';
    }
  }

  public equipWeapon(weaponId: string, category: WeaponCategory, instant = false): void {
    const prev = this.weaponId;
    if (this.state === 'reload') {
      this.cancelReload('weapon_switch');
    }
    this.weaponId = weaponId;
    this.category = category;
    this.reloadStyle = resolveReloadStyle(weaponId, category);
    this.boltCycle01 = 0;
    this.recoilImpulse01 = 0;
    this.fireTimer = 0;

    if (instant) {
      this.state = this.aiming ? 'aim' : 'ready';
      this.equipElapsed = this.equipDuration;
    } else {
      this.state = 'equip';
      this.equipElapsed = 0;
      this.equipDuration =
        category === 'handgun'
          ? 0.24
          : category === 'lmg'
            ? 0.52
            : category === 'precision'
              ? 0.44
              : 0.34;
    }

    this.bus?.emit('weapon_equipped', {
      weaponId,
      previousWeaponId: prev === weaponId ? null : prev,
      category,
    });
  }

  public triggerFire(cycleDurationSec = 0.095): boolean {
    if (!this.canFire()) return false;
    this.state = 'fire';
    this.fireDuration = Math.max(0.055, cycleDurationSec);
    this.fireTimer = this.fireDuration;
    this.boltCycle01 = 1.0;
    this.recoilImpulse01 = 1.0;
    return true;
  }

  public startReload(
    tactical: boolean,
    onComplete: () => { ammoAfter: number; reserveAfter: number }
  ): boolean {
    if (this.state === 'reload' || this.state === 'equip' || this.state === 'unequip') {
      return false;
    }
    this.reloadStyle = resolveReloadStyle(this.weaponId, this.category);
    this.reloadProfile = getReloadTimingProfile(this.category, tactical, this.weaponId);
    this.reloadDuration = this.reloadProfile.durationSec;
    this.reloadElapsed = 0;
    this.firedCues.clear();
    this.onReloadCompleteCallback = onComplete;
    this.state = 'reload';

    this.bus?.emit('reload_started', {
      weaponId: this.weaponId,
      category: this.category,
      durationSec: this.reloadDuration,
      tactical,
    });
    return true;
  }

  public cancelReload(reason: ReloadCancelReason): boolean {
    if (this.state !== 'reload') return false;
    this.state = this.aiming ? 'aim' : 'ready';
    this.reloadElapsed = 0;
    this.firedCues.clear();
    this.onReloadCompleteCallback = null;
    this.boltCycle01 = 0;

    this.bus?.emit('reload_cancelled', {
      weaponId: this.weaponId,
      reason,
    });
    return true;
  }

  public update(dt: number): WeaponActionVisualPose {
    const safeDt = Math.max(0, Math.min(0.25, dt));

    // Decay firing recoil smoothly
    this.recoilImpulse01 = Math.max(0, this.recoilImpulse01 - safeDt * 9.5);

    if (this.state === 'fire') {
      this.fireTimer = Math.max(0, this.fireTimer - safeDt);
      const frac = this.fireDuration > 0 ? this.fireTimer / this.fireDuration : 0;
      // Fast rear impulse + clean forward return of bolt/slide
      this.boltCycle01 = Math.sin(Math.min(1, frac) * Math.PI);
      if (this.fireTimer <= 0) {
        this.boltCycle01 = 0;
        this.state = this.aiming ? 'aim' : 'ready';
      }
    } else if (this.state === 'equip') {
      this.equipElapsed += safeDt;
      if (this.equipElapsed >= this.equipDuration) {
        this.equipElapsed = this.equipDuration;
        this.state = this.aiming ? 'aim' : 'ready';
      }
    } else if (this.state === 'reload') {
      this.reloadElapsed += safeDt;
      const p = Math.min(1, this.reloadElapsed / Math.max(0.1, this.reloadDuration));
      const cues: ReloadCueType[] = [
        'handling_start',
        'mag_detach',
        'mag_insert',
        'action_confirm',
      ];
      for (const cue of cues) {
        if (!this.firedCues.has(cue) && p >= this.reloadProfile.cueTimes[cue]) {
          this.firedCues.add(cue);
          this.bus?.emit('reload_cue', {
            weaponId: this.weaponId,
            category: this.category,
            cue,
            progress: p,
          });
        }
      }

      if (p >= 1) {
        const cb = this.onReloadCompleteCallback;
        this.onReloadCompleteCallback = null;
        this.state = this.aiming ? 'aim' : 'ready';
        this.reloadElapsed = 0;
        this.firedCues.clear();
        this.boltCycle01 = 0;
        const result = cb ? cb() : { ammoAfter: 0, reserveAfter: 0 };
        this.bus?.emit('reload_completed', {
          weaponId: this.weaponId,
          ammoAfter: result.ammoAfter,
          reserveAfter: result.reserveAfter,
        });
      }
    }

    return this.getVisualPose();
  }

  public getVisualPose(): WeaponActionVisualPose {
    let reloadProgress01 = 0;
    let reloadPhase: ReloadPhase = 'none';
    let magDrop01 = 0;
    let boltCycle01 = this.boltCycle01;
    let leftHandReloadBlend01 = 0;
    let reloadTilt01 = 0;
    let equipOffset01 = 0;
    let feedCoverOpen01 = 0;

    if (this.state === 'equip') {
      const t = Math.min(1, this.equipElapsed / Math.max(0.05, this.equipDuration));
      // Ease-out raise from stowed position
      equipOffset01 = (1 - t) * (1 - t);
    } else if (this.state === 'reload') {
      const p = Math.min(1, this.reloadElapsed / Math.max(0.1, this.reloadDuration));
      reloadProgress01 = p;
      const isTubularShotgun =
        this.reloadStyle === 'shotgun_pump' || this.reloadStyle === 'shotgun_auto';

      if (this.reloadStyle === 'lmg_belt') {
        // Belt-fed GPMG choreography (M240B):
        // 1. Lift hinged top feed cover (0.08 -> 0.22)
        // 2. Detach spent ammo box & clear belt (0.22 -> 0.40)
        // 3. Bring fresh 100/200-rd belt pouch up & drape linked brass across feed tray (0.40 -> 0.72)
        // 4. Close hinged top feed cover firmly (0.72 -> 0.84)
        // 5. Confirm action / cycle charging handle & return support hand (0.84 -> 1.0)
        if (p < 0.22) {
          reloadPhase = 'handling_start';
          const k = p / 0.22;
          reloadTilt01 = k * 0.78;
          leftHandReloadBlend01 = k;
          feedCoverOpen01 = Math.min(1, Math.max(0, (p - 0.08) / 0.14));
        } else if (p < 0.40) {
          reloadPhase = 'mag_detach';
          const k = (p - 0.22) / 0.18;
          reloadTilt01 = 0.78;
          leftHandReloadBlend01 = 1;
          feedCoverOpen01 = 1;
          magDrop01 = Math.min(1, k * 1.12);
        } else if (p < 0.56) {
          reloadPhase = 'mag_swap';
          reloadTilt01 = 0.78;
          leftHandReloadBlend01 = 1;
          feedCoverOpen01 = 1;
          magDrop01 = 1;
        } else if (p < 0.72) {
          reloadPhase = 'mag_insert';
          const k = (p - 0.56) / 0.16;
          reloadTilt01 = 0.78;
          leftHandReloadBlend01 = 1;
          feedCoverOpen01 = 1;
          magDrop01 = 1 - Math.min(1, k);
        } else if (p < 0.88) {
          reloadPhase = 'action_confirm';
          const k = (p - 0.72) / 0.16;
          feedCoverOpen01 = Math.max(0, 1 - k * 1.6);
          reloadTilt01 = (1 - k * 0.4) * 0.78;
          leftHandReloadBlend01 = 1 - k * 0.35;
          magDrop01 = 0;
          boltCycle01 = k > 0.45 ? Math.sin(((k - 0.45) / 0.55) * Math.PI) : 0;
        } else {
          reloadPhase = 'recover';
          const k = (p - 0.88) / 0.12;
          feedCoverOpen01 = 0;
          reloadTilt01 = (1 - k) * 0.46;
          leftHandReloadBlend01 = (1 - k) * 0.65;
          magDrop01 = 0;
          boltCycle01 = 0;
        }
      } else if (isTubularShotgun) {
        // Under-receiver tubular shotgun game choreography: no detachable box drop (magDrop01 stays 0),
        // rhythmic shell-feeding sweeps followed by final pump forend / auto-bolt cycle.
        magDrop01 = 0;
        if (p < 0.14) {
          reloadPhase = 'handling_start';
          const k = p / 0.14;
          reloadTilt01 = k * 1.15;
          leftHandReloadBlend01 = k;
        } else if (p < 0.76) {
          reloadPhase = p < 0.36 ? 'mag_detach' : p < 0.56 ? 'mag_swap' : 'mag_insert';
          const cycleWave = Math.sin(((p - 0.14) / 0.62) * Math.PI * 3);
          reloadTilt01 = 1.05 + cycleWave * 0.12;
          leftHandReloadBlend01 = 0.72 + Math.abs(cycleWave) * 0.28;
        } else if (p < 0.91) {
          reloadPhase = 'action_confirm';
          const k = (p - 0.76) / 0.15;
          reloadTilt01 = (1 - k * 0.5) * 1.05;
          leftHandReloadBlend01 = this.reloadStyle === 'shotgun_pump' ? (1 - k) * 0.3 : (1 - k) * 0.6;
          boltCycle01 = Math.sin(k * Math.PI);
        } else {
          reloadPhase = 'recover';
          const k = (p - 0.91) / 0.09;
          reloadTilt01 = (1 - k) * 0.52;
          leftHandReloadBlend01 = 0;
          boltCycle01 = 0;
        }
      } else {
        // Box/drum-magazine choreography tailored by weapon family (handgun / smg / rifle / precision / lmg_mag)
        const tiltScale =
          this.reloadStyle === 'handgun'
            ? 0.82
            : this.reloadStyle === 'precision_bolt'
              ? 1.12
              : this.reloadStyle === 'lmg_mag'
                ? 0.92
                : 1.0;

        if (p < 0.16) {
          reloadPhase = 'handling_start';
          const k = p / 0.16;
          reloadTilt01 = k * tiltScale;
          leftHandReloadBlend01 = k;
        } else if (p < 0.38) {
          reloadPhase = 'mag_detach';
          const k = (p - 0.16) / 0.22;
          reloadTilt01 = tiltScale;
          leftHandReloadBlend01 = 1;
          magDrop01 = Math.min(1, k * (this.reloadStyle === 'handgun' ? 1.25 : 1.1));
        } else if (p < 0.56) {
          reloadPhase = 'mag_swap';
          reloadTilt01 = tiltScale;
          leftHandReloadBlend01 = 1;
          magDrop01 = 1;
        } else if (p < 0.74) {
          reloadPhase = 'mag_insert';
          const k = (p - 0.56) / 0.18;
          reloadTilt01 = tiltScale;
          leftHandReloadBlend01 = 1;
          magDrop01 = 1 - Math.min(1, k);
        } else if (p < 0.90) {
          reloadPhase = 'action_confirm';
          const k = (p - 0.74) / 0.16;
          reloadTilt01 = (1 - k * 0.35) * tiltScale;
          leftHandReloadBlend01 =
            this.reloadStyle === 'precision_bolt' ? (1 - k) * 0.5 : 1 - k * 0.4;
          magDrop01 = 0;
          boltCycle01 = Math.sin(k * Math.PI);
        } else {
          reloadPhase = 'recover';
          const k = (p - 0.90) / 0.10;
          reloadTilt01 = (1 - k) * 0.65 * tiltScale;
          leftHandReloadBlend01 = (1 - k) * 0.6;
          magDrop01 = 0;
          boltCycle01 = 0;
        }
      }
    }

    return {
      state: this.state,
      reloadStyle: this.reloadStyle,
      reloadPhase,
      reloadProgress01,
      boltCycle01,
      magDrop01,
      equipOffset01,
      recoilImpulse01: this.recoilImpulse01,
      leftHandReloadBlend01,
      reloadTilt01,
      feedCoverOpen01,
    };
  }
}
