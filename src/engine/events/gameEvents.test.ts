import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GameEventBus } from './gameEvents.ts';

describe('GameEventBus', () => {
  it('delivers typed payloads in deterministic FIFO order', () => {
    const bus = new GameEventBus({ recordHistory: true });
    const received: string[] = [];

    bus.on('weapon_fired', (e) => received.push(`fire:${e.weaponId}:${e.ammoAfter}`));
    bus.on('footstep', (e) => received.push(`step:${e.surface}`));

    bus.emit('weapon_fired', {
      weaponId: 'm4a1',
      category: 'rifle',
      suppressed: false,
      fireMode: 'semi',
      isIndoor: false,
      ammoAfter: 29,
      position: [0, 1.5, 0],
    });
    bus.emit('footstep', {
      surface: 'soil',
      intensity: 0.7,
      isIndoor: false,
      position: [1, 0, 1],
    });

    assert.deepEqual(received, ['fire:m4a1:29', 'step:soil']);
    assert.equal(bus.getHistory().length, 2);
  });

  it('supports unsubscribing safely inside a callback without skipping other listeners', () => {
    const bus = new GameEventBus();
    const calls: string[] = [];

    const unsubA = bus.on('posture_changed', () => {
      calls.push('A');
      unsubA();
    });
    bus.on('posture_changed', () => {
      calls.push('B');
    });

    bus.emit('posture_changed', { from: 'standing', to: 'crouching' });
    bus.emit('posture_changed', { from: 'crouching', to: 'prone' });

    assert.deepEqual(calls, ['A', 'B', 'B']);
    assert.equal(bus.listenerCount('posture_changed'), 1);
  });
});
