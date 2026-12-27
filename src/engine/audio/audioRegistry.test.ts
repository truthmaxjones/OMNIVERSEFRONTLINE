import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AUDIO_ASSET_MANIFEST, AudioMixController } from './audioRegistry.ts';

describe('AudioAssetRegistry & AudioMixController', () => {
  it('registers all manifest entries with explicit license and fallback disclosure', () => {
    const mix = new AudioMixController(12);
    const list = mix.listAssets();
    assert.equal(list.length, AUDIO_ASSET_MANIFEST.length);
    for (const item of list) {
      assert.ok(item.license.length > 0);
      assert.ok(item.source.length > 0);
      assert.equal(typeof item.isProceduralFallback, 'boolean');
    }
  });

  it('computes category gains and isolates gameplay audio during intro cinematic', () => {
    const mix = new AudioMixController(16);
    mix.masterVolume = 0.8;
    mix.setCategoryVolumes({ weapons: 0.5, ambience: 0.6, cinematic: 0.9 });

    assert.ok(Math.abs(mix.getEffectiveGain('weapons') - 0.4) < 1e-6);
    assert.ok(Math.abs(mix.getEffectiveGain('ambience') - 0.48) < 1e-6);

    // Cinematic isolation must silence gameplay weapons/foley/ambience so zero audio overlaps
    mix.cinematicIsolated = true;
    assert.equal(mix.getEffectiveGain('weapons'), 0);
    assert.equal(mix.getEffectiveGain('ambience'), 0);
    assert.equal(mix.getEffectiveGain('foley'), 0);
    assert.ok(mix.getEffectiveGain('cinematic') > 0.7);

    // Global mute overrides everything
    mix.muted = true;
    assert.equal(mix.getEffectiveGain('cinematic'), 0);
  });

  it('enforces hard voice cap for mobile stability', () => {
    const mix = new AudioMixController(4);
    assert.equal(mix.tryAcquireVoice(), true);
    assert.equal(mix.tryAcquireVoice(), true);
    assert.equal(mix.tryAcquireVoice(), true);
    assert.equal(mix.tryAcquireVoice(), true);
    assert.equal(mix.tryAcquireVoice(), false, '5th voice should be rejected at cap 4');
    mix.releaseVoice();
    assert.equal(mix.getActiveVoiceCount(), 3);
    assert.equal(mix.tryAcquireVoice(), true);
  });
});
