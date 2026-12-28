import React, { useState } from 'react';
import { ArrowLeft, Cpu, Gamepad2, RotateCcw, Sun } from 'lucide-react';
import {
  ControlSettings,
  EnvironmentSettings,
  GraphicsPresetId,
  GraphicsSettings,
  PerformanceMetrics,
  TimeOfDay,
  WeatherCondition,
} from '../types/game';
import { getGraphicsPreset } from '../state/saveStore';

interface SettingsModalProps {
  graphics: GraphicsSettings;
  controls: ControlSettings;
  environment: EnvironmentSettings;
  perf: PerformanceMetrics;
  onUpdateGraphics: (g: GraphicsSettings) => void;
  onUpdateControls: (c: ControlSettings) => void;
  onUpdateEnvironment: (e: EnvironmentSettings) => void;
  onResetDefaults: () => void;
  onClose: () => void;
}

type SettingsTab = 'graphics' | 'controls' | 'environment';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  graphics,
  controls,
  environment,
  perf,
  onUpdateGraphics,
  onUpdateControls,
  onUpdateEnvironment,
  onResetDefaults,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>('graphics');

  const applyPreset = (p: Exclude<GraphicsPresetId, 'custom'>) => {
    onUpdateGraphics(getGraphicsPreset(p));
  };

  const patchGraphics = (patch: Partial<GraphicsSettings>) => {
    onUpdateGraphics({ ...graphics, ...patch, preset: 'custom' });
  };

  return (
    <div
      className="fixed inset-0 z-30 bg-[#090c0e]/86 flex items-center justify-center p-2.5 sm:p-4 safe-area-inset"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col bg-[#111619] border border-[#b8a98a]/35 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-2.5 sm:py-3.5 border-b border-[#b8a98a]/20 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 text-xs font-semibold text-[#e6e9eb] hover:text-[#d4a84f] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <span className="text-[#556169]" aria-hidden="true">|</span>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-[#f2efe8]">
              SETTINGS &amp; PERFORMANCE
            </h2>
          </div>

          <button
            type="button"
            onClick={onResetDefaults}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1b2226] hover:bg-[#252f35] text-xs text-[#cbd2d6] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1.5 px-4 sm:px-5 py-2 sm:py-3 border-b border-[#b8a98a]/15 shrink-0 overflow-x-auto">
          {(
            [
              ['graphics', 'Graphics & Mobile', Cpu],
              ['controls', 'Controls & Audio', Gamepad2],
              ['environment', 'World & Weather', Sun],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 sm:py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                tab === id
                  ? 'bg-[#c9963b] text-[#111416]'
                  : 'bg-[#1a2125] text-[#cbd2d6] hover:bg-[#252e34]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 text-xs space-y-4 overflow-y-auto flex-1">
          {tab === 'graphics' && (
            <>
              <div>
                <div className="text-[#9aa5ac] mb-2 font-medium">Hardware Quality Preset</div>
                <div className="grid grid-cols-4 gap-2">
                  {(['low', 'medium', 'high', 'custom'] as GraphicsPresetId[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => (p === 'custom' ? patchGraphics({}) : applyPreset(p))}
                      className={`py-2 capitalize border font-semibold cursor-pointer ${
                        graphics.preset === p
                          ? 'bg-[#c9963b] text-[#111416] border-[#e6be6c]'
                          : 'bg-[#182024] text-[#dce2e6] border-[#b8a98a]/20'
                      }`}
                    >
                      {p === 'low' ? 'Low (Moto G Play)' : p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="res-scale" className="text-[#9aa5ac]">Resolution Scale</label>
                    <span className="font-mono-tabular text-[#eef0f2]">
                      {Math.round(graphics.resolutionScale * 100)}%
                    </span>
                  </div>
                  <input
                    id="res-scale"
                    type="range"
                    min={0.55}
                    max={1.5}
                    step={0.05}
                    value={graphics.resolutionScale}
                    onChange={(e) => patchGraphics({ resolutionScale: parseFloat(e.target.value) })}
                    className="w-full accent-[#c9963b]"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="view-dist" className="text-[#9aa5ac]">View Distance</label>
                    <span className="font-mono-tabular text-[#eef0f2]">{graphics.viewDistance}m</span>
                  </div>
                  <input
                    id="view-dist"
                    type="range"
                    min={75}
                    max={240}
                    step={5}
                    value={graphics.viewDistance}
                    onChange={(e) => patchGraphics({ viewDistance: parseInt(e.target.value, 10) })}
                    className="w-full accent-[#c9963b]"
                  />
                </div>

                <div>
                  <label htmlFor="shadow-qual" className="block text-[#9aa5ac] mb-1">Shadow Quality</label>
                  <select
                    id="shadow-qual"
                    value={graphics.shadowQuality}
                    onChange={(e) =>
                      patchGraphics({ shadowQuality: e.target.value as GraphicsSettings['shadowQuality'] })
                    }
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-2 text-[#eef0f2]"
                  >
                    <option value="off">Off (Fastest Mobile)</option>
                    <option value="low">Low (512px)</option>
                    <option value="medium">Medium (1024px)</option>
                    <option value="high">High (2048px)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="fps-lim" className="block text-[#9aa5ac] mb-1">FPS Limiter</label>
                  <select
                    id="fps-lim"
                    value={graphics.fpsLimit}
                    onChange={(e) =>
                      patchGraphics({ fpsLimit: parseInt(e.target.value, 10) as GraphicsSettings['fpsLimit'] })
                    }
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-2 text-[#eef0f2]"
                  >
                    <option value={30}>30 FPS (Moto G Play Stability)</option>
                    <option value={45}>45 FPS</option>
                    <option value={60}>60 FPS</option>
                    <option value={0}>Uncapped</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="veg-density" className="block text-[#9aa5ac] mb-1">Vegetation Density</label>
                  <select
                    id="veg-density"
                    value={graphics.vegetationDensity}
                    onChange={(e) =>
                      patchGraphics({
                        vegetationDensity: e.target.value as GraphicsSettings['vegetationDensity'],
                      })
                    }
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-2 text-[#eef0f2]"
                  >
                    <option value="low">Low (Mobile Forest Budget)</option>
                    <option value="medium">Medium (Balanced Woodland)</option>
                    <option value="high">High (Dense Appalachian)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="tex-qual" className="block text-[#9aa5ac] mb-1">Texture Quality</label>
                  <select
                    id="tex-qual"
                    value={graphics.textureQuality ?? (graphics.preset === 'low' ? 'low' : graphics.preset === 'high' ? 'high' : 'medium')}
                    onChange={(e) =>
                      patchGraphics({
                        textureQuality: e.target.value as NonNullable<GraphicsSettings['textureQuality']>,
                      })
                    }
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-2 text-[#eef0f2]"
                  >
                    <option value="low">Low (256px · Mobile VRAM)</option>
                    <option value="medium">Medium (384px)</option>
                    <option value="high">High (512px · Clamped)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="aniso-lvl" className="block text-[#9aa5ac] mb-1">Anisotropic Filtering</label>
                  <select
                    id="aniso-lvl"
                    value={graphics.anisotropy ?? (graphics.preset === 'low' ? 2 : graphics.preset === 'high' ? 8 : 4)}
                    onChange={(e) =>
                      patchGraphics({
                        anisotropy: parseInt(e.target.value, 10) as NonNullable<GraphicsSettings['anisotropy']>,
                      })
                    }
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-2 text-[#eef0f2]"
                  >
                    <option value={1}>1x (Off)</option>
                    <option value={2}>2x (Mobile Crisp)</option>
                    <option value={4}>4x (Balanced)</option>
                    <option value={8}>8x (Sharp Grazing)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="facial-det" className="block text-[#9aa5ac] mb-1">Facial Morph Detail</label>
                  <select
                    id="facial-det"
                    value={graphics.facialDetail ?? (graphics.preset === 'low' ? 'low' : graphics.preset === 'high' ? 'high' : 'medium')}
                    onChange={(e) =>
                      patchGraphics({
                        facialDetail: e.target.value as NonNullable<GraphicsSettings['facialDetail']>,
                      })
                    }
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-2 text-[#eef0f2]"
                  >
                    <option value="low">Low (Blink & Core Pose)</option>
                    <option value="medium">Medium (Standard Expressions)</option>
                    <option value="high">High (Full Morph Rig)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <label className="flex items-center gap-2 bg-[#171e22] px-2.5 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={graphics.dynamicResolution}
                    onChange={(e) => patchGraphics({ dynamicResolution: e.target.checked })}
                  />
                  <span>Dynamic Res</span>
                </label>
                <label className="flex items-center gap-2 bg-[#171e22] px-2.5 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={graphics.thermalAware}
                    onChange={(e) => patchGraphics({ thermalAware: e.target.checked })}
                  />
                  <span>Thermal Guard</span>
                </label>
                <label className="flex items-center gap-2 bg-[#171e22] px-2.5 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={graphics.interiorStreaming}
                    onChange={(e) => patchGraphics({ interiorStreaming: e.target.checked })}
                  />
                  <span>Interior Stream</span>
                </label>
                <label className="flex items-center gap-2 bg-[#171e22] px-2.5 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={graphics.reflections}
                    onChange={(e) => patchGraphics({ reflections: e.target.checked })}
                  />
                  <span>Reflections</span>
                </label>
              </div>

              {/* Live Hardware Readout */}
              <div className="bg-[#161d21] border border-[#58b89b]/30 p-3 font-mono-tabular flex flex-wrap items-center justify-between gap-2">
                <span>Live: {perf.fps} FPS ({perf.frameTimeMs}ms)</span>
                <span>Draws: {perf.drawCalls}</span>
                <span>Tris: {perf.triangles.toLocaleString()}</span>
                <span>Boot: {perf.bootLoadMs}ms</span>
              </div>
            </>
          )}

          {tab === 'controls' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="look-sens" className="text-[#9aa5ac]">Look Sensitivity</label>
                  <span className="font-mono-tabular text-[#eef0f2]">
                    {controls.lookSensitivity.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="look-sens"
                  type="range"
                  min={0.3}
                  max={2.0}
                  step={0.05}
                  value={controls.lookSensitivity}
                  onChange={(e) =>
                    onUpdateControls({ ...controls, lookSensitivity: parseFloat(e.target.value) })
                  }
                  className="w-full accent-[#c9963b]"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="master-vol" className="text-[#9aa5ac]">Master Volume</label>
                  <span className="font-mono-tabular text-[#eef0f2]">
                    {Math.round(controls.masterVolume * 100)}%
                  </span>
                </div>
                <input
                  id="master-vol"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={controls.masterVolume}
                  onChange={(e) =>
                    onUpdateControls({ ...controls, masterVolume: parseFloat(e.target.value) })
                  }
                  className="w-full accent-[#c9963b]"
                />
              </div>

              {/* Audio Category Mixers */}
              <div className="sm:col-span-2 bg-[#161c20] border border-[#b8a98a]/15 p-3">
                <div className="text-[11px] uppercase tracking-wider text-[#b8c2c8] font-semibold mb-2.5">
                  Audio Channel Mix
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {(
                    [
                      ['weapons', 'Weapons'],
                      ['foley', 'Foley & Steps'],
                      ['ambience', 'Ambience'],
                      ['ui', 'UI Clicks'],
                      ['cinematic', 'Cinematic'],
                    ] as const
                  ).map(([key, label]) => {
                    const vols = controls.audioVolumes ?? {
                      weapons: 0.9,
                      foley: 0.8,
                      ambience: 0.65,
                      ui: 0.7,
                      cinematic: 0.85,
                    };
                    const val = vols[key];
                    return (
                      <div key={key}>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#9aa5ac]">{label}</span>
                          <span className="font-mono-tabular text-[#eef0f2]">
                            {Math.round(val * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label={`${label} Volume`}
                          min={0}
                          max={1}
                          step={0.05}
                          value={val}
                          onChange={(e) =>
                            onUpdateControls({
                              ...controls,
                              audioVolumes: {
                                ...vols,
                                [key]: parseFloat(e.target.value),
                              },
                            })
                          }
                          className="w-full accent-[#58b89b]"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="touch-mode" className="block text-[#9aa5ac] mb-1">Touch Controls Overlay</label>
                <select
                  id="touch-mode"
                  value={controls.touchControlsMode}
                  onChange={(e) =>
                    onUpdateControls({
                      ...controls,
                      touchControlsMode: e.target.value as ControlSettings['touchControlsMode'],
                    })
                  }
                  className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-2 text-[#eef0f2]"
                >
                  <option value="auto">Auto (Touch Devices)</option>
                  <option value="always">Always Show (Mobile Test)</option>
                  <option value="off">Off (Keyboard / Gamepad)</option>
                </select>
              </div>

              <div className="flex flex-col justify-end gap-2">
                <label className="flex items-center gap-2 bg-[#171e22] px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={controls.invertY}
                    onChange={(e) => onUpdateControls({ ...controls, invertY: e.target.checked })}
                  />
                  <span>Invert Vertical Look</span>
                </label>
                <label className="flex items-center gap-2 bg-[#171e22] px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={controls.adsToggle}
                    onChange={(e) => onUpdateControls({ ...controls, adsToggle: e.target.checked })}
                  />
                  <span>Toggle Aim Down Sights (ADS)</span>
                </label>
              </div>
            </div>
          )}

          {tab === 'environment' && (
            <div className="space-y-4">
              <div>
                <div className="text-[#9aa5ac] mb-1.5">Weather Condition</div>
                <div className="grid grid-cols-4 gap-2">
                  {(['clear', 'overcast', 'rain', 'fog'] as WeatherCondition[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onUpdateEnvironment({ ...environment, weather: w })}
                      className={`py-2 capitalize font-semibold cursor-pointer ${
                        environment.weather === w
                          ? 'bg-[#c9963b] text-[#111416]'
                          : 'bg-[#1a2125] text-[#cbd2d6]'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[#9aa5ac] mb-1.5">Time of Day</div>
                <div className="grid grid-cols-4 gap-2">
                  {(['dawn', 'day', 'dusk', 'night'] as TimeOfDay[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onUpdateEnvironment({ ...environment, timeOfDay: t })}
                      className={`py-2 capitalize font-semibold cursor-pointer ${
                        environment.timeOfDay === t
                          ? 'bg-[#58b89b] text-[#111416]'
                          : 'bg-[#1a2125] text-[#cbd2d6]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="wind-speed" className="text-[#9aa5ac]">Wind Speed (Ballistic Drift)</label>
                    <span className="font-mono-tabular">{environment.windSpeed.toFixed(1)} m/s</span>
                  </div>
                  <input
                    id="wind-speed"
                    type="range"
                    min={0}
                    max={18}
                    step={0.5}
                    value={environment.windSpeed}
                    onChange={(e) =>
                      onUpdateEnvironment({ ...environment, windSpeed: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#c9963b]"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="wind-dir" className="text-[#9aa5ac]">Wind Direction</label>
                    <span className="font-mono-tabular">{environment.windDirectionDeg}°</span>
                  </div>
                  <input
                    id="wind-dir"
                    type="range"
                    min={0}
                    max={355}
                    step={5}
                    value={environment.windDirectionDeg}
                    onChange={(e) =>
                      onUpdateEnvironment({
                        ...environment,
                        windDirectionDeg: parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full accent-[#c9963b]"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
