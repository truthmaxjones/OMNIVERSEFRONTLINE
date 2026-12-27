import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Crosshair,
  Info,
  Maximize2,
  Minimize2,
  Mountain,
  Play,
  Power,
  RotateCcw,
  Settings,
  User,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { CampaignProgress, LoadoutState } from '../types/game';
import { getWeaponById } from '../data/weapons';
import { M4A1_REFERENCE_SHEET } from '../engine/weapons/m4a1Spec';
import {
  isCurrentlyFullscreen,
  isFullscreenSupported,
  toggleLandscapeFullscreen,
} from '../utils/fullscreen';

const INTRO_VIDEO_URL = '/assets/aistudio/zi5PV-1_614ca1fc.mp4';
const CAM_PORTRAIT_URL = '/assets/aistudio/1798408420400_fe75ddc8.jpg';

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

/**
 * Bespoke AAA "OmniVerse: FRONTLINE" SVG Title Lockup matching the uploaded menu references:
 * - Subtle OmniVerse arc + clean wordmark above
 * - Heavy distressed brushed-steel FRONTLINE lettering
 * - Iconic tactical crosshair reticle with crimson center dot replacing the "O"
 * - "REALISM · TACTICS · SURVIVAL" sub-rule beneath
 */
const FrontlineTitleLogo: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 430 112"
    className={className}
    role="img"
    aria-label="OmniVerse: FRONTLINE — Realism, Tactics, Survival"
  >
    <defs>
      <linearGradient id="flSteelGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#f4f1ea" />
        <stop offset="46%" stopColor="#cfd4d8" />
        <stop offset="56%" stopColor="#9aa2a8" />
        <stop offset="100%" stopColor="#d8d4cb" />
      </linearGradient>
      <linearGradient id="flArcGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#d4a84f" stopOpacity="0" />
        <stop offset="50%" stopColor="#f0e8d8" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#d4a84f" stopOpacity="0" />
      </linearGradient>
    </defs>

    {/* Subtle horizon arc above OmniVerse */}
    <path
      d="M 118 14 Q 215 1 312 14"
      fill="none"
      stroke="url(#flArcGrad)"
      strokeWidth="2.2"
    />
    <text
      x="215"
      y="28"
      textAnchor="middle"
      fill="#ece8df"
      fontFamily="Plus Jakarta Sans, sans-serif"
      fontSize="16"
      fontWeight="700"
      letterSpacing="5.5"
    >
      OMNIVERSE
    </text>

    {/* FR [Crosshair O] NTLINE */}
    <g fontFamily="Barlow Condensed, sans-serif" fontSize="58" fontWeight="800" fill="url(#flSteelGrad)">
      <text x="14" y="80" letterSpacing="4">FR</text>
      <text x="148" y="80" letterSpacing="4">NTLINE</text>
    </g>

    {/* Iconic Crosshair Reticle "O" with Crimson Dot */}
    <g transform="translate(115, 60)">
      <circle cx="0" cy="0" r="21" fill="none" stroke="url(#flSteelGrad)" strokeWidth="4.6" />
      <circle cx="0" cy="0" r="14" fill="none" stroke="#d9d5cc" strokeWidth="1.2" strokeOpacity="0.7" />
      <line x1="-28" y1="0" x2="-6" y2="0" stroke="#e8e4dc" strokeWidth="2.2" />
      <line x1="6" y1="0" x2="28" y2="0" stroke="#e8e4dc" strokeWidth="2.2" />
      <line x1="0" y1="-28" x2="0" y2="-6" stroke="#e8e4dc" strokeWidth="2.2" />
      <line x1="0" y1="6" x2="0" y2="28" stroke="#e8e4dc" strokeWidth="2.2" />
      <circle cx="0" cy="0" r="3.6" fill="#d93026" />
      <circle cx="0" cy="0" r="1.4" fill="#ff9e8a" />
    </g>

    {/* Crisp hairline & REALISM · TACTICS · SURVIVAL */}
    <line x1="22" y1="91" x2="408" y2="91" stroke="#d4a84f" strokeOpacity="0.45" strokeWidth="1.2" />
    <text
      x="215"
      y="107"
      textAnchor="middle"
      fill="#d8d4ca"
      fontFamily="JetBrains Mono, monospace"
      fontSize="11.5"
      fontWeight="600"
      letterSpacing="5"
    >
      REALISM · TACTICS · SURVIVAL
    </text>
  </svg>
);

