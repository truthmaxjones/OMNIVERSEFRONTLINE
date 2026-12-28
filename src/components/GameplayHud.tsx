import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Camera,
  CloudRain,
  Compass,
  Crosshair,
  MapPin,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Settings,
  User,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import {
  ControlSettings,
  EnvironmentSettings,
  HudSnapshot,
  LoadoutState,
  OperationState,
  PerformanceMetrics,
  TimeOfDay,
  WeatherCondition,
} from '../types/game';
import { getWeaponById } from '../data/weapons';
import { WORLD_LANDMARKS } from '../engine/world/terrainMath';
import {
  isCurrentlyFullscreen,
  isFullscreenSupported,
  toggleLandscapeFullscreen,
} from '../utils/fullscreen';
import { OpticScopeOverlay } from './OpticScopeOverlay';
import { ReticleBrightnessLevel } from '../engine/weapons/opticReticles';
import { TextureQualityTier } from '../engine/materials/heroTextures';

interface GameplayHudProps {
  hud: HudSnapshot;
  perf: PerformanceMetrics;
  loadout: LoadoutState;
  controls: ControlSettings;
  environment: EnvironmentSettings;
  paused: boolean;
  victoryOperation: OperationState | null;
  showPerfDashboard: boolean;
  qualityTier?: TextureQualityTier;
  onTogglePerfDashboard: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onTogglePerspective: () => void;
  onSwitchWeaponSlot: (slot: 'primary' | 'secondary' | 'precision') => void;
  onTriggerInteract: () => void;
  onTriggerReload: () => void;
  onTriggerJump: () => void;
  onCyclePosture: () => void;
  onSetFireHeld: (held: boolean) => void;
  onSetAiming: (aiming: boolean) => void;
  onTouchMove: (x: number, y: number, sprint: boolean) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onTeleportLandmark: (id: string) => void;
  onUpdateEnvironment: (patch: Partial<EnvironmentSettings>) => void;
  onOpenCharacterWorkshop: () => void;
  onOpenGunsmith: () => void;
  onOpenSettings: () => void;
  onStartOperation: () => void;
  onDismissGuidedTour: () => void;
  onDismissVictory: () => void;
  onReturnToMenu: () => void;
}

const GUIDED_STEPS = [
  'Press V or tap 3P/1P to switch camera perspective.',
  'Move with WASD or Left Stick to explore the compound.',
  'Fire at the Material Lab panels or Outdoor Steel Range.',
  'Press E near Character Studio, Gunsmith, or Command Tower.',
];

