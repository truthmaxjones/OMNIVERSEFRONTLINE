import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppScreen,
  CamAppearance,
  CharacterAnimPreset,
  ControlSettings,
  EnvironmentSettings,
  GraphicsSettings,
  HudSnapshot,
  OperationState,
  PerformanceMetrics,
  SavedOutfit,
  SaveState,
  WeaponConfiguration,
  WorkshopCameraView,
  WorkshopLightingPreset,
} from './types/game';
import {
  createDefaultSaveState,
  loadSaveState,
  persistSaveState,
} from './state/saveStore';
import {
  createInitialOperationState,
  FrontlineEngine,
  GunsmithAnimMode,
} from './engine/FrontlineEngine';
import { IntroOverlay, MainMenu } from './components/IntroAndMenu';
import { CharacterWorkshopOverlay } from './components/CharacterWorkshopOverlay';
import { GunsmithStudioOverlay } from './components/GunsmithStudioOverlay';
import { GameplayHud } from './components/GameplayHud';
import { SettingsModal } from './components/SettingsModal';

const INITIAL_HUD: HudSnapshot = {
  zoneName: 'Central Compound Plaza',
  surfaceType: 'concrete',
  posture: 'standing',
  perspective: 'third_person',
  speedMps: 0,
  inWaterDepth: 0,
  weaponName: 'M4A1',
  caliberLabel: '55T Carbine',
  ammoInMag: 30,
  magCapacity: 30,
  reloading: false,
  aiming: false,
  adsBlend01: 0,
  activeSlot: 'primary',
  activeSight: undefined,
  headingDeg: 180,
  interactPrompt: null,
  interactTargetId: null,
  lastImpactMaterial: null,
  lastImpactDistanceM: null,
  operation: createInitialOperationState(false),
  guidedStepIndex: 0,
  guidedTourActive: false,
  playerX: 0,
  playerY: 0,
  playerZ: 14,
};

const INITIAL_PERF: PerformanceMetrics = {
  fps: 60,
  frameTimeMs: 16.6,
  drawCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  heapMb: null,
  bootLoadMs: 0,
  resolutionScale: 1,
  isSoftwareGl: false,
  activeInteriors: 0,
  weatherActive: 'clear',
  waterMode: 'Stream + Pond',
  lodTier: 'MEDIUM',
};

