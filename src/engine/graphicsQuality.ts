import { GraphicsSettings } from '../types/game';

export type TextureQualitySetting = 'low' | 'medium' | 'high';
export type AnisotropySetting = 1 | 2 | 4 | 8;
export type FacialDetailSetting = 'low' | 'medium' | 'high';

export interface WebGlHardwareCapabilities {
  maxTextureSize: number;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  isMobile?: boolean;
  deviceMemoryGb?: number;
}

export interface ResolvedGraphicsRuntime {
  textureTier: TextureQualitySetting;
  textureSizePx: number;
  anisotropy: number;
  shadowsEnabled: boolean;
  shadowMapSizePx: number;
  viewDistanceM: number;
  reflectionsEnabled: boolean;
  environmentIntensityOutdoor: number;
  environmentIntensityStudio: number;
  vegetationDensity: 'low' | 'medium' | 'high';
  facialDetail: FacialDetailSetting;
  baseResolutionScale: number;
  minResolutionScale: number;
  maxResolutionScale: number;
  dynamicResolutionEnabled: boolean;
  fpsLimit: 30 | 45 | 60 | 0;
}

function clampPowerOfTwo(value: number, minVal: number, maxVal: number): number {
  const clamped = Math.max(minVal, Math.min(maxVal, value));
  let p = 1;
  while (p * 2 <= clamped) p *= 2;
  return Math.max(minVal, p);
}

/**
 * Resolves persisted GraphicsSettings against actual WebGL hardware capabilities
 * (maxTextureSize, maxAnisotropy, software WebGL, mobile memory constraints).
 * Pure function suitable for unit testing and runtime engine synchronization.
 */
export function resolveGraphicsRuntime(
  settings: GraphicsSettings,
  caps: WebGlHardwareCapabilities
): ResolvedGraphicsRuntime {
  const maxTex = Math.max(128, caps.maxTextureSize || 1024);
  const maxAnisoCap = Math.max(1, caps.maxAnisotropy || 1);
  const isConstrainedMobile = Boolean(caps.isMobile && (caps.deviceMemoryGb ?? 4) <= 4);

  const requestedTier: TextureQualitySetting =
    settings.textureQuality ??
    (settings.preset === 'low' ? 'low' : settings.preset === 'high' ? 'high' : 'medium');

  const effectiveTier: TextureQualitySetting = caps.isSoftwareGl
    ? 'low'
    : isConstrainedMobile && requestedTier === 'high'
      ? 'medium'
      : requestedTier;

  const desiredTexPx =
    effectiveTier === 'high' ? 512 : effectiveTier === 'medium' ? 384 : 256;
  const textureSizePx = Math.max(128, Math.min(desiredTexPx, maxTex));

  const requestedAniso =
    settings.anisotropy ??
    (settings.preset === 'low' ? 2 : settings.preset === 'high' ? 8 : 4);
  const effectiveAniso = Math.max(
    1,
    Math.min(caps.isSoftwareGl ? Math.min(2, requestedAniso) : requestedAniso, maxAnisoCap)
  );

  const shadowsEnabled = !caps.isSoftwareGl && settings.shadowQuality !== 'off';
  const desiredShadowPx =
    settings.shadowQuality === 'high'
      ? 2048
      : settings.shadowQuality === 'medium'
        ? 1024
        : 512;
  const shadowMapSizePx = shadowsEnabled
    ? clampPowerOfTwo(desiredShadowPx, 256, Math.min(2048, maxTex))
    : 0;

  const facialDetail: FacialDetailSetting =
    settings.facialDetail ??
    (settings.preset === 'low' ? 'low' : settings.preset === 'high' ? 'high' : 'medium');

  const baseResolutionScale = Math.max(0.55, Math.min(1.5, settings.resolutionScale));
  const minResolutionScale = Math.min(baseResolutionScale, settings.thermalAware ? 0.55 : 0.65);

  return {
    textureTier: effectiveTier,
    textureSizePx,
    anisotropy: effectiveAniso,
    shadowsEnabled,
    shadowMapSizePx,
    viewDistanceM: Math.max(70, Math.min(240, settings.viewDistance)),
    reflectionsEnabled: settings.reflections,
    environmentIntensityOutdoor: settings.reflections ? 0.9 : 0.22,
    environmentIntensityStudio: settings.reflections ? 1.0 : 0.32,
    vegetationDensity: settings.vegetationDensity,
    facialDetail,
    baseResolutionScale,
    minResolutionScale,
    maxResolutionScale: baseResolutionScale,
    dynamicResolutionEnabled: !caps.isSoftwareGl && (settings.dynamicResolution || settings.thermalAware),
    fpsLimit: settings.fpsLimit,
  };
}