export const GameplayHud: React.FC<GameplayHudProps> = ({
  hud,
  perf,
  loadout,
  controls,
  environment,
  paused,
  victoryOperation,
  showPerfDashboard,
  qualityTier = 'medium',
  onTogglePerfDashboard,
  onTogglePause,
  onToggleMute,
  onTogglePerspective,
  onSwitchWeaponSlot,
  onTriggerInteract,
  onTriggerReload,
  onTriggerJump,
  onCyclePosture,
  onSetFireHeld,
  onSetAiming,
  onTouchMove,
  onTouchLook,
  onTeleportLandmark,
  onUpdateEnvironment,
  onOpenCharacterWorkshop,
  onOpenGunsmith,
  onOpenSettings,
  onStartOperation,
  onDismissGuidedTour,
  onDismissVictory,
  onReturnToMenu,
}) => {
  const [showFieldPanel, setShowFieldPanel] = useState(false);
  const [adsActiveTouch, setAdsActiveTouch] = useState(false);
  const [isFs, setIsFs] = useState(() => isCurrentlyFullscreen());
  const [reticleBrightness, setReticleBrightness] = useState<ReticleBrightnessLevel>(2);
  const fsSupported = isFullscreenSupported();

  const cycleReticleBrightness = () => {
    setReticleBrightness((prev) => (((prev + 1) % 4) as ReticleBrightnessLevel));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyB' && !paused && hud.perspective === 'first_person' && (hud.adsBlend01 ?? 0) > 0.5) {
        cycleReticleBrightness();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paused, hud.perspective, hud.adsBlend01]);

  const stickOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });
  const [stickSprinting, setStickSprinting] = useState(false);
  const lookTouchRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  useEffect(() => {
    const onFsChange = () => setIsFs(isCurrentlyFullscreen());
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const isTouchDevice =
    controls.touchControlsMode === 'always' ||
    (controls.touchControlsMode === 'auto' &&
      typeof window !== 'undefined' &&
      ('ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia?.('(pointer: coarse)').matches));

  const compassCardinals = (deg: number) => {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return dirs[Math.round(deg / 45) % 8];
  };

  const activeSlot = hud.activeSlot ?? loadout.activeSlot;
  const adsBlend = hud.adsBlend01 ?? (hud.aiming ? 1 : 0);
  const inFirstPersonAds = hud.perspective === 'first_person' && adsBlend > 0.62;

  const handleCycleTouchWeapon = () => {
    const slots: Array<'primary' | 'secondary' | 'precision'> = [
      'primary',
      'secondary',
      'precision',
    ];
    const next = slots[(slots.indexOf(activeSlot) + 1) % slots.length];
    onSwitchWeaponSlot(next);
  };

  const handleStickStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    stickOriginRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stickOriginRef.current) return;
    const dx = e.clientX - stickOriginRef.current.x;
    const dy = e.clientY - stickOriginRef.current.y;
    const maxR = 42;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const nx = dist > 1 ? (dx / dist) * (clamped / maxR) : 0;
    const ny = dist > 1 ? (-dy / dist) * (clamped / maxR) : 0;
    const sprinting = dist > maxR * 0.82 && ny > 0.55;
    setStickOffset({ x: nx * 30, y: -ny * 30 });
    setStickSprinting(sprinting);
    onTouchMove(nx, ny, sprinting);
  };

  const handleStickEnd = () => {
    stickOriginRef.current = null;
    setStickOffset({ x: 0, y: 0 });
    setStickSprinting(false);
    onTouchMove(0, 0, false);
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none safe-area-inset">
      {/* Underwater Immersion Tint when Swimming */}
      {hud.inWaterDepth > 1.1 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            background:
              'radial-gradient(circle, rgba(24,78,96,0.18) 35%, rgba(12,48,62,0.52) 100%)',
          }}
        />
      )}

      {/* High-Resolution Coordinated First-Person Optic & Magnified Scope Viewing Overlay */}
      {hud.perspective === 'first_person' && !paused && !victoryOperation && (
        <OpticScopeOverlay
          activeSight={hud.activeSight}
          adsBlend01={adsBlend}
          qualityTier={qualityTier}
          brightness={reticleBrightness}
          onCycleBrightness={cycleReticleBrightness}
        />
      )}

      {/* Center Precision Dynamic Reticle (Hidden during true 1P 3D ADS so player aims directly through weapon optic/irons!) */}
      {!paused && !victoryOperation && !inFirstPersonAds && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <svg width="36" height="36" viewBox="0 0 36 36">
            <circle cx="18" cy="18" r="1.4" fill="#f5e6c4" />
            <line
              x1="18"
              y1={hud.aiming ? '10' : '6'}
              x2="18"
              y2={hud.aiming ? '14' : '12'}
              stroke="#f5e6c4"
              strokeWidth="1.5"
              strokeOpacity="0.85"
            />
            <line
              x1="18"
              y1={hud.aiming ? '22' : '24'}
              x2="18"
              y2={hud.aiming ? '26' : '30'}
              stroke="#f5e6c4"
              strokeWidth="1.5"
              strokeOpacity="0.85"
            />
            <line
              x1={hud.aiming ? '10' : '6'}
              y1="18"
              x2={hud.aiming ? '14' : '12'}
              y2="18"
              stroke="#f5e6c4"
              strokeWidth="1.5"
              strokeOpacity="0.85"
            />
            <line
              x1={hud.aiming ? '22' : '24'}
              y1="18"
              x2={hud.aiming ? '26' : '30'}
              y2="18"
              stroke="#f5e6c4"
              strokeWidth="1.5"
              strokeOpacity="0.85"
            />
          </svg>
        </div>
      )}

      {/* TOP BAR: Compact Uncrowded Perimeter Strip */}
      <div className="fixed top-2.5 left-3 right-3 safe-area-inset flex items-start justify-between gap-2">
        {/* Top-Left: Compass + Zone + Slim Contextual Tracker */}
        <div className="flex flex-col gap-1.5 max-w-[260px] sm:max-w-xs">
          <div className="bg-[#0e1316]/82 border border-[#b8a98a]/25 px-2.5 py-1.5 flex items-center gap-2 text-xs">
            <Compass className="w-3.5 h-3.5 text-[#d4a84f] shrink-0" />
            <span className="font-mono-tabular text-[#d4a84f] font-semibold shrink-0">
              {String(hud.headingDeg).padStart(3, '0')}° {compassCardinals(hud.headingDeg)}
            </span>
            <span className="text-[#59656d]" aria-hidden="true">|</span>
            <span className="text-[#eef0f2] font-medium truncate">{hud.zoneName}</span>
          </div>

          {/* Operation: Ridge Line Live Objective Tracker */}
          {hud.operation.active && (
            <div className="bg-[#0e1316]/86 border border-[#c9963b]/40 px-2.5 py-1.5 text-[11px] sm:text-xs">
              <div className="flex items-center justify-between gap-3 mb-1">
                <span className="font-display text-xs sm:text-sm font-bold tracking-wide text-[#f2d085]">
                  OPERATION: RIDGE LINE
                </span>
                <span className="font-mono-tabular text-[#aeb8be]">
                  {Math.round(hud.operation.elapsedSec)}s
                </span>
              </div>
              <ul className="space-y-0.5">
                {hud.operation.objectives.map((obj) => (
                  <li
                    key={obj.id}
                    className={`flex items-center justify-between gap-2 ${
                      obj.completed ? 'text-[#6ec4a7] line-through opacity-80' : 'text-[#dde2e6]'
                    }`}
                  >
                    <span className="truncate">{obj.title}</span>
                    <span className="font-mono-tabular text-[10px] shrink-0">
                      {obj.progress}/{obj.target}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Slim Guided Tip (Single compact row on short landscape screens) */}
          {hud.guidedTourActive && !hud.operation.active && (
            <div className="pointer-events-auto bg-[#0e1316]/88 border border-[#6ec4a7]/35 px-2.5 py-1.5 text-[11px] text-[#dce4e8]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6ec4a7] font-semibold">
                  Guide {hud.guidedStepIndex + 1}/4
                </span>
                <button
                  type="button"
                  onClick={onDismissGuidedTour}
                  className="text-[10px] text-[#9aa5ac] hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
              <p className="leading-snug text-[#cbd2d6] mt-0.5">
                {GUIDED_STEPS[Math.min(hud.guidedStepIndex, GUIDED_STEPS.length - 1)]}
              </p>
            </div>
          )}
        </div>

        {/* Top-Right: Streamlined Non-Crowded Utility Cluster */}
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePerspective();
            }}
            aria-label="Toggle First or Third Person Camera (V)"
            title="Switch Camera (V)"
            className="h-9 px-2.5 bg-[#0e1316]/86 hover:bg-[#1a2227] border border-[#b8a98a]/25 text-xs text-[#e6e9eb] flex items-center gap-1.5 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-[#d4a84f]" />
            <span className="font-mono-tabular font-semibold">
              {hud.perspective === 'first_person' ? '1P' : '3P'}
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              if (!showFieldPanel && showPerfDashboard) onTogglePerfDashboard();
              setShowFieldPanel((v) => !v);
            }}
            aria-label="Field Weather and Facility Travel"
            title="Weather & Quick Travel"
            className={`h-9 px-2.5 border text-xs flex items-center gap-1.5 cursor-pointer ${
              showFieldPanel && !showPerfDashboard
                ? 'bg-[#c9963b] text-[#111416] border-[#e6be6c]'
                : 'bg-[#0e1316]/86 hover:bg-[#1a2227] text-[#e6e9eb] border-[#b8a98a]/25'
            }`}
          >
            <CloudRain className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Field</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              if (!showPerfDashboard && showFieldPanel) setShowFieldPanel(false);
              onTogglePerfDashboard();
            }}
            aria-label="Toggle Performance Dashboard (G)"
            title="Performance Dashboard (G)"
            className={`h-9 px-2.5 border text-xs flex items-center gap-1.5 cursor-pointer ${
              showPerfDashboard
                ? 'bg-[#58b89b] text-[#111416] border-[#7edcc0]'
                : 'bg-[#0e1316]/86 hover:bg-[#1a2227] text-[#e6e9eb] border-[#b8a98a]/25'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span className="font-mono-tabular hidden md:inline">{perf.fps} FPS</span>
          </button>

          {fsSupported && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                void toggleLandscapeFullscreen().then(setIsFs);
              }}
              aria-label={isFs ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              title={isFs ? 'Exit Fullscreen' : 'Full Screen'}
              className="w-9 h-9 bg-[#0e1316]/86 hover:bg-[#1a2227] border border-[#b8a98a]/25 text-[#e6e9eb] flex items-center justify-center cursor-pointer"
            >
              {isFs ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            aria-label="Pause Menu (Esc)"
            title="Pause (Esc)"
            className="w-9 h-9 bg-[#0e1316]/86 hover:bg-[#1a2227] border border-[#b8a98a]/25 text-[#e6e9eb] flex items-center justify-center cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Field Environment, Audio & Facility Quick-Travel Drawer */}
      {showFieldPanel && !showPerfDashboard && !paused && (
        <div className="pointer-events-auto fixed top-14 right-3 w-72 max-h-[calc(100dvh-176px)] overflow-y-auto bg-[#0e1316]/95 border border-[#b8a98a]/35 p-3 text-xs shadow-2xl space-y-2.5">
          <div className="flex items-center justify-between pb-1.5 border-b border-[#b8a98a]/20">
            <span className="text-[#d4a84f] font-semibold">Field Controls</span>
            <button
              type="button"
              onClick={onToggleMute}
              className="flex items-center gap-1.5 px-2 py-1 bg-[#182024] hover:bg-[#232f35] text-[11px] text-[#e6e9eb] cursor-pointer"
            >
              {controls.audioMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-[#e07a5f]" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-[#6ec4a7]" />
                  <span>Audio On</span>
                </>
              )}
            </button>
          </div>

          <div>
            <div className="text-[#9aa5ac] font-semibold mb-1.5">Weather &amp; Time of Day</div>
            <div className="grid grid-cols-4 gap-1 mb-1.5">
              {(['clear', 'overcast', 'rain', 'fog'] as WeatherCondition[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onUpdateEnvironment({ weather: w })}
                  className={`py-1 capitalize cursor-pointer ${
                    environment.weather === w
                      ? 'bg-[#c9963b] text-[#111416] font-semibold'
                      : 'bg-[#1a2125] text-[#cbd2d6]'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(['dawn', 'day', 'dusk', 'night'] as TimeOfDay[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onUpdateEnvironment({ timeOfDay: t })}
                  className={`py-1 capitalize cursor-pointer ${
                    environment.timeOfDay === t
                      ? 'bg-[#58b89b] text-[#111416] font-semibold'
                      : 'bg-[#1a2125] text-[#cbd2d6]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[#9aa5ac] font-semibold mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#d4a84f]" />
              <span>Proving Grounds Fast Travel</span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {WORLD_LANDMARKS.map((lm) => (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => {
                    onTeleportLandmark(lm.id);
                    setShowFieldPanel(false);
                  }}
                  className="text-left px-2 py-1.5 bg-[#182024] hover:bg-[#243036] text-[#dce2e6] truncate cursor-pointer"
                >
                  {lm.name.replace('Appalachian ', '').replace('Indoor ', '')}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-1.5 pt-1 border-t border-[#b8a98a]/20">
            <button
              type="button"
              onClick={() => {
                setShowFieldPanel(false);
                onOpenCharacterWorkshop();
              }}
              className="flex-1 py-1.5 bg-[#1b2429] hover:bg-[#253138] text-[#e6e9eb] cursor-pointer"
            >
              Character Studio
            </button>
            <button
              type="button"
              onClick={() => {
                setShowFieldPanel(false);
                onOpenGunsmith();
              }}
              className="flex-1 py-1.5 bg-[#1b2429] hover:bg-[#253138] text-[#e6e9eb] cursor-pointer"
            >
              Gunsmith
            </button>
          </div>
        </div>
      )}

      {/* Dedicated Performance Dashboard Overlay */}
      {showPerfDashboard && (
        <div className="pointer-events-auto fixed top-14 right-3 w-64 sm:w-72 max-h-[calc(100dvh-176px)] overflow-y-auto bg-[#0d1113]/94 border border-[#58b89b]/40 p-2.5 text-[11px] font-mono-tabular">
          <div className="flex items-center justify-between border-b border-[#b8a98a]/20 pb-1 mb-1.5">
            <span className="font-sans font-semibold text-[#6ec4a7]">Performance Dashboard</span>
            <span className="text-[10px] text-[#9aa5ac]">Preset: {perf.lodTier}</span>
          </div>
          <div className="grid grid-cols-2 gap-y-0.5 gap-x-2 text-[#dce2e6]">
            <div className="text-[#8d989f]">FPS / Frame</div>
            <div className="text-right font-semibold text-[#f2d085]">
              {perf.fps} · {perf.frameTimeMs}ms
            </div>
            <div className="text-[#8d989f]">Draw Calls</div>
            <div className="text-right">{perf.drawCalls}</div>
            <div className="text-[#8d989f]">Triangles</div>
            <div className="text-right">{perf.triangles.toLocaleString()}</div>
            <div className="text-[#8d989f]">Geos / Tex</div>
            <div className="text-right">
              {perf.geometries} / {perf.textures}
            </div>
            <div className="text-[#8d989f]">JS Heap</div>
            <div className="text-right">{perf.heapMb !== null ? `${perf.heapMb} MB` : 'N/A'}</div>
            <div className="text-[#8d989f]">Boot / Scale</div>
            <div className="text-right">
              {perf.bootLoadMs}ms · {Math.round(perf.resolutionScale * 100)}%
            </div>
            <div className="text-[#8d989f]">Interiors</div>
            <div className="text-right">{perf.activeInteriors} active</div>
            <div className="text-[#8d989f]">Env Systems</div>
            <div className="text-right capitalize">
              {perf.weatherActive} · {perf.waterMode}
            </div>
          </div>
          <div className="mt-1.5 pt-1 border-t border-[#b8a98a]/15 font-sans text-[10px] text-[#8d989f]">
            Target: Moto G Play XT2413V (30 FPS Low preset). Physical device test not run in browser preview.
          </div>
        </div>
      )}

      {/* Contextual Interact Prompt */}
      {hud.interactPrompt && !paused && !victoryOperation && (
        <div className="fixed bottom-24 [@media(max-height:460px)]:bottom-16 left-1/2 -translate-x-1/2 pointer-events-auto z-20">
          <button
            type="button"
            onClick={onTriggerInteract}
            className="flex items-center gap-2.5 px-4 py-2 bg-[#101518]/94 hover:bg-[#1c252a] border border-[#c9963b] text-xs sm:text-sm text-[#f4f1ea] font-medium cursor-pointer shadow-lg"
          >
            <span className="font-mono-tabular px-1.5 py-0.5 bg-[#c9963b] text-[#111416] text-xs font-bold">
              E
            </span>
            <span>{hud.interactPrompt}</span>
          </button>
        </div>
      )}

      {/* DESKTOP BOTTOM-LEFT: Compact Posture & Surface Readout */}
      {!isTouchDevice && (
        <div className="fixed bottom-3 left-3 bg-[#0e1316]/82 border border-[#b8a98a]/25 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2.5">
            <div>
              <div className="text-[9px] uppercase tracking-wider text-[#8d989f]">Posture</div>
              <div className="font-semibold capitalize text-[#f2efe8] leading-tight">
                {hud.posture}
              </div>
            </div>
            <span className="text-[#4a545b]" aria-hidden="true">|</span>
            <div>
              <div className="text-[9px] uppercase tracking-wider text-[#8d989f]">Surface</div>
              <div className="font-semibold capitalize text-[#6ec4a7] leading-tight">
                {hud.surfaceType}
              </div>
            </div>
            <span className="text-[#4a545b]" aria-hidden="true">|</span>
            <div>
              <div className="text-[9px] uppercase tracking-wider text-[#8d989f]">Speed</div>
              <div className="font-mono-tabular text-[#eef0f2] leading-tight">
                {hud.speedMps.toFixed(1)} m/s
              </div>
            </div>
          </div>
          {hud.lastImpactMaterial && (
            <div className="mt-1 pt-1 border-t border-[#b8a98a]/15 text-[10px] text-[#aeb8be]">
              Impact:{' '}
              <span className="capitalize text-[#f2d085]">{hud.lastImpactMaterial}</span> (
              {hud.lastImpactDistanceM}m)
            </div>
          )}
        </div>
      )}

      {/* DESKTOP BOTTOM-RIGHT: Weapon Readout & Quick Loadout Slots */}
      {!isTouchDevice && (
        <div className="fixed bottom-3 right-3 bg-[#0e1316]/84 border border-[#b8a98a]/25 px-3.5 py-2 text-right">
          <div className="flex items-baseline justify-end gap-2">
            <span className="font-display text-2xl sm:text-3xl font-bold leading-none font-mono-tabular text-[#f4f1ea]">
              {hud.reloading ? 'RLD' : hud.ammoInMag}
            </span>
            <span className="font-mono-tabular text-xs sm:text-sm text-[#8d989f]">
              / {hud.magCapacity}
            </span>
          </div>
          <div className="text-[11px] font-semibold text-[#d4a84f] mt-0.5">
            {hud.weaponName} · {hud.caliberLabel}
          </div>
          <div className="pointer-events-auto flex items-center justify-end gap-1 mt-1.5 text-[11px]">
            {(
              [
                ['primary', '1', loadout.primaryWeaponId],
                ['secondary', '2', loadout.secondaryWeaponId],
                ['precision', '3', loadout.precisionWeaponId],
              ] as const
            ).map(([slot, keyNum, wid]) => (
              <button
                key={slot}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSwitchWeaponSlot(slot);
                }}
                className={`px-2 py-0.5 border cursor-pointer ${
                  activeSlot === slot
                    ? 'bg-[#c9963b] text-[#111416] border-[#e6be6c] font-semibold'
                    : 'bg-[#171e22] text-[#a9b3ba] border-[#b8a98a]/20'
                }`}
              >
                [{keyNum}] {getWeaponById(wid).name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MOBILE LANDSCAPE ERGONOMIC TOUCH CONTROLS (Non-Crowded Thumb-Zone Arc) */}
      {isTouchDevice && !paused && !victoryOperation && (
        <>
          {/* Right-half smooth drag-to-look touch zone */}
          <div
            className="pointer-events-auto fixed inset-y-14 right-0 w-[55%] z-10 touch-none"
            onPointerDown={(e) => {
              if (lookTouchRef.current) return;
              lookTouchRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
            }}
            onPointerMove={(e) => {
              if (!lookTouchRef.current || lookTouchRef.current.pointerId !== e.pointerId) return;
              const dx = e.clientX - lookTouchRef.current.x;
              const dy = e.clientY - lookTouchRef.current.y;
              lookTouchRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
              onTouchLook(dx, dy);
            }}
            onPointerUp={(e) => {
              if (lookTouchRef.current?.pointerId === e.pointerId) lookTouchRef.current = null;
            }}
            onPointerCancel={(e) => {
              if (lookTouchRef.current?.pointerId === e.pointerId) lookTouchRef.current = null;
            }}
          />

          {/* Left Thumb Zone: Translucent Floating Movement Stick with Sprint Indicator */}
          <div className="fixed bottom-5 left-5 z-20 flex flex-col items-center gap-1.5">
            {stickSprinting && (
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#f2d085] hud-text-shadow">
                Sprint
              </div>
            )}
            <div
              className={`pointer-events-auto w-28 h-28 rounded-full flex items-center justify-center touch-none transition-colors ${
                stickSprinting
                  ? 'bg-[#101518]/55 border-2 border-[#d4a84f]/80'
                  : 'bg-[#101518]/42 border border-[#d8d0be]/35'
              }`}
              onPointerDown={handleStickStart}
              onPointerMove={handleStickMove}
              onPointerUp={handleStickEnd}
              onPointerCancel={handleStickEnd}
              aria-label="Movement joystick"
            >
              {/* Subtle cardinal guides */}
              <div className="w-10 h-10 rounded-full bg-[#e6decb]/80 border border-[#ffffff]/60 shadow-md"
                style={{ transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)` }}
              />
            </div>
          </div>

          {/* Bottom-Center Compact Weapon Status & 1-Tap Weapon Slot Switcher */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleCycleTouchWeapon}
            aria-label="Switch equipped weapon"
            className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 bg-[#0e1316]/82 active:bg-[#1a2227] border border-[#b8a98a]/30 px-3 py-1.5 text-xs"
          >
            <div className="text-left">
              <div className="text-[11px] font-semibold text-[#f2efe8] leading-tight">
                {hud.weaponName}
              </div>
              <div className="font-mono-tabular text-[10px] text-[#d4a84f] leading-tight">
                {hud.reloading ? 'RELOADING' : `${hud.ammoInMag} / ${hud.magCapacity}`}
              </div>
            </div>
            <Repeat className="w-3.5 h-3.5 text-[#9aa5ac]" />
          </button>

          {/* Right Thumb Zone: Ergonomic Curved Arc around Primary FIRE Trigger */}
          <div className="fixed bottom-4 right-4 z-20 w-[196px] h-[154px] pointer-events-none">
            {/* Primary FIRE Trigger — Natural right-thumb rest */}
            <button
              type="button"
              aria-label="Fire weapon"
              onPointerDown={(e) => {
                e.stopPropagation();
                onSetFireHeld(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onSetFireHeld(false);
              }}
              onPointerCancel={() => onSetFireHeld(false)}
              className="pointer-events-auto absolute right-0 bottom-0 w-[68px] h-[68px] rounded-full bg-[#c9963b]/92 active:bg-[#e5b357] border-2 border-[#f4e4bd]/90 flex flex-col items-center justify-center text-[#111416] shadow-lg touch-none"
            >
              <Crosshair className="w-5 h-5" />
              <span className="text-[10px] font-bold tracking-wider mt-0.5">FIRE</span>
            </button>

            {/* Jump — Directly above FIRE */}
            <button
              type="button"
              aria-label="Jump"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onTriggerJump}
              className="pointer-events-auto absolute right-[10px] bottom-[84px] w-12 h-12 rounded-full bg-[#101518]/78 active:bg-[#232e35] border border-[#d8d0be]/35 flex flex-col items-center justify-center text-[#e6e9eb] touch-none"
            >
              <ArrowUp className="w-4 h-4" />
              <span className="text-[9px] font-medium">Jump</span>
            </button>

            {/* ADS Aim Toggle — Upper-left diagonal from FIRE */}
            <button
              type="button"
              aria-label="Toggle Aim Down Sights"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                const next = !adsActiveTouch;
                setAdsActiveTouch(next);
                onSetAiming(next);
              }}
              className={`pointer-events-auto absolute right-[80px] bottom-[62px] w-12 h-12 rounded-full border flex flex-col items-center justify-center touch-none ${
                adsActiveTouch
                  ? 'bg-[#58b89b] text-[#111416] border-[#a1f0d8]'
                  : 'bg-[#101518]/78 active:bg-[#232e35] text-[#e6e9eb] border-[#d8d0be]/35'
              }`}
            >
              <Crosshair className="w-4 h-4" />
              <span className="text-[9px] font-semibold">ADS</span>
            </button>

            {/* Reload — Left of FIRE */}
            <button
              type="button"
              aria-label="Reload weapon"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onTriggerReload}
              className="pointer-events-auto absolute right-[82px] bottom-[4px] w-12 h-12 rounded-full bg-[#101518]/78 active:bg-[#232e35] border border-[#d8d0be]/35 flex flex-col items-center justify-center text-[#e6e9eb] touch-none"
            >
              <RotateCw className="w-4 h-4" />
              <span className="text-[9px] font-medium">Rld</span>
            </button>

            {/* Posture Cycle — Outer lower-left of arc */}
            <button
              type="button"
              aria-label="Cycle posture"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onCyclePosture}
              className="pointer-events-auto absolute right-[142px] bottom-[4px] w-12 h-12 rounded-full bg-[#101518]/78 active:bg-[#232e35] border border-[#d8d0be]/35 flex flex-col items-center justify-center text-[#e6e9eb] touch-none"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              <span className="text-[9px] font-medium capitalize">
                {hud.posture.slice(0, 5)}
              </span>
            </button>
          </div>
        </>
      )}

      {/* PAUSE MODAL (Landscape-friendly 2-column grid on compact heights) */}
      {paused && !victoryOperation && (
        <div
          className="fixed inset-0 z-30 pointer-events-auto bg-[#090c0e]/78 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Game Paused"
        >
          <div className="w-full max-w-md bg-[#111619] border border-[#b8a98a]/35 p-4 sm:p-6 shadow-2xl max-h-[92dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#f2efe8] leading-none">
                  PAUSED
                </h2>
                <p className="text-xs text-[#9aa5ac] mt-1">
                  {hud.zoneName} · {hud.weaponName}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={controls.audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#182024] hover:bg-[#243036] border border-[#b8a98a]/25 text-xs text-[#e6e9eb] cursor-pointer"
              >
                {controls.audioMuted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-[#e07a5f]" />
                    <span>Muted</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#6ec4a7]" />
                    <span>Sound On</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="flex items-center justify-center gap-2 py-2.5 bg-[#c9963b] hover:bg-[#dca747] text-[#111416] font-semibold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Resume</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onOpenCharacterWorkshop}
                  className="flex items-center justify-center gap-2 py-2.5 bg-[#1a2226] hover:bg-[#242f35] border border-[#b8a98a]/25 text-xs sm:text-sm text-[#e6e9eb] cursor-pointer"
                >
                  <User className="w-4 h-4 text-[#6ec4a7] shrink-0" />
                  <span>Character Studio</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenGunsmith}
                  className="flex items-center justify-center gap-2 py-2.5 bg-[#1a2226] hover:bg-[#242f35] border border-[#b8a98a]/25 text-xs sm:text-sm text-[#e6e9eb] cursor-pointer"
                >
                  <Wrench className="w-4 h-4 text-[#d4a84f] shrink-0" />
                  <span>Gunsmith Studio</span>
                </button>
                <button
                  type="button"
                  onClick={onStartOperation}
                  className="flex items-center justify-center gap-2 py-2.5 bg-[#1a2226] hover:bg-[#242f35] border border-[#b8a98a]/25 text-xs sm:text-sm text-[#e6e9eb] cursor-pointer"
                >
                  <Crosshair className="w-4 h-4 text-[#d4a84f] shrink-0" />
                  <span>Restart Ridge Line</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex items-center justify-center gap-2 py-2.5 bg-[#1a2226] hover:bg-[#242f35] border border-[#b8a98a]/25 text-xs sm:text-sm text-[#e6e9eb] cursor-pointer"
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span>Settings</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onReturnToMenu}
                className="flex items-center justify-center gap-2 py-2 bg-[#141a1d] hover:bg-[#1e262b] text-xs text-[#a9b3ba] mt-0.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Return to Main Menu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OPERATION COMPLETE VICTORY MODAL */}
      {victoryOperation && (
        <div
          className="fixed inset-0 z-30 pointer-events-auto bg-[#090c0e]/78 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Operation Complete"
        >
          <div className="w-full max-w-md bg-[#111619] border border-[#c9963b]/60 p-5 sm:p-6 shadow-2xl max-h-[92dvh] overflow-y-auto">
            <div className="text-xs font-mono-tabular text-[#6ec4a7] tracking-widest">
              OPERATION COMPLETE
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f4f1ea] mt-1">
              OPERATION: RIDGE LINE CLEARED
            </h2>
            <div className="grid grid-cols-3 gap-2.5 my-4 text-center font-mono-tabular">
              <div className="bg-[#182024] border border-[#b8a98a]/20 p-2.5">
                <div className="text-[11px] font-sans text-[#8d989f]">Clear Time</div>
                <div className="text-xl font-bold text-[#f2d085] mt-1">
                  {Math.round(victoryOperation.elapsedSec)}s
                </div>
              </div>
              <div className="bg-[#182024] border border-[#b8a98a]/20 p-2.5">
                <div className="text-[11px] font-sans text-[#8d989f]">Range Targets</div>
                <div className="text-xl font-bold text-[#6ec4a7] mt-1">
                  {victoryOperation.targetsHit}/6
                </div>
              </div>
              <div className="bg-[#182024] border border-[#b8a98a]/20 p-2.5">
                <div className="text-[11px] font-sans text-[#8d989f]">Shots Fired</div>
                <div className="text-xl font-bold text-[#eef0f2] mt-1">
                  {victoryOperation.shotsFired}
                </div>
              </div>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onStartOperation}
                className="flex-1 py-2.5 bg-[#c9963b] hover:bg-[#dca747] text-[#111416] font-semibold text-sm cursor-pointer"
              >
                Replay Operation
              </button>
              <button
                type="button"
                onClick={onDismissVictory}
                className="flex-1 py-2.5 bg-[#1b2429] hover:bg-[#27333a] border border-[#b8a98a]/30 text-sm text-[#e6e9eb] cursor-pointer"
              >
                Free Explore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
