import {
  FireMode,
  PostureState,
  SurfaceMaterialType,
  WeaponCategory,
  WeatherCondition,
} from '../../types/game';

export type ReloadCueType =
  | 'handling_start'
  | 'mag_detach'
  | 'mag_insert'
  | 'action_confirm';

export type ReloadCancelReason =
  | 'weapon_switch'
  | 'mode_change'
  | 'manual_cancel';

export interface GameEventMap {
  weapon_fired: {
    weaponId: string;
    category: WeaponCategory;
    suppressed: boolean;
    fireMode: FireMode;
    isIndoor: boolean;
    ammoAfter: number;
    position: [number, number, number];
  };
  reload_started: {
    weaponId: string;
    category: WeaponCategory;
    durationSec: number;
    tactical: boolean;
  };
  reload_cue: {
    weaponId: string;
    category: WeaponCategory;
    cue: ReloadCueType;
    progress: number;
  };
  reload_completed: {
    weaponId: string;
    ammoAfter: number;
    reserveAfter: number;
  };
  reload_cancelled: {
    weaponId: string;
    reason: ReloadCancelReason;
  };
  weapon_equipped: {
    weaponId: string;
    previousWeaponId: string | null;
    category: WeaponCategory;
  };
  movement_started: {
    posture: PostureState;
    speedMps: number;
  };
  movement_stopped: {
    posture: PostureState;
  };
  footstep: {
    surface: SurfaceMaterialType;
    intensity: number;
    isIndoor: boolean;
    position: [number, number, number];
  };
  posture_changed: {
    from: PostureState;
    to: PostureState;
  };
  environment_entered: {
    zone: 'outdoor' | 'indoor';
    weather: WeatherCondition;
    waterProximity01: number;
    windSpeed: number;
  };
  impact_recorded: {
    surface: SurfaceMaterialType;
    distanceM: number;
    position: [number, number, number];
    hitTarget: boolean;
  };
}

export type GameEventName = keyof GameEventMap;
export type GameEventHandler<K extends GameEventName> = (payload: GameEventMap[K]) => void;

/**
 * Synchronous, deterministic event bus connecting authoritative gameplay state
 * to character animation, weapon presentation, VFX, audio, and HUD feedback.
 */
export class GameEventBus {
  private listeners = new Map<GameEventName, Set<GameEventHandler<GameEventName>>>();
  private history: Array<{ type: GameEventName; payload: GameEventMap[GameEventName] }> = [];
  private recordHistory: boolean;

  constructor(options?: { recordHistory?: boolean }) {
    this.recordHistory = options?.recordHistory ?? false;
  }

  public on<K extends GameEventName>(event: K, handler: GameEventHandler<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as GameEventHandler<GameEventName>);
    return () => {
      this.off(event, handler);
    };
  }

  public off<K extends GameEventName>(event: K, handler: GameEventHandler<K>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as GameEventHandler<GameEventName>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  public emit<K extends GameEventName>(event: K, payload: GameEventMap[K]): void {
    if (this.recordHistory) {
      this.history.push({ type: event, payload });
      if (this.history.length > 256) {
        this.history.shift();
      }
    }
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    // Snapshot to protect against listeners unsubscribing during emit
    const snapshot = Array.from(set);
    for (const fn of snapshot) {
      fn(payload);
    }
  }

  public clear(): void {
    this.listeners.clear();
    this.history = [];
  }

  public getHistory(): ReadonlyArray<{ type: GameEventName; payload: GameEventMap[GameEventName] }> {
    return this.history;
  }

  public listenerCount(event?: GameEventName): number {
    if (event) {
      return this.listeners.get(event)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.listeners.values()) {
      total += set.size;
    }
    return total;
  }
}