export default function App() {
  const [saveState, setSaveState] = useState<SaveState>(() => loadSaveState());

  const [screen, setScreen] = useState<AppScreen>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'playing';
    const loaded = loadSaveState();
    return loaded.campaign.introSeen ? 'menu' : 'intro';
  });

  const [returnScreen, setReturnScreen] = useState<AppScreen>('menu');
  const [paused, setPaused] = useState(false);
  const [showPerfDashboard, setShowPerfDashboard] = useState(false);
  const [victoryOperation, setVictoryOperation] = useState<OperationState | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [perf, setPerf] = useState<PerformanceMetrics>(INITIAL_PERF);

  // Workshop UI local states
  const [workshopAnim, setWorkshopAnim] = useState<CharacterAnimPreset>('idle');
  const [workshopAnimPaused, setWorkshopAnimPaused] = useState(false);
  const [workshopAnimScrub01, setWorkshopAnimScrub01] = useState<number | null>(null);
  const [workshopAnimSpeed, setWorkshopAnimSpeed] = useState<number>(1);
  const [workshopAnimLoop, setWorkshopAnimLoop] = useState<boolean>(true);
  const [workshopWeaponId, setWorkshopWeaponId] = useState<string>('m4a1');
  const [priorWorkshopWeaponId, setPriorWorkshopWeaponId] = useState<string | null>(null);
  const [workshopAdsPreview, setWorkshopAdsPreview] = useState<boolean>(false);
  const [workshopLighting, setWorkshopLighting] = useState<WorkshopLightingPreset>('studio_neutral');
  const [skeletonVisible, setSkeletonVisible] = useState(false);

  // Gunsmith UI local states
  const [gunsmithWeaponId, setGunsmithWeaponId] = useState<string>('m4a1');
  const [gunsmithExplode, setGunsmithExplode] = useState<number>(0);
  const [gunsmithAnim, setGunsmithAnim] = useState<GunsmithAnimMode>('idle');
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [portraitDismissed, setPortraitDismissed] = useState(false);

  useEffect(() => {
    const checkOrient = () => {
      setIsPortraitMobile(window.innerHeight > window.innerWidth && window.innerWidth < 640);
    };
    checkOrient();
    window.addEventListener('resize', checkOrient);
    return () => window.removeEventListener('resize', checkOrient);
  }, []);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FrontlineEngine | null>(null);
  const screenRef = useRef<AppScreen>(screen);
  const pausedRef = useRef<boolean>(paused);
  screenRef.current = screen;
  pausedRef.current = paused;

  // Persist saveState cleanly whenever it changes
  useEffect(() => {
    persistSaveState(saveState);
  }, [saveState]);

  // Sync document.body.dataset.state for accessibility & automated state inspection
  useEffect(() => {
    if (victoryOperation) {
      document.body.dataset.state = 'gameover';
    } else if (screen === 'playing') {
      document.body.dataset.state = paused ? 'paused' : 'playing';
    } else {
      document.body.dataset.state = 'title';
    }
  }, [screen, paused, victoryOperation]);

  // Callbacks stored in ref so WebGLRenderer mounts strictly ONCE
  const callbacksRef = useRef({
    onWorldInteract: (
      action: 'open_character_workshop' | 'open_gunsmith' | 'open_material_lab' | 'start_operation'
    ) => {
      if (action === 'open_character_workshop') {
        setReturnScreen('playing');
        setPaused(false);
        setScreen('character_workshop');
      } else if (action === 'open_gunsmith') {
        setReturnScreen('playing');
        setPaused(false);
        setScreen('gunsmith_studio');
      } else if (action === 'start_operation') {
        setVictoryOperation(null);
        setPaused(false);
        engineRef.current?.startOperationRidgeLine();
        setScreen('playing');
      } else if (action === 'open_material_lab') {
        // Guide player to test the 13 lab panels directly in-world
        engineRef.current?.teleportToLandmark('material_lab');
      }
    },
    onOperationComplete: (op: OperationState) => {
      setVictoryOperation(op);
      setSaveState((prev) => {
        const best =
          prev.campaign.operationBestTimeSec === null
            ? op.elapsedSec
            : Math.min(prev.campaign.operationBestTimeSec, op.elapsedSec);
        return {
          ...prev,
          campaign: {
            ...prev.campaign,
            operationBestTimeSec: best,
            operationCompletions: prev.campaign.operationCompletions + 1,
          },
        };
      });
    },
  });

  // Mount WebGLRenderer & Three.js Scene ONCE
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const initialSave = loadSaveState();
    const initialScreen = screenRef.current;

    const engine = new FrontlineEngine(
      mount,
      {
        screen: initialScreen,
        graphics: initialSave.graphics,
        controls: initialSave.controls,
        environment: initialSave.environment,
        camAppearance: initialSave.camAppearance,
        loadout: initialSave.loadout,
        weaponConfigs: initialSave.weaponConfigs,
        guidedTourActive: !initialSave.campaign.guidedTourCompleted,
      },
      {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onPerfUpdate: (nextPerf) => setPerf(nextPerf),
        onWorldInteract: (action) => callbacksRef.current.onWorldInteract(action),
        onOperationComplete: (op) => callbacksRef.current.onOperationComplete(op),
      }
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push screen & pause state to engine without recreating canvas
  useEffect(() => {
    engineRef.current?.setScreen(screen);
  }, [screen]);

  useEffect(() => {
    engineRef.current?.setPaused(paused || Boolean(victoryOperation));
  }, [paused, victoryOperation]);

  // Global keyboard shortcuts (Title Enter/Space start handshake, Esc/P pause, G perf, M mute)
  const deployToProvingGrounds = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setVictoryOperation(null);
    setPaused(false);
    setSaveState((prev) => ({
      ...prev,
      campaign: { ...prev.campaign, introSeen: true },
    }));
    setScreen('playing');
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Skip shortcuts when typing inside inputs
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLSelectElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (screenRef.current === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        deployToProvingGrounds();
        return;
      }

      if (screenRef.current === 'intro' && (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        setSaveState((prev) => ({ ...prev, campaign: { ...prev.campaign, introSeen: true } }));
        setScreen('menu');
        return;
      }

      if (screenRef.current === 'playing') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          setPaused((p) => !p);
        } else if (e.code === 'KeyG') {
          setShowPerfDashboard((v) => !v);
        } else if (e.code === 'KeyM') {
          setSaveState((prev) => {
            const nextControls = { ...prev.controls, audioMuted: !prev.controls.audioMuted };
            engineRef.current?.setControls(nextControls);
            return { ...prev, controls: nextControls };
          });
        }
      } else if (
        (screenRef.current === 'character_workshop' ||
          screenRef.current === 'gunsmith_studio' ||
          screenRef.current === 'settings') &&
        e.code === 'Escape'
      ) {
        setScreen(returnScreen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deployToProvingGrounds, returnScreen]);

  // State updater helpers that also sync immediately to FrontlineEngine
  const handleUpdateAppearance = (patch: Partial<CamAppearance>) => {
    setSaveState((prev) => {
      const next = { ...prev.camAppearance, ...patch };
      engineRef.current?.setCamAppearance(next);
      return { ...prev, camAppearance: next };
    });
  };

  const handleSaveOutfit = (name: string) => {
    setSaveState((prev) => {
      const entry: SavedOutfit = {
        id: `outfit_${Date.now()}`,
        name,
        appearance: { ...prev.camAppearance },
        savedAt: new Date().toISOString(),
      };
      return { ...prev, savedOutfits: [...prev.savedOutfits, entry] };
    });
  };

  const handleLoadOutfit = (outfit: SavedOutfit) => {
    setSaveState((prev) => {
      engineRef.current?.setCamAppearance(outfit.appearance);
      return { ...prev, camAppearance: { ...outfit.appearance } };
    });
  };

  const handleUpdateWeaponConfig = (cfg: WeaponConfiguration) => {
    setSaveState((prev) => {
      const nextConfigs = { ...prev.weaponConfigs, [cfg.weaponId]: cfg };
      engineRef.current?.setWeaponConfigs(nextConfigs, prev.loadout);
      return { ...prev, weaponConfigs: nextConfigs };
    });
  };

  const handleEquipToLoadout = (slot: 'primary' | 'secondary' | 'precision', weaponId: string) => {
    setSaveState((prev) => {
      const nextLoadout = {
        ...prev.loadout,
        primaryWeaponId: slot === 'primary' ? weaponId : prev.loadout.primaryWeaponId,
        secondaryWeaponId: slot === 'secondary' ? weaponId : prev.loadout.secondaryWeaponId,
        precisionWeaponId: slot === 'precision' ? weaponId : prev.loadout.precisionWeaponId,
        activeSlot: slot,
      };
      engineRef.current?.setWeaponConfigs(prev.weaponConfigs, nextLoadout);
      return { ...prev, loadout: nextLoadout };
    });
  };

  const handleSaveWeaponPreset = (name: string, config: WeaponConfiguration) => {
    setSaveState((prev) => ({
      ...prev,
      savedWeaponPresets: [
        ...prev.savedWeaponPresets,
        {
          id: `wp_${Date.now()}`,
          name,
          config: { ...config, attachments: { ...config.attachments } },
          savedAt: new Date().toISOString(),
        },
      ],
    }));
  };

  const handleUpdateGraphics = (g: GraphicsSettings) => {
    setSaveState((prev) => ({ ...prev, graphics: g }));
    engineRef.current?.setGraphics(g);
  };

  const handleUpdateControls = (c: ControlSettings) => {
    setSaveState((prev) => ({ ...prev, controls: c }));
    engineRef.current?.setControls(c);
  };

  const handleUpdateEnvironment = (envPatch: Partial<EnvironmentSettings>) => {
    setSaveState((prev) => {
      const nextEnv = { ...prev.environment, ...envPatch };
      engineRef.current?.setEnvironment(nextEnv);
      return { ...prev, environment: nextEnv };
    });
  };

  const handleStartOperation = () => {
    setVictoryOperation(null);
    setPaused(false);
    setSaveState((prev) => ({
      ...prev,
      campaign: { ...prev.campaign, introSeen: true },
    }));
    engineRef.current?.startOperationRidgeLine();
    setScreen('playing');
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0d1113]">
      {/* Isolated WebGL Viewport Container (Mounted Once, Never Re-Created by HUD updates) */}
      <div
        ref={canvasMountRef}
        data-testid="frontline-canvas-mount"
        className="fixed inset-0 w-full h-full"
      />

      {/* Main Menu (also pre-mounted underneath IntroOverlay so video fades seamlessly into interactive menu!) */}
      {(screen === 'menu' || screen === 'intro') && (
        <MainMenu
          campaign={saveState.campaign}
          loadout={saveState.loadout}
          onDeployProvingGrounds={deployToProvingGrounds}
          onStartOperation={handleStartOperation}
          onOpenCharacterWorkshop={() => {
            setReturnScreen('menu');
            setScreen('character_workshop');
          }}
          onOpenGunsmith={() => {
            setReturnScreen('menu');
            setScreen('gunsmith_studio');
          }}
          onOpenSettings={() => {
            setReturnScreen('menu');
            setScreen('settings');
          }}
          onReplayIntro={() => setScreen('intro')}
        />
      )}

      {/* 15-Second Cinematic Opening Video Overlay */}
      {screen === 'intro' && (
        <IntroOverlay
          cinematicVolume={
            (saveState.controls.audioVolumes?.cinematic ?? 0.85) * saveState.controls.masterVolume
          }
          audioMuted={saveState.controls.audioMuted}
          onComplete={() => {
            setSaveState((prev) => ({ ...prev, campaign: { ...prev.campaign, introSeen: true } }));
            setScreen('menu');
          }}
        />
      )}

      {/* Playable Proving Grounds HUD & Modals */}
      {screen === 'playing' && (
        <GameplayHud
          hud={hud}
          perf={perf}
          loadout={saveState.loadout}
          controls={saveState.controls}
          environment={saveState.environment}
          qualityTier={
            saveState.graphics.preset === 'low'
              ? 'low'
              : saveState.graphics.preset === 'high'
                ? 'high'
                : 'medium'
          }
          paused={paused}
          victoryOperation={victoryOperation}
          showPerfDashboard={showPerfDashboard}
          onTogglePerfDashboard={() => setShowPerfDashboard((v) => !v)}
          onTogglePause={() => setPaused((p) => !p)}
          onToggleMute={() =>
            handleUpdateControls({
              ...saveState.controls,
              audioMuted: !saveState.controls.audioMuted,
            })
          }
          onTogglePerspective={() => engineRef.current?.togglePerspective()}
          onSwitchWeaponSlot={(slot) => {
            engineRef.current?.switchWeaponSlot(slot);
            setSaveState((prev) => ({ ...prev, loadout: { ...prev.loadout, activeSlot: slot } }));
          }}
          onTriggerInteract={() => engineRef.current?.triggerInteract()}
          onTriggerReload={() => engineRef.current?.triggerReload()}
          onTriggerJump={() => engineRef.current?.triggerJump()}
          onCyclePosture={() => engineRef.current?.cyclePosture()}
          onSetFireHeld={(held) => engineRef.current?.setFireHeld(held)}
          onSetAiming={(aim) => engineRef.current?.setAiming(aim)}
          onTouchMove={(x, y, s) => engineRef.current?.setTouchMove(x, y, s)}
          onTouchLook={(dx, dy) => engineRef.current?.applyTouchLook(dx, dy)}
          onTeleportLandmark={(id) => engineRef.current?.teleportToLandmark(id)}
          onUpdateEnvironment={handleUpdateEnvironment}
          onOpenCharacterWorkshop={() => {
            setReturnScreen('playing');
            setPaused(false);
            setScreen('character_workshop');
          }}
          onOpenGunsmith={() => {
            setReturnScreen('playing');
            setPaused(false);
            setScreen('gunsmith_studio');
          }}
          onOpenSettings={() => {
            setReturnScreen('playing');
            setScreen('settings');
          }}
          onStartOperation={handleStartOperation}
          onDismissGuidedTour={() => {
            engineRef.current?.setGuidedTourActive(false);
            setSaveState((prev) => ({
              ...prev,
              campaign: { ...prev.campaign, guidedTourCompleted: true },
            }));
          }}
          onDismissVictory={() => setVictoryOperation(null)}
          onReturnToMenu={() => {
            setPaused(false);
            setVictoryOperation(null);
            setScreen('menu');
          }}
        />
      )}

      {/* Character Workshop */}
      {screen === 'character_workshop' && (
        <CharacterWorkshopOverlay
          appearance={saveState.camAppearance}
          savedOutfits={saveState.savedOutfits}
          animPreset={workshopAnim}
          animPaused={workshopAnimPaused}
          animScrub01={workshopAnimScrub01}
          animSpeed={workshopAnimSpeed}
          animLoop={workshopAnimLoop}
          workshopWeaponId={workshopWeaponId}
          priorWorkshopWeaponId={priorWorkshopWeaponId}
          adsPreview={workshopAdsPreview}
          lighting={workshopLighting}
          skeletonVisible={skeletonVisible}
          returnLabel={returnScreen === 'playing' ? 'Return to Proving Grounds' : 'Main Menu'}
          onUpdateAppearance={handleUpdateAppearance}
          onSelectAnim={(preset) => {
            setWorkshopAnim(preset);
            // Always preserve the user's selected weapon across all poses (including sniper poses)
            engineRef.current?.setWorkshopControls({ animPreset: preset });
          }}
          onToggleAnimPaused={() => {
            const next = !workshopAnimPaused;
            setWorkshopAnimPaused(next);
            engineRef.current?.setWorkshopControls({ animPaused: next });
          }}
          onScrubAnim={(phase01) => {
            setWorkshopAnimScrub01(phase01);
            engineRef.current?.setWorkshopControls({ animScrub01: phase01 });
          }}
          onSelectAnimSpeed={(speed) => {
            setWorkshopAnimSpeed(speed);
            engineRef.current?.setWorkshopControls({ animSpeed: speed });
          }}
          onToggleAnimLoop={() => {
            const next = !workshopAnimLoop;
            setWorkshopAnimLoop(next);
            engineRef.current?.setWorkshopControls({ animLoop: next });
          }}
          onSelectWorkshopWeapon={(wid, rememberPrior = false) => {
            if (rememberPrior && wid !== workshopWeaponId) {
              setPriorWorkshopWeaponId(workshopWeaponId);
            } else if (!rememberPrior) {
              setPriorWorkshopWeaponId(null);
            }
            setWorkshopWeaponId(wid);
            engineRef.current?.setWorkshopControls({ weaponId: wid });
          }}
          onRestorePriorWeapon={() => {
            if (!priorWorkshopWeaponId) return;
            const restored = priorWorkshopWeaponId;
            setPriorWorkshopWeaponId(null);
            setWorkshopWeaponId(restored);
            engineRef.current?.setWorkshopControls({ weaponId: restored });
          }}
          onToggleAdsPreview={() => {
            const next = !workshopAdsPreview;
            setWorkshopAdsPreview(next);
            engineRef.current?.setWorkshopControls({ adsPreview: next });
          }}
          onTriggerFirePreview={() => {
            engineRef.current?.triggerWorkshopFirePreview();
          }}
          onSelectLighting={(l) => {
            setWorkshopLighting(l);
            engineRef.current?.setWorkshopControls({ lighting: l });
          }}
          onSelectCameraView={(view: WorkshopCameraView) => {
            engineRef.current?.setWorkshopControls({ cameraView: view });
          }}
          onToggleSkeleton={() => {
            const next = !skeletonVisible;
            setSkeletonVisible(next);
            engineRef.current?.setWorkshopControls({ skeletonVisible: next });
          }}
          onZoom={(delta) => engineRef.current?.adjustStudioZoom(delta)}
          onSaveOutfit={handleSaveOutfit}
          onLoadOutfit={handleLoadOutfit}
          onExit={() => {
            setWorkshopAnimPaused(false);
            setWorkshopAnimScrub01(null);
            setWorkshopAnimSpeed(1);
            setWorkshopAnimLoop(true);
            setWorkshopAdsPreview(false);
            setPriorWorkshopWeaponId(null);
            engineRef.current?.setWorkshopControls({
              animPaused: false,
              animScrub01: null,
              animSpeed: 1,
              animLoop: true,
              adsPreview: false,
              cameraView: 'full_front',
            });
            setScreen(returnScreen);
          }}
        />
      )}

      {/* Gunsmith Studio */}
      {screen === 'gunsmith_studio' && (
        <GunsmithStudioOverlay
          selectedWeaponId={gunsmithWeaponId}
          weaponConfigs={saveState.weaponConfigs}
          savedPresets={saveState.savedWeaponPresets}
          loadout={saveState.loadout}
          explodeAmount={gunsmithExplode}
          animMode={gunsmithAnim}
          returnLabel={returnScreen === 'playing' ? 'Return to Proving Grounds' : 'Main Menu'}
          onSelectWeapon={(wid) => {
            setGunsmithWeaponId(wid);
            engineRef.current?.setGunsmithState({ weaponId: wid });
          }}
          onUpdateWeaponConfig={handleUpdateWeaponConfig}
          onEquipToLoadout={handleEquipToLoadout}
          onSavePreset={handleSaveWeaponPreset}
          onSetExplode={(amt) => {
            setGunsmithExplode(amt);
            engineRef.current?.setGunsmithState({ explodeAmount: amt });
          }}
          onSetAnimMode={(mode) => {
            setGunsmithAnim(mode);
            engineRef.current?.setGunsmithState({ animMode: mode });
          }}
          onZoom={(delta) => engineRef.current?.adjustStudioZoom(delta)}
          onResetCamera={() => engineRef.current?.setGunsmithState({ resetView: true })}
          onExit={() => setScreen(returnScreen)}
        />
      )}

      {/* Non-blocking Portrait Orientation Nudge for Mobile Users */}
      {isPortraitMobile && !portraitDismissed && (
        <div className="fixed bottom-3 inset-x-3 z-40 bg-[#101518]/95 border border-[#c9963b]/60 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-[#f2efe8] shadow-xl">
          <span>Rotate device to landscape for full-screen controls.</span>
          <button
            type="button"
            onClick={() => setPortraitDismissed(true)}
            className="px-2.5 py-1 bg-[#1e262b] text-[#d4a84f] font-semibold shrink-0 cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      {/* Settings & Performance Modal */}
      {screen === 'settings' && (
        <SettingsModal
          graphics={saveState.graphics}
          controls={saveState.controls}
          environment={saveState.environment}
          perf={perf}
          onUpdateGraphics={handleUpdateGraphics}
          onUpdateControls={handleUpdateControls}
          onUpdateEnvironment={(env) => handleUpdateEnvironment(env)}
          onResetDefaults={() => {
            const def = createDefaultSaveState();
            setSaveState(def);
            engineRef.current?.setGraphics(def.graphics);
            engineRef.current?.setControls(def.controls);
            engineRef.current?.setEnvironment(def.environment);
            engineRef.current?.setCamAppearance(def.camAppearance);
            engineRef.current?.setWeaponConfigs(def.weaponConfigs, def.loadout);
          }}
          onClose={() => setScreen(returnScreen)}
        />
      )}
    </main>
  );
}
