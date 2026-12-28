import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Eye,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sun,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CamAppearance,
  CharacterAnimPreset,
  FacialExpression,
  SavedOutfit,
  WorkshopCameraView,
  WorkshopLightingPreset,
} from '../types/game';
import { getWeaponById } from '../data/weapons';
import { getWorkshopWeaponGroups, resolveWorkshopPoseSelection } from '../engine/workshopCatalog';

interface CharacterWorkshopOverlayProps {
  appearance: CamAppearance;
  savedOutfits: SavedOutfit[];
  animPreset: CharacterAnimPreset;
  animPaused: boolean;
  animScrub01: number | null;
  animSpeed: number;
  animLoop: boolean;
  workshopWeaponId: string;
  priorWorkshopWeaponId: string | null;
  adsPreview: boolean;
  lighting: WorkshopLightingPreset;
  skeletonVisible: boolean;
  returnLabel: string;
  onUpdateAppearance: (patch: Partial<CamAppearance>) => void;
  onSelectAnim: (preset: CharacterAnimPreset) => void;
  onToggleAnimPaused: () => void;
  onScrubAnim: (phase01: number | null) => void;
  onSelectAnimSpeed: (speed: number) => void;
  onToggleAnimLoop: () => void;
  onSelectWorkshopWeapon: (weaponId: string, rememberPrior?: boolean) => void;
  onRestorePriorWeapon: () => void;
  onToggleAdsPreview: () => void;
  onTriggerFirePreview: () => void;
  onSelectLighting: (preset: WorkshopLightingPreset) => void;
  onSelectCameraView: (view: WorkshopCameraView) => void;
  onToggleSkeleton: () => void;
  onZoom: (delta: number) => void;
  onSaveOutfit: (name: string) => void;
  onLoadOutfit: (outfit: SavedOutfit) => void;
  onExit: () => void;
}

type WorkshopTab = 'camera' | 'face' | 'gear' | 'animations' | 'outfits';