export interface AdaptiveResState {
  currentScale: number;
  cooldownSec: number;
  lowFpsAccumSec: number;
  highFpsAccumSec: number;
}

export function createAdaptiveResState(initialScale: number): AdaptiveResState {
  return {
    currentScale: Math.max(0.55, Math.min(1.5, initialScale)),
    cooldownSec: 0,
    lowFpsAccumSec: 0,
    highFpsAccumSec: 0,
  };
}

/**
 * Hysteresis + dwell-time + cooldown dynamic resolution step controller.
 * Prevents per-frame resolution thrashing / oscillation on Android thermal or transient dips.
 */
export function stepAdaptiveResolution(
  state: AdaptiveResState,
  opts: {
    dtSec: number;
    smoothedFps: number;
    targetFps: number;
    minScale: number;
    maxScale: number;
    enabled: boolean;
  }
): { nextState: AdaptiveResState; changed: boolean } {
  const minS = Math.max(0.55, Math.min(opts.minScale, opts.maxScale));
  const maxS = Math.max(minS, Math.min(1.5, opts.maxScale));

  if (!opts.enabled) {
    const changed = Math.abs(state.currentScale - maxS) > 0.001;
    return {
      nextState: {
        currentScale: maxS,
        cooldownSec: 0,
        lowFpsAccumSec: 0,
        highFpsAccumSec: 0,
      },
      changed,
    };
  }

  let currentScale = Math.max(minS, Math.min(maxS, state.currentScale));
  let cooldownSec = Math.max(0, state.cooldownSec - opts.dtSec);
  let lowFpsAccumSec = state.lowFpsAccumSec;
  let highFpsAccumSec = state.highFpsAccumSec;

  const downThreshold = opts.targetFps * 0.85;
  const upThreshold = opts.targetFps * 0.98;

  if (opts.smoothedFps < downThreshold) {
    lowFpsAccumSec += opts.dtSec;
    highFpsAccumSec = 0;
  } else if (opts.smoothedFps >= upThreshold) {
    highFpsAccumSec += opts.dtSec;
    lowFpsAccumSec = 0;
  } else {
    // Inside deadband: decay accumulators gently, zero oscillation
    lowFpsAccumSec = Math.max(0, lowFpsAccumSec - opts.dtSec * 0.5);
    highFpsAccumSec = Math.max(0, highFpsAccumSec - opts.dtSec * 0.5);
  }

  let changed = false;
  if (cooldownSec <= 0) {
    if (lowFpsAccumSec >= 0.75 && currentScale > minS + 0.001) {
      currentScale = Math.max(minS, Math.round((currentScale - 0.05) * 100) / 100);
      cooldownSec = 1.25;
      lowFpsAccumSec = 0;
      changed = true;
    } else if (highFpsAccumSec >= 2.25 && currentScale < maxS - 0.001) {
      currentScale = Math.min(maxS, Math.round((currentScale + 0.05) * 100) / 100);
      cooldownSec = 1.75;
      highFpsAccumSec = 0;
      changed = true;
    }
  }

  return {
    nextState: {
      currentScale,
      cooldownSec,
      lowFpsAccumSec,
      highFpsAccumSec,
    },
    changed,
  };
}
