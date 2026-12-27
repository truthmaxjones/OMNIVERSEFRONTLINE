import { WeaponCategory } from '../../types/game';
import { GameEventBus, ReloadCancelReason, ReloadCueType } from '../events/gameEvents';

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
  reloadPhase: ReloadPhase;
  reloadProgress01: number;
  /** 0 = closed/forward, 1 = fully cycled rearward */
  boltCycle01: number;
  /** 0 = seated in magwell, 1 = fully detached/dropped */
  magDrop01: number;
  /** 0 = raised ready, 1 = stowed/lowered during equip/unequip */
  equipOffset01: number;
  /** 0..1 visual firing recoil impulse */
  recoilImpulse01: number;
  /** 0 = left hand on foregrip/handguard, 1 = left hand manipulating magazine/action */
  leftHandReloadBlend01: number;
  /** 0..1 right-hand tilt angle for reload presentation */
  reloadTilt01: number;
}

export interface ReloadTimingProfile {
  durationSec: number;
  cueTimes: Record<ReloadCueType, number>; // normalized 0..1
}

const DEFAULT_RELOAD_PROFILES: Record<WeaponCategory, ReloadTimingProfile> = {
  handgun: {
    durationSec: 1.55,
    cueTimes: {
      handling_start: 0.06,
      mag_detach: 0.24,
      mag_insert: 0.60,
      action_confirm: 0.84,
    },
  },
  smg: {
    durationSec: 1.75,
    cueTimes: {
      handling_start: 0.06,
      mag_detach: 0.26,
      mag_insert: 0.62,
      action_confirm: 0.85,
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
  shotgun: {
    durationSec: 2.15,
    cueTimes: {
      handling_start: 0.08,
      mag_detach: 0.32,
      mag_insert: 0.68,
      action_confirm: 0.88,
    },
  },
  precision: {
    durationSec: 2.35,
    cueTimes: {
      handling_start: 0.08,
      mag_detach: 0.28,
      mag_insert: 0.65,
      action_confirm: 0.87,
    },
  },
};

export function getReloadTimingProfile(category: WeaponCategory, tactical = false): ReloadTimingProfile {
  const base = DEFAULT_RELOAD_PROFILES[category] ?? DEFAULT_RELOAD_PROFILES.rifle;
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

  private fireTimer = 0;
  private fireDuration = 0.095;
  private boltCycle01 = 0;
  private recoilImpulse01 = 0;

  private reloadElapsed = 0;
  private reloadDuration = 1.95;
  private reloadProfile: ReloadTimingProfile = getReloadTimingProfile('rifle', false);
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
    this.boltCycle01 = 0;
    this.recoilImpulse01 = 0;
    this.fireTimer = 0;

    if (instant) {
      this.state = this.aiming ? 'aim' : 'ready';
      this.equipElapsed = this.equipDuration;
    } else {
      this.state = 'equip';
      this.equipElapsed = 0;
      this.equipDuration = category === 'handgun' ? 0.24 : category === 'precision' ? 0.44 : 0.34;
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
    this.reloadProfile = getReloadTimingProfile(this.category, tactical);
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

    if (this.state === 'equip') {
      const t = Math.min(1, this.equipElapsed / Math.max(0.05, this.equipDuration));
      // Ease-out raise from stowed position
      equipOffset01 = (1 - t) * (1 - t);
    } else if (this.state === 'reload') {
      const p = Math.min(1, this.reloadElapsed / Math.max(0.1, this.reloadDuration));
      reloadProgress01 = p;

      if (p < 0.16) {
        reloadPhase = 'handling_start';
        const k = p / 0.16;
        reloadTilt01 = k;
        leftHandReloadBlend01 = k;
      } else if (p < 0.38) {
        reloadPhase = 'mag_detach';
        const k = (p - 0.16) / 0.22;
        reloadTilt01 = 1;
        leftHandReloadBlend01 = 1;
        magDrop01 = Math.min(1, k * 1.1);
      } else if (p < 0.56) {
        reloadPhase = 'mag_swap';
        reloadTilt01 = 1;
        leftHandReloadBlend01 = 1;
        magDrop01 = 1;
      } else if (p < 0.74) {
        reloadPhase = 'mag_insert';
        const k = (p - 0.56) / 0.18;
        reloadTilt01 = 1;
        leftHandReloadBlend01 = 1;
        magDrop01 = 1 - Math.min(1, k);
      } else if (p < 0.90) {
        reloadPhase = 'action_confirm';
        const k = (p - 0.74) / 0.16;
        reloadTilt01 = 1 - k * 0.35;
        leftHandReloadBlend01 = 1 - k * 0.4;
        magDrop01 = 0;
        // Synchronized charging handle / bolt / slide cycle pulse
        boltCycle01 = Math.sin(k * Math.PI);
      } else {
        reloadPhase = 'recover';
        const k = (p - 0.90) / 0.10;
        reloadTilt01 = (1 - k) * 0.65;
        leftHandReloadBlend01 = (1 - k) * 0.6;
        magDrop01 = 0;
        boltCycle01 = 0;
      }
    }

    return {
      state: this.state,
      reloadPhase,
      reloadProgress01,
      boltCycle01,
      magDrop01,
      equipOffset01,
      recoilImpulse01: this.recoilImpulse01,
      leftHandReloadBlend01,
      reloadTilt01,
    };
  }
}