interface IntroOverlayProps {
  onComplete: () => void;
}

export const IntroOverlay: React.FC<IntroOverlayProps> = ({ onComplete }) => {
  const { isFs, supported, toggle } = useFullscreenState();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef(false);

  const [muted, setMuted] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);

  const triggerSmoothExit = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setFadingOut(true);
    window.setTimeout(() => {
      onComplete();
    }, 650);
  };

  // Fallback 15-second timer if video cannot decode in headless/restricted environment
  useEffect(() => {
    if (!videoFailed) return;
    const start = performance.now();
    const id = window.setInterval(() => {
      const sec = (performance.now() - start) / 1000;
      setElapsedSec(sec);
      setProgress(Math.min(1, sec / 15));
      if (sec >= 13.9 && !fadingOut) {
        triggerSmoothExit();
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [videoFailed, fadingOut]);

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v || !v.duration || Number.isNaN(v.duration)) return;
    const cur = v.currentTime;
    setElapsedSec(cur);
    setProgress(Math.min(1, cur / v.duration));
    // Initiate smooth 1-second cross-fade right before final frame so transition into 3D Menu is seamless
    if (cur >= v.duration - 0.9 && !completedRef.current) {
      triggerSmoothExit();
    }
  };

  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    if (videoRef.current) {
      videoRef.current.muted = next;
      if (!next && videoRef.current.paused) {
        void videoRef.current.play().catch(() => {});
      }
    }
  };

  // 4-beat cinematic pacing caption (0-3s / 3-7s / 7-12s / 12-15s)
  const chapterCaption =
    elapsedSec < 3.2
      ? 'APPALACHIAN SECTOR 04 · FIRST LIGHT'
      : elapsedSec < 7.2
        ? 'OPERATOR CAM JONES · OVERWATCH RIDGE'
        : elapsedSec < 12.2
          ? 'PROVING GROUNDS · FORWARD OPERATING BASE'
          : 'STANDING BY FOR DEPLOYMENT';

  return (
    <div
      data-testid="intro-overlay"
      className={`fixed inset-0 z-30 safe-area-inset transition-opacity duration-700 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Full-bleed 15-second Cinematic Opening Video (falls back cleanly to live 3D flyover if unavailable) */}
      {!videoFailed && (
        <video
          ref={videoRef}
          src={INTRO_VIDEO_URL}
          autoPlay
          playsInline
          muted={muted}
          preload="auto"
          onTimeUpdate={handleTimeUpdate}
          onEnded={triggerSmoothExit}
          onError={() => setVideoFailed(true)}
          className="fixed inset-0 w-full h-full object-cover bg-[#0b0e11]"
        />
      )}

      {/* Subtle cinema letterbox edge vignette */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(8,10,12,0.52) 0%, rgba(8,10,12,0) 18%, rgba(8,10,12,0) 76%, rgba(8,10,12,0.78) 100%)',
        }}
      />

      {/* Minimalist Top Bar: Audio + Fullscreen + Skip Intro */}
      <div className="relative z-10 flex items-start justify-between p-4 sm:p-6">
        <div className="bg-[#0b0f12]/72 border-l-2 border-[#d4a84f] px-3 py-1.5">
          <div className="font-mono-tabular text-[10px] sm:text-[11px] tracking-[0.2em] text-[#e2b458]">
            {chapterCaption}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!videoFailed && (
            <button
              type="button"
              onClick={toggleSound}
              aria-label={muted ? 'Unmute Intro Audio' : 'Mute Intro Audio'}
              className="h-9 px-3 bg-[#101518]/85 hover:bg-[#1c2429] border border-[#b8a98a]/35 text-xs text-[#ece8df] flex items-center gap-1.5 cursor-pointer"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 text-[#d4a84f]" /> : <Volume2 className="w-3.5 h-3.5 text-[#7ec4a7]" />}
              <span className="hidden sm:inline">{muted ? 'Sound Off' : 'Sound On'}</span>
            </button>
          )}
          {supported && (
            <button
              type="button"
              onClick={toggle}
              aria-label={isFs ? 'Exit Fullscreen' : 'Enter Landscape Fullscreen'}
              className="w-9 h-9 bg-[#101518]/85 hover:bg-[#1c2429] border border-[#b8a98a]/35 text-[#ece8df] flex items-center justify-center cursor-pointer"
            >
              {isFs ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            data-testid="skip-intro-btn"
            onClick={triggerSmoothExit}
            className="h-9 px-4 bg-[#101518]/88 hover:bg-[#c9963b] hover:text-[#101416] border border-[#d4a84f]/55 text-xs font-semibold tracking-wider text-[#f2efe8] uppercase transition-colors cursor-pointer"
          >
            Skip Intro
          </button>
        </div>
      </div>

      {/* Bottom Cinematic Progress Hairline & Enter Button */}
      <div className="fixed inset-x-0 bottom-0 z-10 px-4 sm:px-8 pb-4 sm:pb-6 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-4">
          <div className="font-mono-tabular text-[11px] tracking-[0.18em] text-[#c7cdd1]">
            OMNIVERSE: FRONTLINE · CINEMATIC OPENING
          </div>
          <button
            type="button"
            onClick={triggerSmoothExit}
            className="text-xs font-semibold tracking-wider uppercase text-[#e6ba60] hover:text-[#f8d78e] flex items-center gap-1 cursor-pointer"
          >
            <span>Proceed to Menu</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="w-full h-[2px] bg-[#ffffff]/20 overflow-hidden">
          <div
            className="h-full bg-[#d4a84f] transition-[width] duration-150 ease-linear"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
};

interface MainMenuProps {
  campaign: CampaignProgress;
  loadout: LoadoutState;
  onDeployProvingGrounds: () => void;
  onStartOperation: () => void;
  onOpenCharacterWorkshop: () => void;
  onOpenGunsmith: () => void;
  onOpenSettings: () => void;
  onReplayIntro: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  campaign,
  loadout,
  onDeployProvingGrounds,
  onStartOperation,
  onOpenCharacterWorkshop,
  onOpenGunsmith,
  onOpenSettings,
  onReplayIntro,
}) => {
  const { isFs, supported, toggle } = useFullscreenState();
  const [showAbout, setShowAbout] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);

  const primaryDef = getWeaponById(loadout.primaryWeaponId);
  const secondaryDef = getWeaponById(loadout.secondaryWeaponId);
  const operatorLevel = 1 + campaign.operationCompletions;
  const xpProgress = Math.min(1000, campaign.operationCompletions * 350 + (campaign.guidedTourCompleted ? 250 : 0));

  const menuRowBase =
    'group relative flex items-center justify-between gap-2.5 px-3.5 sm:px-4 py-2 [@media(min-height:560px)]:py-2.5 bg-[#0c1013]/84 hover:bg-[#192026]/92 border border-[#b8a98a]/22 hover:border-[#d4a84f]/65 text-left transition-colors cursor-pointer';

  return (
    <div
      data-testid="main-menu"
      className="fixed inset-0 z-20 pointer-events-none safe-area-inset flex flex-col justify-between px-4 py-3 sm:px-7 sm:py-5 md:px-10 md:py-7"
    >
      {/* Subtle left contrast scrim over calm negative space (never blurs WebGL) */}
      <div
        className="fixed inset-y-0 left-0 w-[56%] sm:w-[44%] md:w-[34%] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8,11,13,0.92) 0%, rgba(8,11,13,0.72) 66%, rgba(8,11,13,0) 100%)',
        }}
      />
      {/* Subtle top-bottom vignette framing */}
      <div
        className="fixed inset-x-0 bottom-0 h-20 pointer-events-none"
        style={{
          background: 'linear-gradient(0deg, rgba(7,9,11,0.88) 0%, rgba(7,9,11,0) 100%)',
        }}
      />

      {/* TOP ROW: Title Logo (Left) + Cam Jones Operator Profile Card (Right) */}
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div className="shrink-0">
          <FrontlineTitleLogo className="w-56 sm:w-72 md:w-[360px] [@media(max-height:460px)]:w-48 h-auto drop-shadow-[0_4px_18px_rgba(0,0,0,0.75)]" />
        </div>

        {/* Right: Cam Jones Player Profile & Quick Actions (Matches Reference 2!) */}
        <div className="pointer-events-auto flex items-start gap-2">
          <div className="flex items-center gap-2.5 bg-[#0c1013]/88 border border-[#b8a98a]/28 px-2.5 py-2 [@media(max-height:460px)]:py-1.5">
            <img
              src={CAM_PORTRAIT_URL}
              alt="Cam Jones"
              referrerPolicy="no-referrer"
              className="w-10 h-10 [@media(max-height:460px)]:w-8 [@media(max-height:460px)]:h-8 object-cover object-top border border-[#d4a84f]/50 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs sm:text-sm font-semibold text-[#f2efe8] leading-tight">
                  Cam Jones
                </span>
                <span className="font-mono-tabular text-[10px] text-[#d4a84f]">
                  LVL {operatorLevel}
                </span>
              </div>
              <div className="font-mono-tabular text-[10px] text-[#a7b2b9] truncate mt-0.5">
                {primaryDef.name} · {secondaryDef.name}
              </div>
              <div className="hidden sm:flex items-center gap-2 mt-1">
                <div className="w-24 h-1 bg-[#ffffff]/15 overflow-hidden">
                  <div
                    className="h-full bg-[#d4a84f]"
                    style={{ width: `${Math.max(8, (xpProgress / 1000) * 100)}%` }}
                  />
                </div>
                <span className="font-mono-tabular text-[9px] text-[#9aa5ac]">
                  {xpProgress} / 1,000 XP
                </span>
              </div>
            </div>
          </div>

          {supported && (
            <button
              type="button"
              onClick={toggle}
              aria-label={isFs ? 'Exit Fullscreen' : 'Enter Landscape Fullscreen'}
              title={isFs ? 'Exit Fullscreen' : 'Full Screen'}
              className="w-9 h-9 bg-[#0c1013]/88 hover:bg-[#192026] border border-[#b8a98a]/28 text-[#e6e9eb] flex items-center justify-center cursor-pointer shrink-0"
            >
              {isFs ? <Minimize2 className="w-4 h-4 text-[#d4a84f]" /> : <Maximize2 className="w-4 h-4 text-[#d4a84f]" />}
            </button>
          )}
        </div>
      </div>

      {/* MIDDLE ROW: Left 7-Item Tactical Menu Stack + Right Operation Briefing Card */}
      <div className="relative z-10 flex items-end justify-between gap-4 my-auto py-1">
        <nav
          aria-label="Main menu"
          className="pointer-events-auto w-full max-w-[330px] [@media(max-height:460px)]:max-w-[360px] flex flex-col gap-1.5 [@media(min-height:640px)]:gap-2"
        >
          {/* 1. CAMPAIGN — Amber-Gold Illuminated Primary Action (Matches Reference 1 & 2) */}
          <button
            type="button"
            data-start="true"
            onClick={onStartOperation}
            className="group relative flex items-center justify-between px-3.5 sm:px-4 py-2.5 [@media(min-height:600px)]:py-3 bg-gradient-to-r from-[#593c14]/92 via-[#2b1f0f]/90 to-[#141416]/84 hover:from-[#744e19] hover:via-[#3a2912] border border-[#e3ad45] shadow-[0_0_20px_rgba(218,160,56,0.28)] text-left transition-all cursor-pointer"
          >
            <span className="absolute inset-y-0 left-0 w-1 bg-[#f0be59]" />
            <span className="flex items-center gap-3 min-w-0">
              <Play className="w-4 h-4 text-[#f3c463] fill-current shrink-0" />
              <span className="min-w-0">
                <span className="block font-display text-base sm:text-lg font-bold tracking-wider text-[#f8f3e8] leading-none">
                  CAMPAIGN
                </span>
                <span className="block text-[11px] text-[#e0c285] mt-0.5 truncate">
                  {campaign.operationCompletions > 0
                    ? `Continue the fight · Best ${Math.round(campaign.operationBestTimeSec ?? 0)}s`
                    : 'Begin Operation: Ridge Line'}
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-[#f0be59] group-hover:translate-x-0.5 transition-transform shrink-0" />
          </button>

          {/* Items 2-7: Single column on desktop/tall viewports, compact 2-col grid on short landscape phones */}
          <div className="grid grid-cols-2 [@media(min-height:540px)]:grid-cols-1 gap-1.5 [@media(min-height:640px)]:gap-1.5">
            {/* 2. PROVING GROUNDS */}
            <button type="button" onClick={onDeployProvingGrounds} className={menuRowBase}>
              <span className="flex items-center gap-2.5 min-w-0">
                <Mountain className="w-4 h-4 text-[#d4a84f] shrink-0" />
                <span className="min-w-0">
                  <span className="block font-display text-sm sm:text-base font-bold tracking-wider text-[#f2efe8] leading-none">
                    PROVING GROUNDS
                  </span>
                  <span className="hidden [@media(min-height:540px)]:block text-[11px] text-[#9aa5ac] mt-0.5">
                    Explore · Test · Train
                  </span>
                </span>
              </span>
            </button>

            {/* 3. CHARACTER WORKSHOP */}
            <button type="button" onClick={onOpenCharacterWorkshop} className={menuRowBase}>
              <span className="flex items-center gap-2.5 min-w-0">
                <User className="w-4 h-4 text-[#6ec4a7] shrink-0" />
                <span className="min-w-0">
                  <span className="block font-display text-sm sm:text-base font-bold tracking-wider text-[#f2efe8] leading-none">
                    CHARACTER WORKSHOP
                  </span>
                  <span className="hidden [@media(min-height:540px)]:block text-[11px] text-[#9aa5ac] mt-0.5">
                    Customize Cam Jones
                  </span>
                </span>
              </span>
            </button>

            {/* 4. GUNSMITH STUDIO */}
            <button type="button" onClick={onOpenGunsmith} className={menuRowBase}>
              <span className="flex items-center gap-2.5 min-w-0">
                <Wrench className="w-4 h-4 text-[#d4a84f] shrink-0" />
                <span className="min-w-0">
                  <span className="block font-display text-sm sm:text-base font-bold tracking-wider text-[#f2efe8] leading-none">
                    GUNSMITH STUDIO
                  </span>
                  <span className="hidden [@media(min-height:540px)]:block text-[11px] text-[#9aa5ac] mt-0.5">
                    Build · Modify · Inspect
                  </span>
                </span>
              </span>
              <span className="hidden [@media(min-height:540px)]:inline font-mono-tabular text-[10px] text-[#8d99a0] shrink-0">
                15
              </span>
            </button>

            {/* 5. SETTINGS */}
            <button type="button" onClick={onOpenSettings} className={menuRowBase}>
              <span className="flex items-center gap-2.5 min-w-0">
                <Settings className="w-4 h-4 text-[#aeb8be] shrink-0" />
                <span className="min-w-0">
                  <span className="block font-display text-sm sm:text-base font-bold tracking-wider text-[#f2efe8] leading-none">
                    SETTINGS
                  </span>
                  <span className="hidden [@media(min-height:540px)]:block text-[11px] text-[#9aa5ac] mt-0.5">
                    Graphics · Controls · Audio
                  </span>
                </span>
              </span>
            </button>

            {/* 6. ABOUT */}
            <button type="button" onClick={() => setShowAbout(true)} className={menuRowBase}>
              <span className="flex items-center gap-2.5 min-w-0">
                <Info className="w-4 h-4 text-[#aeb8be] shrink-0" />
                <span className="min-w-0">
                  <span className="block font-display text-sm sm:text-base font-bold tracking-wider text-[#f2efe8] leading-none">
                    ABOUT
                  </span>
                  <span className="hidden [@media(min-height:540px)]:block text-[11px] text-[#9aa5ac] mt-0.5">
                    Game Info &amp; Reference Specs
                  </span>
                </span>
              </span>
            </button>

            {/* 7. EXIT */}
            <button type="button" onClick={() => setShowExitModal(true)} className={menuRowBase}>
              <span className="flex items-center gap-2.5 min-w-0">
                <Power className="w-4 h-4 text-[#c97468] shrink-0" />
                <span className="min-w-0">
                  <span className="block font-display text-sm sm:text-base font-bold tracking-wider text-[#f2efe8] leading-none">
                    EXIT
                  </span>
                  <span className="hidden [@media(min-height:540px)]:block text-[11px] text-[#9aa5ac] mt-0.5">
                    Replay Intro or Leave
                  </span>
                </span>
              </span>
            </button>
          </div>
        </nav>

        {/* Bottom-Right Operation Briefing Card (Matches Reference 2; hides on compact mobile heights) */}
        <div className="hidden md:block [@media(max-height:540px)]:hidden pointer-events-auto w-72 bg-[#0c1013]/88 border border-[#b8a98a]/30 overflow-hidden shadow-2xl">
          <div className="h-20 relative bg-gradient-to-br from-[#3b2a19] via-[#1c2329] to-[#0e1316] p-3 flex flex-col justify-end border-b border-[#d4a84f]/25">
            <div className="font-mono-tabular text-[10px] tracking-[0.18em] text-[#e0b254] flex items-center gap-1.5">
              <Crosshair className="w-3 h-3" />
              <span>ACTIVE OPERATION · CHAPTER 1</span>
            </div>
            <div className="font-display text-xl font-bold tracking-wider text-[#f4f1ea] leading-tight mt-0.5">
              OPERATION: RIDGE LINE
            </div>
          </div>
          <div className="p-3">
            <p className="text-[11px] text-[#b4bec4] leading-relaxed">
              Cross the Appalachian creek, validate 3 ballistic lab surfaces, clear 6 steel targets,
              and extract at the Ridge Overlook beacon.
            </p>
            <button
              type="button"
              onClick={onStartOperation}
              className="mt-2.5 w-full flex items-center justify-between px-3 py-1.5 bg-[#192127] hover:bg-[#c9963b] hover:text-[#101416] border border-[#d4a84f]/40 text-xs font-semibold text-[#f2efe8] transition-colors cursor-pointer"
            >
              <span>Deploy Briefing</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* BOTTOM FOOTER STRIP (Matches Reference 1 & 2) */}
      <div className="relative z-10 flex items-center justify-between gap-4 text-[10px] sm:text-[11px] text-[#c4cbd0] hud-text-shadow">
        <div className="font-mono-tabular tracking-[0.22em] text-[#e6dfd2] uppercase">
          PREPARE · DEPLOY · SURVIVE
        </div>
        <div className="hidden sm:flex items-center gap-4 text-[#a7b2b9]">
          <span>WASD Move · Mouse Aim · V 1P/3P · E Interact</span>
          <span className="font-mono-tabular text-[#d4a84f]">v1.1 · WebGL / Android Ready</span>
        </div>
      </div>

      {/* ABOUT / REFERENCE SPECS MODAL */}
      {showAbout && (
        <div className="fixed inset-0 z-40 pointer-events-auto bg-[#06080a]/85 flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[88vh] overflow-y-auto bg-[#101518] border border-[#d4a84f]/45 p-5 sm:p-6 text-[#e8ecef] shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#b8a98a]/25 pb-3">
              <div>
                <div className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#d4a84f]">
                  OMNIVERSE: FRONTLINE · FIELD DOSSIER
                </div>
                <h2 className="font-display text-2xl font-bold tracking-wider mt-0.5">
                  ABOUT &amp; VISUAL RECONSTRUCTION SPECS
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAbout(false)}
                aria-label="Close About"
                className="p-1.5 bg-[#1b2328] hover:bg-[#263138] text-[#cfd6da] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs text-[#c5cdd2] leading-relaxed">
              <p>
                <strong className="text-[#f2efe8]">OmniVerse: FRONTLINE</strong> is a grounded 3D
                tactical experience set in the Appalachian Proving Grounds. Play as{' '}
                <strong className="text-[#f2efe8]">Cam Jones</strong> across third-person and
                first-person perspectives, customize gear in the Character Workshop, and inspect 15
                modular weapon platforms in the Gunsmith Studio.
              </p>

              <div className="bg-[#0b0f12] border border-[#b8a98a]/20 p-3">
                <div className="font-mono-tabular text-[11px] text-[#d4a84f] mb-2">
                  VERIFIED M4A1 EXTERIOR VISUAL MODELING DIMENSIONS
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono-tabular text-[11px]">
                  {M4A1_REFERENCE_SHEET.map((entry) => (
                    <div key={entry.key} className="flex justify-between gap-2 border-b border-[#ffffff]/8 pb-1">
                      <span className="text-[#9aa5ac] uppercase">{entry.key.replace(/_/g, ' ')}</span>
                      <span className="text-[#f0ece3]">{entry.imperialLabel}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#0b0f12] border border-[#b8a98a]/20 p-3">
                <div className="font-mono-tabular text-[11px] text-[#7ec4a7] mb-1">
                  ANDROID / MOTO G PLAY 2024 OPTIMIZATION
                </div>
                <p>
                  Includes Low / Medium / High texture resolution scaling (256px–768px), mipmapped
                  canvas PBR maps, GPU-instanced vegetation &amp; Picatinny rails, zero backdrop-blur
                  over WebGL, and full landscape touch controls. Open <strong>Settings</strong> to
                  view live FPS, draw calls, and memory telemetry on your target device.
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowAbout(false)}
                className="px-4 py-2 bg-[#c9963b] hover:bg-[#dca747] text-[#101416] text-xs font-semibold tracking-wider uppercase cursor-pointer"
              >
                Close Dossier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXIT / REPLAY INTRO MODAL */}
      {showExitModal && (
        <div className="fixed inset-0 z-40 pointer-events-auto bg-[#06080a]/85 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#101518] border border-[#b8a98a]/35 p-5 text-[#e8ecef] shadow-2xl">
            <h2 className="font-display text-2xl font-bold tracking-wider">LEAVE FRONTEND?</h2>
            <p className="text-xs text-[#aeb8be] mt-2 leading-relaxed">
              Your Cam Jones appearance, Gunsmith Studio builds, and Operation progress are saved
              automatically.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowExitModal(false);
                  onReplayIntro();
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#c9963b] hover:bg-[#dca747] text-[#101416] text-xs font-semibold tracking-wider uppercase cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Replay 15s Cinematic Intro</span>
              </button>
              <button
                type="button"
                onClick={() => setShowExitModal(false)}
                className="w-full px-4 py-2 bg-[#1a2227] hover:bg-[#253037] border border-[#b8a98a]/30 text-xs font-medium text-[#e8ecef] cursor-pointer"
              >
                Return to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
