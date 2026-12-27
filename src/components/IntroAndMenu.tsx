import React, { useEffect, useState } from 'react';
import {
  Compass,
  Crosshair,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Settings,
  User,
  Wrench,
} from 'lucide-react';
import { CampaignProgress } from '../types/game';
import {
  isCurrentlyFullscreen,
  isFullscreenSupported,
  toggleLandscapeFullscreen,
} from '../utils/fullscreen';

function useFullscreenState() {
  const [isFs, setIsFs] = useState(() => isCurrentlyFullscreen());
  const supported = isFullscreenSupported();

  useEffect(() => {
    const onChange = () => setIsFs(isCurrentlyFullscreen());
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  const toggle = () => {
    void toggleLandscapeFullscreen().then(setIsFs);
  };

  return { isFs, supported, toggle };
}

interface IntroOverlayProps {
  onSkip: () => void;
}

export const IntroOverlay: React.FC<IntroOverlayProps> = ({ onSkip }) => {
  const { isFs, supported, toggle } = useFullscreenState();

  return (
    <div className="fixed inset-0 z-20 pointer-events-none safe-area-inset flex flex-col justify-between p-4 sm:p-6 md:p-9">
      <div className="flex items-start justify-between gap-3">
        <div className="bg-[#0d1113]/82 border border-[#b8a98a]/25 px-3.5 py-2">
          <div className="font-mono-tabular text-[11px] tracking-widest text-[#d4a84f]">
            APPALACHIAN SECTOR · PROVING GROUNDS
          </div>
          <div className="text-xs sm:text-sm text-[#dce2e6] mt-0.5">
            Operator Cam Jones · First Playable Foundation
          </div>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {supported && (
            <button
              type="button"
              onClick={toggle}
              aria-label={isFs ? 'Exit Fullscreen' : 'Enter Landscape Fullscreen'}
              title={isFs ? 'Exit Fullscreen' : 'Full Screen'}
              className="w-9 h-9 bg-[#141a1d]/90 hover:bg-[#1e262b] border border-[#b8a98a]/35 text-[#ece8df] flex items-center justify-center cursor-pointer"
            >
              {isFs ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={onSkip}
            className="h-9 px-4 bg-[#141a1d]/90 hover:bg-[#1e262b] border border-[#b8a98a]/40 text-xs font-semibold tracking-wider text-[#ece8df] uppercase transition-colors cursor-pointer"
          >
            Skip Intro
          </button>
        </div>
      </div>

      <div className="max-w-lg bg-[#0d1113]/84 border border-[#b8a98a]/25 p-4 sm:p-6 pointer-events-auto">
        <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold tracking-wide text-[#f2efe8] leading-none">
          OMNIVERSE: FRONTLINE
        </h1>
        <p className="text-xs sm:text-sm text-[#c2c9ce] mt-2 sm:mt-3 leading-relaxed">
          Step into the Appalachian Proving Grounds as Cam Jones. Customize gear in the Character
          Workshop, configure 15 modular platforms in the Gunsmith Studio, and run Operation: Ridge
          Line.
        </p>
        <div className="mt-3.5 sm:mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSkip}
            className="px-5 py-2 sm:py-2.5 bg-[#c9963b] hover:bg-[#dba648] text-[#111416] font-semibold text-xs sm:text-sm tracking-wide transition-colors cursor-pointer"
          >
            Enter Main Menu
          </button>
        </div>
      </div>
    </div>
  );
};

interface MainMenuProps {
  campaign: CampaignProgress;
  onDeployProvingGrounds: () => void;
  onStartOperation: () => void;
  onOpenCharacterWorkshop: () => void;
  onOpenGunsmith: () => void;
  onOpenSettings: () => void;
  onReplayIntro: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  campaign,
  onDeployProvingGrounds,
  onStartOperation,
  onOpenCharacterWorkshop,
  onOpenGunsmith,
  onOpenSettings,
  onReplayIntro,
}) => {
  const { isFs, supported, toggle } = useFullscreenState();

  return (
    <div className="fixed inset-0 z-20 pointer-events-none safe-area-inset flex flex-col justify-between px-5 py-3.5 sm:p-6 md:p-9">
      {/* Subtle left contrast scrim over calm negative space */}
      <div
        className="fixed inset-y-0 left-0 w-[64%] sm:w-[54%] md:w-[44%] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(11,15,17,0.92) 0%, rgba(11,15,17,0.74) 68%, rgba(11,15,17,0) 100%)',
        }}
      />

      {/* Top Row: Bespoke Title Lockup (Left) + Fullscreen Toggle (Right) */}
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div className="max-w-md [@media(min-height:600px)]:pt-4">
          <svg
            viewBox="0 0 380 94"
            className="w-60 sm:w-72 md:w-96 [@media(max-height:460px)]:w-52 h-auto"
            role="img"
            aria-label="OmniVerse: FRONTLINE"
          >
            <polygon
              points="4,14 26,4 48,14 48,44 26,56 4,44"
              fill="#171d20"
              stroke="#c9963b"
              strokeWidth="2.5"
            />
            <polyline
              points="14,34 26,20 38,34"
              fill="none"
              stroke="#e8c373"
              strokeWidth="3.5"
              strokeLinecap="square"
            />
            <line x1="26" y1="20" x2="26" y2="44" stroke="#c9963b" strokeWidth="2.5" />

            <text
              x="62"
              y="27"
              fill="#c9963b"
              fontFamily="JetBrains Mono, monospace"
              fontSize="12"
              fontWeight="600"
              letterSpacing="4.5"
            >
              OMNIVERSE
            </text>
            <text
              x="60"
              y="64"
              fill="#f4f1ea"
              fontFamily="Barlow Condensed, sans-serif"
              fontSize="48"
              fontWeight="700"
              letterSpacing="2"
            >
              FRONTLINE
            </text>
            <line
              x1="62"
              y1="74"
              x2="310"
              y2="74"
              stroke="#b8a98a"
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />
            <text
              x="62"
              y="89"
              fill="#b7c0c6"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontSize="11.5"
              letterSpacing="1.2"
            >
              APPALACHIAN PROVING GROUNDS · CAM JONES
            </text>
          </svg>

          {/* Primary & Direct Facility Destinations (Compact 2-col grid on short landscape phones) */}
          <nav
            aria-label="Main menu"
            className="pointer-events-auto mt-3 sm:mt-6 [@media(max-height:460px)]:mt-2.5 flex flex-col gap-2 [@media(min-height:600px)]:gap-2.5 w-full max-w-[392px] [@media(min-height:600px)]:max-w-xs"
          >
            <button
              type="button"
              data-start="true"
              onClick={onDeployProvingGrounds}
              className="flex items-center justify-between px-4 sm:px-5 py-2.5 sm:py-3.5 [@media(max-height:460px)]:py-2.5 bg-[#c9963b] hover:bg-[#dca747] text-[#101416] font-semibold text-sm tracking-wide transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>Deploy to Proving Grounds</span>
              </span>
              <span className="font-mono-tabular text-[11px] opacity-75">ENTER</span>
            </button>

            <div className="grid grid-cols-2 [@media(min-height:540px)]:grid-cols-1 gap-2 [@media(min-height:600px)]:gap-2.5">
              <button
                type="button"
                onClick={onStartOperation}
                className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 [@media(min-height:600px)]:py-3 bg-[#141a1d]/92 hover:bg-[#1e262b] border border-[#b8a98a]/30 text-[#eef0f2] text-xs sm:text-sm font-medium transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Crosshair className="w-4 h-4 text-[#d4a84f] shrink-0" />
                  <span className="[@media(max-height:539px)]:hidden">Operation: Ridge Line</span>
                  <span className="hidden [@media(max-height:539px)]:inline">Ridge Line Op</span>
                </span>
                <span className="hidden [@media(min-height:540px)]:inline font-mono-tabular text-xs text-[#9aa5ac] shrink-0">
                  {campaign.operationBestTimeSec !== null
                    ? `Best ${Math.round(campaign.operationBestTimeSec)}s`
                    : 'Intro Op'}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenCharacterWorkshop}
                className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 [@media(min-height:600px)]:py-3 bg-[#141a1d]/92 hover:bg-[#1e262b] border border-[#b8a98a]/25 text-[#eef0f2] text-xs sm:text-sm font-medium transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <User className="w-4 h-4 text-[#6ec4a7] shrink-0" />
                  <span className="[@media(max-height:539px)]:hidden">Character Workshop</span>
                  <span className="hidden [@media(max-height:539px)]:inline">Character Studio</span>
                </span>
                <span className="hidden [@media(min-height:540px)]:inline text-xs text-[#9aa5ac] shrink-0">
                  Cam Jones
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenGunsmith}
                className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 [@media(min-height:600px)]:py-3 bg-[#141a1d]/92 hover:bg-[#1e262b] border border-[#b8a98a]/25 text-[#eef0f2] text-xs sm:text-sm font-medium transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Wrench className="w-4 h-4 text-[#d4a84f] shrink-0" />
                  <span>Gunsmith Studio</span>
                </span>
                <span className="hidden [@media(min-height:540px)]:inline font-mono-tabular text-xs text-[#9aa5ac] shrink-0">
                  15 Models
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2.5 bg-[#12171a]/90 hover:bg-[#1c2429] border border-[#b8a98a]/25 text-[#d7dde0] text-xs font-medium transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 shrink-0" />
                  <span>Settings</span>
                </button>
                <button
                  type="button"
                  onClick={onReplayIntro}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2.5 bg-[#12171a]/90 hover:bg-[#1c2429] border border-[#b8a98a]/25 text-[#d7dde0] text-xs font-medium transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Intro</span>
                </button>
              </div>
            </div>
          </nav>
        </div>

        {supported && (
          <button
            type="button"
            onClick={toggle}
            aria-label={isFs ? 'Exit Fullscreen' : 'Enter Landscape Fullscreen'}
            title={isFs ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            className="pointer-events-auto h-9 px-3 bg-[#101518]/88 hover:bg-[#1c2429] border border-[#b8a98a]/30 text-xs text-[#e6e9eb] flex items-center gap-1.5 cursor-pointer"
          >
            {isFs ? <Minimize2 className="w-3.5 h-3.5 text-[#d4a84f]" /> : <Maximize2 className="w-3.5 h-3.5 text-[#d4a84f]" />}
            <span className="hidden sm:inline">{isFs ? 'Exit Full' : 'Full Screen'}</span>
          </button>
        )}
      </div>

      {/* Bottom Safe-Margin Flat Inline Control Hint */}
      <div className="relative z-10 flex items-center justify-between gap-4 text-[11px] sm:text-xs text-[#c2c9ce] hud-text-shadow">
        <div className="flex items-center gap-2 truncate">
          <Compass className="w-3.5 h-3.5 text-[#d4a84f] shrink-0" />
          <span className="truncate">
            WASD Move · Right-Drag Aim Look · V 1P/3P · E Interact · Esc Menu
          </span>
        </div>
        <div className="hidden md:block text-[#9aa5ac] shrink-0">
          Landscape Full-Screen · Touch, Keyboard &amp; Gamepad Ready
        </div>
      </div>
    </div>
  );
};