export const CharacterWorkshopOverlay: React.FC<CharacterWorkshopOverlayProps> = ({
  appearance,
  savedOutfits,
  animPreset,
  animPaused,
  animScrub01,
  animSpeed,
  animLoop,
  workshopWeaponId,
  priorWorkshopWeaponId,
  adsPreview,
  lighting,
  skeletonVisible,
  returnLabel,
  onUpdateAppearance,
  onSelectAnim,
  onToggleAnimPaused,
  onScrubAnim,
  onSelectAnimSpeed,
  onToggleAnimLoop,
  onSelectWorkshopWeapon,
  onRestorePriorWeapon,
  onToggleAdsPreview,
  onTriggerFirePreview,
  onSelectLighting,
  onSelectCameraView,
  onToggleSkeleton,
  onZoom,
  onSaveOutfit,
  onLoadOutfit,
  onExit,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkshopTab>('face');
  const [outfitName, setOutfitName] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const weaponGroups = useMemo(() => getWorkshopWeaponGroups(), []);
  const poseCompatibility = useMemo(
    () => resolveWorkshopPoseSelection(animPreset, workshopWeaponId),
    [animPreset, workshopWeaponId]
  );
  const priorWeaponName = priorWorkshopWeaponId ? getWeaponById(priorWorkshopWeaponId).name : null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = outfitName.trim();
    if (!trimmed) return;
    onSaveOutfit(trimmed);
    setOutfitName('');
    setSaveNotice(`Saved "${trimmed}"`);
    setTimeout(() => setSaveNotice(null), 2200);
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none safe-area-inset flex flex-col justify-between p-3 sm:p-4 md:p-5">
      {/* Minimal Top Bar: Back + Title + Orbit/Zoom/Skeleton Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2.5 bg-[#101518]/88 border border-[#b8a98a]/25 px-3 py-1.5 sm:px-3.5 sm:py-2">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#e6e9eb] hover:text-[#d4a84f] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{returnLabel}</span>
          </button>
          <span className="text-[#566168]" aria-hidden="true">|</span>
          <div className="flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-[#6ec4a7]" />
            <span className="font-display text-base sm:text-lg font-bold tracking-wide text-[#f2efe8]">
              CAM JONES WORKSHOP
            </span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 bg-[#101518]/86 border border-[#b8a98a]/20 px-2.5 py-1.5 text-xs text-[#b8c2c8]">
          <span className="hidden lg:inline mr-1">Drag to Orbit · Scroll/Pinch Zoom</span>
          <button
            type="button"
            onClick={() => onZoom(-0.35)}
            aria-label="Zoom In"
            title="Zoom In"
            className="w-7 h-7 bg-[#1c2328] hover:bg-[#273138] text-[#e6e9eb] flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onZoom(0.35)}
            aria-label="Zoom Out"
            title="Zoom Out"
            className="w-7 h-7 bg-[#1c2328] hover:bg-[#273138] text-[#e6e9eb] flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleSkeleton}
            className={`px-2.5 h-7 text-xs font-medium transition-colors cursor-pointer ${
              skeletonVisible
                ? 'bg-[#c9963b] text-[#111416]'
                : 'bg-[#1c2328] text-[#d5dce0] hover:bg-[#273138]'
            }`}
          >
            {skeletonVisible ? 'Hide Rig' : 'Skeleton'}
          </button>
        </div>
      </div>

      {/* Responsive Inspector Dock: Right-Side Panel on Short Landscape Phones, Bottom Dock on Taller Viewports */}
      <div className="flex flex-col items-center w-full [@media(max-height:520px)]:fixed [@media(max-height:520px)]:top-14 [@media(max-height:520px)]:bottom-3 [@media(max-height:520px)]:right-3 [@media(max-height:520px)]:w-auto [@media(max-height:520px)]:flex-row [@media(max-height:520px)]:items-start">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-1.5 bg-[#101518]/92 border border-b-0 [@media(max-height:520px)]:border-b [@media(max-height:520px)]:border-r-0 border-[#b8a98a]/30 text-xs font-medium text-[#dce2e6] hover:text-[#e8c373] cursor-pointer shrink-0"
        >
          <span className="[@media(max-height:520px)]:hidden">
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </span>
          <span className="hidden [@media(max-height:520px)]:inline">
            {dockCollapsed ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </span>
          <span>{dockCollapsed ? 'Controls' : 'Hide'}</span>
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-[940px] [@media(max-height:520px)]:w-[320px] [@media(max-height:520px)]:max-h-full [@media(max-height:520px)]:overflow-y-auto bg-[#101518]/94 border border-[#b8a98a]/30 p-3 sm:p-3.5 shadow-2xl">
            {/* Tab Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#b8a98a]/20">
              <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Character Workshop Tabs">
                {(
                  [
                    ['face', 'Face & Beard'],
                    ['gear', 'Clothing & Gear'],
                    ['animations', 'Animations'],
                    ['camera', 'Views & Lighting'],
                    ['outfits', 'Saved Outfits'],
                  ] as Array<[WorkshopTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === id}
                    onClick={() => setActiveTab(id)}
                    className={`px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === id
                        ? 'bg-[#c9963b] text-[#111416]'
                        : 'bg-[#1a2125] text-[#cbd2d6] hover:bg-[#252e34]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectCameraView('face_closeup')}
                  className="px-2.5 py-1.5 text-xs bg-[#1a2125] hover:bg-[#252e34] text-[#dce2e6] flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-[#6ec4a7]" />
                  <span>Face Close-Up</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectCameraView('full_front')}
                  className="px-2.5 py-1.5 text-xs bg-[#1a2125] hover:bg-[#252e34] text-[#dce2e6] cursor-pointer"
                >
                  Full Body
                </button>
              </div>
            </div>

            {/* Tab Panels */}
            {activeTab === 'face' && (
              <div className="grid grid-cols-1 md:grid-cols-4 [@media(max-height:520px)]:grid-cols-1 gap-2.5 sm:gap-3 text-xs">
                <div>
                  <div className="text-[#9aa5ac] mb-1 font-medium">Glasses</div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdateAppearance({ glassesEnabled: !appearance.glassesEnabled })}
                      className={`px-3 py-1.5 font-medium cursor-pointer shrink-0 ${
                        appearance.glassesEnabled
                          ? 'bg-[#c9963b] text-[#111416]'
                          : 'bg-[#1a2125] text-[#cbd2d6]'
                      }`}
                    >
                      {appearance.glassesEnabled ? 'Glasses On' : 'Glasses Off'}
                    </button>
                    {appearance.glassesEnabled && (
                      <select
                        aria-label="Glasses frame finish"
                        value={appearance.glassesFrame}
                        onChange={(e) =>
                          onUpdateAppearance({
                            glassesFrame: e.target.value as CamAppearance['glassesFrame'],
                          })
                        }
                        className="flex-1 min-w-[110px] bg-[#1a2125] border border-[#b8a98a]/25 px-2 py-1.5 text-[#e6e9eb]"
                      >
                        <option value="matte_black">Black Rect</option>
                        <option value="gunmetal">Gunmetal</option>
                        <option value="tortoise">Dark Tortoise</option>
                      </select>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[#9aa5ac] mb-1.5 font-medium">Auburn Beard</div>
                  <select
                    aria-label="Beard style"
                    value={appearance.beardStyle}
                    onChange={(e) =>
                      onUpdateAppearance({ beardStyle: e.target.value as CamAppearance['beardStyle'] })
                    }
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-1.5 text-[#e6e9eb]"
                  >
                    <option value="full_auburn">Full Layered Auburn</option>
                    <option value="heavy_rugged">Heavy Field Rugged</option>
                    <option value="trimmed_auburn">Trimmed Auburn</option>
                  </select>
                </div>

                <div>
                  <div className="text-[#9aa5ac] mb-1.5 font-medium">Skin Tone</div>
                  <select
                    aria-label="Skin tone"
                    value={appearance.skinTone}
                    onChange={(e) =>
                      onUpdateAppearance({ skinTone: e.target.value as CamAppearance['skinTone'] })
                    }
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-1.5 text-[#e6e9eb]"
                  >
                    <option value="fair_warm">Fair Warm</option>
                    <option value="weathered_tan">Weathered Tan</option>
                    <option value="olive_field">Field Olive</option>
                  </select>
                </div>

                <div>
                  <div className="text-[#9aa5ac] mb-1.5 font-medium">Facial Expression</div>
                  <select
                    aria-label="Facial expression"
                    value={appearance.expression}
                    onChange={(e) =>
                      onUpdateAppearance({ expression: e.target.value as FacialExpression })
                    }
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-1.5 text-[#e6e9eb]"
                  >
                    <option value="focused">Focused</option>
                    <option value="neutral">Neutral</option>
                    <option value="stern">Stern</option>
                    <option value="determined">Determined</option>
                    <option value="alert">Alert</option>
                    <option value="relaxed">Relaxed</option>
                  </select>
                </div>
              </div>
            )}

            {activeTab === 'gear' && (
              <div className="grid grid-cols-2 md:grid-cols-6 [@media(max-height:520px)]:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[#9aa5ac] mb-1" htmlFor="cam-shirt">Combat Top</label>
                  <select
                    id="cam-shirt"
                    value={appearance.shirtStyle}
                    onChange={(e) => onUpdateAppearance({ shirtStyle: e.target.value as CamAppearance['shirtStyle'] })}
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2 py-1.5 text-[#e6e9eb]"
                  >
                    <option value="combat_od">OD Green Combat</option>
                    <option value="combat_multicam">Woodland Camo</option>
                    <option value="henley_charcoal">Charcoal Henley</option>
                    <option value="field_tan">Field Tan Shirt</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#9aa5ac] mb-1" htmlFor="cam-vest">Plate Carrier</label>
                  <select
                    id="cam-vest"
                    value={appearance.vestStyle}
                    onChange={(e) => onUpdateAppearance({ vestStyle: e.target.value as CamAppearance['vestStyle'] })}
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2 py-1.5 text-[#e6e9eb]"
                  >
                    <option value="plate_carrier_coyote">Coyote Carrier</option>
                    <option value="plate_carrier_ranger">Ranger Carrier</option>
                    <option value="chest_rig_black">Black Chest Rig</option>
                    <option value="none">No Armor</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#9aa5ac] mb-1" htmlFor="cam-pants">Trousers</label>
                  <select
                    id="cam-pants"
                    value={appearance.pantsStyle}
                    onChange={(e) => onUpdateAppearance({ pantsStyle: e.target.value as CamAppearance['pantsStyle'] })}
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2 py-1.5 text-[#e6e9eb]"
                  >
                    <option value="tactical_khaki">Tactical Khaki</option>
                    <option value="tactical_ranger">Ranger Green</option>
                    <option value="tactical_charcoal">Charcoal Ripstop</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#9aa5ac] mb-1" htmlFor="cam-gloves">Gloves</label>
                  <select
                    id="cam-gloves"
                    value={appearance.glovesStyle}
                    onChange={(e) => onUpdateAppearance({ glovesStyle: e.target.value as CamAppearance['glovesStyle'] })}
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2 py-1.5 text-[#e6e9eb]"
                  >
                    <option value="mechanix_black">Black Tactical</option>
                    <option value="coyote_leather">Coyote Leather</option>
                    <option value="fingerless_olive">Olive Field</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#9aa5ac] mb-1" htmlFor="cam-boots">Boots</label>
                  <select
                    id="cam-boots"
                    value={appearance.bootsStyle}
                    onChange={(e) => onUpdateAppearance({ bootsStyle: e.target.value as CamAppearance['bootsStyle'] })}
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2 py-1.5 text-[#e6e9eb]"
                  >
                    <option value="coyote_suede">Coyote Suede</option>
                    <option value="black_tactical">Black Duty</option>
                    <option value="weathered_brown">Weathered Brown</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#9aa5ac] mb-1" htmlFor="cam-head">Headgear</label>
                  <select
                    id="cam-head"
                    value={appearance.headgear}
                    onChange={(e) => onUpdateAppearance({ headgear: e.target.value as CamAppearance['headgear'] })}
                    className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2 py-1.5 text-[#e6e9eb]"
                  >
                    <option value="none">None (Shaved)</option>
                    <option value="comms_headset">Comms Headset</option>
                    <option value="tactical_cap">Field Cap</option>
                  </select>
                </div>
              </div>
            )}

            {activeTab === 'animations' && (
              <div className="space-y-2.5 text-xs">
                {/* Animation Review Harness: Play/Pause, Scrub Timeline & Weapon Category Switcher */}
                <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-[#b8a98a]/20">
                  <button
                    type="button"
                    onClick={onToggleAnimPaused}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#1a2125] hover:bg-[#273138] text-[#eef0f2] font-medium cursor-pointer"
                  >
                    {animPaused ? <Play className="w-3.5 h-3.5 text-[#6ec4a7]" /> : <Pause className="w-3.5 h-3.5 text-[#d4a84f]" />}
                    <span>{animPaused ? 'Play' : 'Pause'}</span>
                  </button>

                  <label className="flex items-center gap-2 flex-1 min-w-[170px] text-[#b8c2c8]">
                    <span className="whitespace-nowrap font-medium">
                      Scrub {animScrub01 != null ? `${Math.round(animScrub01 * 100)}%` : 'Live'}
                    </span>
                    <input
                      type="range"
                      aria-label="Animation Timeline Scrub"
                      min={0}
                      max={100}
                      value={animScrub01 != null ? Math.round(animScrub01 * 100) : 0}
                      onChange={(e) => onScrubAnim(Number(e.target.value) / 100)}
                      className="w-full accent-[#c9963b] cursor-pointer"
                    />
                  </label>

                  {animScrub01 != null && (
                    <button
                      type="button"
                      onClick={() => onScrubAnim(null)}
                      aria-label="Resume Live Playback"
                      className="flex items-center gap-1 px-2 py-1.5 bg-[#1a2125] hover:bg-[#273138] text-[#dce2e6] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Live</span>
                    </button>
                  )}

                  <div className="flex items-center gap-1" role="group" aria-label="Playback Speed">
                    {[0.25, 0.5, 1, 1.5].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => onSelectAnimSpeed(spd)}
                        className={`px-2 py-1 text-[11px] font-mono-tabular cursor-pointer ${
                          animSpeed === spd
                            ? 'bg-[#c9963b] text-[#111416] font-semibold'
                            : 'bg-[#1a2125] text-[#cbd2d6] hover:bg-[#273138]'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={onToggleAnimLoop}
                    className={`px-2 py-1 text-[11px] font-medium cursor-pointer ${
                      animLoop
                        ? 'bg-[#29433a] text-[#e4f7ef] border border-[#6ec4a7]/40'
                        : 'bg-[#1a2125] text-[#cbd2d6] border border-[#b8a98a]/20'
                    }`}
                  >
                    {animLoop ? 'Loop: On' : 'Loop: Once'}
                  </button>

                  <select
                    aria-label="Workshop Weapon Selector"
                    value={workshopWeaponId}
                    onChange={(e) => onSelectWorkshopWeapon(e.target.value, false)}
                    className="bg-[#1a2125] border border-[#b8a98a]/25 px-2.5 py-1.5 text-[#eef0f2]"
                  >
                    {weaponGroups.map((group) => (
                      <optgroup key={group.category} label={group.label}>
                        {group.weapons.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.caliberLabel})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={onToggleAdsPreview}
                    aria-pressed={adsPreview}
                    className={`flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                      adsPreview
                        ? 'bg-[#c9963b] text-[#111416]'
                        : 'bg-[#1a2125] text-[#dce2e6] hover:bg-[#273138] border border-[#b8a98a]/20'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>{adsPreview ? 'ADS Preview: On' : 'ADS Preview'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onTriggerFirePreview}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#2e2018] hover:bg-[#422c1f] border border-[#d48b3b]/45 text-[#f6d099] cursor-pointer"
                  >
                    <Flame className="w-3.5 h-3.5 text-[#f2a649]" />
                    <span>Fire Preview</span>
                  </button>
                </div>

                {/* Non-destructive Pose Compatibility Notice (never silently overwrites selected weapon) */}
                {(poseCompatibility.compatibilityNotice || priorWeaponName) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-[#182124] border border-[#58b89b]/35 text-[11px] text-[#cfe0e6]">
                    <span>
                      {poseCompatibility.compatibilityNotice ??
                        `Switched preview weapon temporarily. Campaign loadout unchanged.`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {poseCompatibility.recommendedWeaponId &&
                        poseCompatibility.recommendedWeaponId !== workshopWeaponId && (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectWorkshopWeapon(poseCompatibility.recommendedWeaponId!, true)
                            }
                            className="px-2 py-0.5 bg-[#29433a] hover:bg-[#34564a] text-[#e4f7ef] font-semibold cursor-pointer"
                          >
                            Switch to M40A5
                          </button>
                        )}
                      {priorWeaponName && (
                        <button
                          type="button"
                          onClick={onRestorePriorWeapon}
                          className="px-2 py-0.5 bg-[#252e34] hover:bg-[#323e46] text-[#e6e9eb] font-semibold cursor-pointer"
                        >
                          Restore {priorWeaponName}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Full Locomotion, Handling & Sniper Animation Study Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['idle', 'Idle & Breath'],
                      ['walk', 'Walk'],
                      ['jog', 'Jog'],
                      ['sprint', 'Sprint'],
                      ['crouch', 'Crouch'],
                      ['kneel', 'Kneel'],
                      ['prone', 'Prone'],
                      ['jump', 'Jump'],
                      ['interact', 'Interact'],
                      ['swim', 'Swim'],
                      ['weapon_ready', 'Weapon Ready'],
                      ['weapon_aim', 'Weapon Aim'],
                      ['reload', 'Weapon Reload'],
                      ['sniper_stand', 'Sniper Stand'],
                      ['sniper_kneel', 'Sniper Kneel'],
                      ['sniper_prone', 'Sniper Prone'],
                      ['weather_react', 'Rain Reaction'],
                    ] as Array<[CharacterAnimPreset, string]>
                  ).map(([presetId, label]) => (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => onSelectAnim(presetId)}
                      className={`px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        animPreset === presetId
                          ? 'bg-[#c9963b] text-[#111416]'
                          : presetId.startsWith('sniper_')
                            ? 'bg-[#1f2924] text-[#b8dfc8] hover:bg-[#2a3831]'
                            : 'bg-[#1a2125] text-[#cbd2d6] hover:bg-[#252e34]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'camera' && (
              <div className="grid grid-cols-1 md:grid-cols-2 [@media(max-height:520px)]:grid-cols-1 gap-3 text-xs">
                <div>
                  <div className="text-[#9aa5ac] mb-1.5 font-medium">Inspection Camera Angles</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['full_front', 'Front Full'],
                        ['three_quarter', '3/4 Hero'],
                        ['side_profile', 'Side Profile'],
                        ['rear_gear', 'Rear Gear'],
                        ['upper_body', 'Upper Body'],
                        ['face_closeup', 'Face & Skin'],
                      ] as Array<[WorkshopCameraView, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onSelectCameraView(id)}
                        className="px-2.5 py-1.5 bg-[#1a2125] hover:bg-[#273138] text-[#dce2e6] cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[#9aa5ac] mb-1.5 font-medium flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-[#d4a84f]" />
                    <span>Lighting Presets &amp; Rig Overlay</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['studio_neutral', 'Studio'],
                        ['appalachian_day', 'Daylight'],
                        ['golden_ridge', 'Golden Hour'],
                        ['tactical_night', 'Night Ops'],
                        ['overcast_rain', 'Overcast'],
                      ] as Array<[WorkshopLightingPreset, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onSelectLighting(id)}
                        className={`px-2.5 py-1.5 cursor-pointer ${
                          lighting === id
                            ? 'bg-[#c9963b] text-[#111416] font-semibold'
                            : 'bg-[#1a2125] text-[#cbd2d6] hover:bg-[#273138]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={onToggleSkeleton}
                      className={`px-2.5 py-1.5 cursor-pointer ${
                        skeletonVisible
                          ? 'bg-[#58b89b] text-[#111416] font-semibold'
                          : 'bg-[#1a2125] text-[#cbd2d6] hover:bg-[#273138]'
                      }`}
                    >
                      {skeletonVisible ? 'Skeleton: On' : 'Skeleton: Off'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'outfits' && (
              <div className="flex flex-col md:flex-row [@media(max-height:520px)]:flex-col items-stretch md:items-center [@media(max-height:520px)]:items-stretch justify-between gap-3 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  {savedOutfits.map((outfit) => (
                    <button
                      key={outfit.id}
                      type="button"
                      onClick={() => onLoadOutfit(outfit)}
                      className="px-3 py-1.5 bg-[#1a2125] hover:bg-[#273138] border border-[#b8a98a]/25 text-[#e6e9eb] cursor-pointer"
                    >
                      {outfit.name}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleSave} className="flex items-center gap-2 shrink-0">
                  <input
                    type="text"
                    value={outfitName}
                    onChange={(e) => setOutfitName(e.target.value)}
                    placeholder="New outfit name..."
                    aria-label="New outfit name"
                    className="bg-[#181f23] border border-[#b8a98a]/30 px-2.5 py-1.5 text-xs text-[#eef0f2] w-44"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#c9963b] hover:bg-[#dba648] text-[#111416] font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </button>
                  {saveNotice && <span className="text-[#6ec4a7]">{saveNotice}</span>}
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
