import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Layers,
  RotateCcw,
  Save,
  Scale,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ATTACHMENTS,
  compareWeaponConfigs,
  computeWeaponMetrics,
  createDefaultWeaponConfig,
  getWeaponById,
  validateWeaponConfiguration,
  WEAPON_FINISHES,
  WEAPONS,
} from '../data/weapons';
import {
  AttachmentSlot,
  LoadoutState,
  SavedWeaponPreset,
  WeaponCategory,
  WeaponConfiguration,
  WeaponFinishId,
} from '../types/game';
import { GunsmithAnimMode } from '../engine/FrontlineEngine';
import { buildActiveSightMeta } from '../engine/weapons/sightAlignment';

interface GunsmithStudioOverlayProps {
  selectedWeaponId: string;
  weaponConfigs: Record<string, WeaponConfiguration>;
  savedPresets: SavedWeaponPreset[];
  loadout: LoadoutState;
  explodeAmount: number;
  animMode: GunsmithAnimMode;
  returnLabel: string;
  onSelectWeapon: (weaponId: string) => void;
  onUpdateWeaponConfig: (config: WeaponConfiguration) => void;
  onEquipToLoadout: (slot: 'primary' | 'secondary' | 'precision', weaponId: string) => void;
  onSavePreset: (name: string, config: WeaponConfiguration) => void;
  onSetExplode: (amount: number) => void;
  onSetAnimMode: (mode: GunsmithAnimMode) => void;
  onZoom: (delta: number) => void;
  onResetCamera: () => void;
  onExit: () => void;
}

type GunsmithTab = 'library' | 'attachments' | 'finish' | 'inspect' | 'compare';

const SLOT_LABELS: Record<AttachmentSlot, string> = {
  barrel: 'Barrel',
  muzzle: 'Muzzle',
  optic: 'Optic',
  handguard: 'Handguard',
  underbarrel: 'Accessory',
  magazine: 'Magazine',
  stock: 'Stock',
  grip: 'Grip',
};

export const GunsmithStudioOverlay: React.FC<GunsmithStudioOverlayProps> = ({
  selectedWeaponId,
  weaponConfigs,
  savedPresets,
  loadout,
  explodeAmount,
  animMode,
  returnLabel,
  onSelectWeapon,
  onUpdateWeaponConfig,
  onEquipToLoadout,
  onSavePreset,
  onSetExplode,
  onSetAnimMode,
  onZoom,
  onResetCamera,
  onExit,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<GunsmithTab>('library');
  const [catFilter, setCatFilter] = useState<WeaponCategory | 'all'>('all');
  const [presetName, setPresetName] = useState('');
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const [comparePresetId, setComparePresetId] = useState<string>('default');

  const weaponDef = getWeaponById(selectedWeaponId);
  const activeConfig =
    weaponConfigs[selectedWeaponId] ?? createDefaultWeaponConfig(weaponDef);
  const metrics = computeWeaponMetrics(activeConfig);
  const activeOptic = activeConfig.attachments.optic
    ? ATTACHMENTS[activeConfig.attachments.optic]
    : undefined;
  const sightMeta = buildActiveSightMeta(
    activeConfig.attachments.optic,
    activeOptic?.visualStyle,
    weaponDef.category
  );

  const filteredWeapons =
    catFilter === 'all'
      ? WEAPONS
      : WEAPONS.filter((w) => w.category === catFilter);

  const handleAttachmentChange = (slot: AttachmentSlot, attachmentId: string) => {
    const candidate: WeaponConfiguration = {
      ...activeConfig,
      attachments: { ...activeConfig.attachments, [slot]: attachmentId },
    };
    const res = validateWeaponConfiguration(candidate);
    onUpdateWeaponConfig(res.sanitized);
    if (res.issues.length > 0) {
      setValidationMsg(res.issues[0]);
      setTimeout(() => setValidationMsg(null), 2600);
    }
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed, activeConfig);
    setPresetName('');
    setValidationMsg(`Saved preset "${trimmed}"`);
    setTimeout(() => setValidationMsg(null), 2200);
  };

  const compareBaseline: WeaponConfiguration =
    comparePresetId === 'default'
      ? createDefaultWeaponConfig(weaponDef)
      : savedPresets.find((p) => p.id === comparePresetId)?.config ??
        createDefaultWeaponConfig(weaponDef);

  const comparison = compareWeaponConfigs(compareBaseline, activeConfig);

  const isEquippedIn =
    loadout.primaryWeaponId === selectedWeaponId
      ? 'Primary'
      : loadout.secondaryWeaponId === selectedWeaponId
        ? 'Secondary'
        : loadout.precisionWeaponId === selectedWeaponId
          ? 'Precision'
          : null;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none safe-area-inset flex flex-col justify-between p-3 sm:p-4 md:p-5">
      {/* Compact Top Bar: Back, Active Weapon Spec, Live Stats Strip */}
      <div className="flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2.5 bg-[#101518]/92 border border-[#b8a98a]/25 px-3 py-1.5 sm:px-3.5 sm:py-2 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#e6e9eb] hover:text-[#d4a84f] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{returnLabel}</span>
          </button>
          <span className="text-[#566168]" aria-hidden="true">|</span>
          <div className="flex items-center gap-1.5 min-w-0">
            <Wrench className="w-3.5 h-3.5 text-[#d4a84f] shrink-0" />
            <span className="font-display text-base sm:text-lg font-bold tracking-wide text-[#f2efe8] truncate">
              {weaponDef.name}
            </span>
            <span className="text-xs text-[#9aa5ac] hidden md:inline truncate">
              {weaponDef.manufacturer} · {weaponDef.caliberLabel}
            </span>
          </div>
        </div>

        {/* Compact Static Spec Readout + Zoom */}
        <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3.5 bg-[#101518]/90 border border-[#b8a98a]/25 px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs shrink-0">
          <div className="hidden sm:block">
            <span className="text-[#8e9aa2] mr-1">Wt</span>
            <span className="font-mono-tabular text-[#eef0f2] font-semibold">
              {metrics.weightKg.toFixed(1)}kg
            </span>
          </div>
          <div>
            <span className="text-[#8e9aa2] mr-1">Hnd</span>
            <span className="font-mono-tabular text-[#eef0f2] font-semibold">{metrics.handling}</span>
          </div>
          <div>
            <span className="text-[#8e9aa2] mr-1">Stb</span>
            <span className="font-mono-tabular text-[#eef0f2] font-semibold">{metrics.stability}</span>
          </div>
          <div>
            <span className="text-[#8e9aa2] mr-1">Rng</span>
            <span className="font-mono-tabular text-[#eef0f2] font-semibold">{metrics.range}</span>
          </div>
          <div>
            <span className="text-[#8e9aa2] mr-1">Mag</span>
            <span className="font-mono-tabular text-[#d4a84f] font-semibold">
              {metrics.effectiveMagCapacity}
            </span>
          </div>
          <div className="flex items-center gap-1 pl-1 border-l border-[#b8a98a]/20">
            <button
              type="button"
              onClick={() => onZoom(-0.18)}
              aria-label="Zoom In"
              className="w-6 h-6 bg-[#1a2125] hover:bg-[#273138] text-[#e6e9eb] flex items-center justify-center cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onZoom(0.18)}
              aria-label="Zoom Out"
              className="w-6 h-6 bg-[#1a2125] hover:bg-[#273138] text-[#e6e9eb] flex items-center justify-center cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {validationMsg && (
        <div className="self-center bg-[#182126]/95 border border-[#c9963b]/50 px-4 py-1.5 text-xs text-[#f0d089]">
          {validationMsg}
        </div>
      )}

      {animMode === 'ads_sight' && !validationMsg && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-20 pointer-events-none bg-[#101518]/88 border border-[#6ec4a7]/45 px-3.5 py-1.5 text-xs text-[#e6f4ef] flex items-center gap-2.5 whitespace-nowrap">
          <Crosshair className="w-3.5 h-3.5 text-[#6ec4a7]" />
          <span className="font-semibold">ADS Sight Alignment Test</span>
          <span className="text-[#566168]" aria-hidden="true">|</span>
          <span className="font-mono-tabular text-[#d4a84f]">
            {activeOptic?.name ?? 'Iron Sights'}
          </span>
          <span className="text-[#9aa5ac] hidden sm:inline">
            {sightMeta.magnification}x · FOV {sightMeta.adsFov}° · Relief {Math.round(sightMeta.eyeReliefM * 100)}cm
          </span>
        </div>
      )}

      {/* Responsive Inspector Dock: Right-Side Drawer on Short Landscape, Bottom Dock on Desktop */}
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
          <div className="pointer-events-auto w-full max-w-[980px] [@media(max-height:520px)]:w-[340px] [@media(max-height:520px)]:max-h-full [@media(max-height:520px)]:overflow-y-auto bg-[#101518]/94 border border-[#b8a98a]/30 p-3 sm:p-3.5 shadow-2xl">
            {/* Tabs + Loadout Assignment */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#b8a98a]/20">
              <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Gunsmith Studio Tabs">
                {(
                  [
                    ['library', `Weapon Library (${WEAPONS.length})`],
                    ['attachments', `Attachments (${weaponDef.supportedSlots.length})`],
                    ['finish', 'Finish & Wear'],
                    ['inspect', 'Explode & Preview'],
                    ['compare', 'Presets & Compare'],
                  ] as Array<[GunsmithTab, string]>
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

              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => onSetAnimMode(animMode === 'ads_sight' ? 'idle' : 'ads_sight')}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 border font-medium cursor-pointer ${
                    animMode === 'ads_sight'
                      ? 'bg-[#58b89b] text-[#111416] border-[#96e8ce]'
                      : 'bg-[#1a2125] hover:bg-[#273138] text-[#e6e9eb] border-[#b8a98a]/25'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>{animMode === 'ads_sight' ? 'Exit ADS Sight' : 'ADS Sight Test'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onEquipToLoadout(
                      weaponDef.category === 'handgun'
                        ? 'secondary'
                        : weaponDef.category === 'precision'
                          ? 'precision'
                          : 'primary',
                      weaponDef.id
                    )
                  }
                  className="px-3 py-1.5 bg-[#29433a] hover:bg-[#345448] border border-[#6ec4a7]/40 text-[#e4f7ef] font-medium cursor-pointer"
                >
                  {isEquippedIn ? `Equipped (${isEquippedIn})` : 'Equip to Loadout'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (animMode === 'ads_sight') onSetAnimMode('idle');
                    onResetCamera();
                  }}
                  aria-label="Reset camera view"
                  className="p-1.5 bg-[#1a2125] hover:bg-[#273138] text-[#cbd2d6] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 1. WEAPON LIBRARY (17 Models with category filtering) */}
            {activeTab === 'library' && (
              <div>
                <div className="flex flex-wrap items-center gap-1.5 mb-2.5 text-xs">
                  {(
                    [
                      ['all', `All (${WEAPONS.length})`],
                      ['handgun', 'Handguns (3)'],
                      ['smg', 'SMGs (3)'],
                      ['rifle', 'Rifles (5)'],
                      ['shotgun', 'Shotguns (2)'],
                      ['precision', 'Precision (2)'],
                      ['lmg', 'LMGs (2)'],
                    ] as Array<[WeaponCategory | 'all', string]>
                  ).map(([cat, label]) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCatFilter(cat)}
                      className={`px-2.5 py-1 cursor-pointer ${
                        catFilter === cat
                          ? 'bg-[#2c363c] text-[#f2efe8] border border-[#c9963b]/60'
                          : 'bg-[#161c20] text-[#9aa5ac] hover:text-[#dce2e6]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 [@media(max-height:520px)]:grid-cols-2 gap-1.5 max-h-36 [@media(max-height:520px)]:max-h-48 overflow-y-auto pr-1">
                  {filteredWeapons.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onSelectWeapon(w.id)}
                      className={`text-left px-2.5 py-1.5 border transition-colors cursor-pointer ${
                        w.id === selectedWeaponId
                          ? 'bg-[#282218] border-[#c9963b] text-[#f4f1ea]'
                          : 'bg-[#161c20] border-[#b8a98a]/15 text-[#c7cfd4] hover:border-[#b8a98a]/40'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{w.name}</div>
                      <div className="text-[11px] text-[#8d989f] truncate">{w.caliberLabel}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 2. WEAPON-SPECIFIC COMPATIBLE ATTACHMENTS */}
            {activeTab === 'attachments' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 [@media(max-height:520px)]:grid-cols-2 gap-2.5 text-xs">
                {weaponDef.supportedSlots.map((slot) => {
                  const options = weaponDef.compatibleAttachments[slot] ?? [];
                  const current = activeConfig.attachments[slot] ?? '';
                  return (
                    <div key={slot}>
                      <label className="block text-[#9aa5ac] mb-1" htmlFor={`slot-${slot}`}>
                        {SLOT_LABELS[slot]}
                      </label>
                      <select
                        id={`slot-${slot}`}
                        value={current}
                        onChange={(e) => handleAttachmentChange(slot, e.target.value)}
                        className="w-full bg-[#1a2125] border border-[#b8a98a]/25 px-2 py-1.5 text-[#eef0f2]"
                      >
                        {options.map((attId) => (
                          <option key={attId} value={attId}>
                            {ATTACHMENTS[attId]?.name ?? attId}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 3. FINISHES & COSMETIC WEATHERING */}
            {activeTab === 'finish' && (
              <div className="grid grid-cols-1 md:grid-cols-2 [@media(max-height:520px)]:grid-cols-1 gap-3 sm:gap-4 text-xs items-center">
                <div>
                  <div className="text-[#9aa5ac] mb-1.5 font-medium">Surface Finish &amp; Coating</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(WEAPON_FINISHES) as WeaponFinishId[]).map((fid) => (
                      <button
                        key={fid}
                        type="button"
                        onClick={() => onUpdateWeaponConfig({ ...activeConfig, finish: fid })}
                        className={`px-2.5 py-1.5 border cursor-pointer ${
                          activeConfig.finish === fid
                            ? 'bg-[#c9963b] text-[#111416] border-[#e6be6c] font-semibold'
                            : 'bg-[#1a2125] text-[#cbd2d6] border-[#b8a98a]/20 hover:border-[#b8a98a]/45'
                        }`}
                      >
                        {WEAPON_FINISHES[fid].name}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-[#9aa5ac] mb-1.5">
                    <label htmlFor="weathering-slider">Cosmetic Field Weathering</label>
                    <span className="font-mono-tabular text-[#eef0f2]">
                      {Math.round(activeConfig.weathering * 100)}%
                    </span>
                  </div>
                  <input
                    id="weathering-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={activeConfig.weathering}
                    onChange={(e) =>
                      onUpdateWeaponConfig({
                        ...activeConfig,
                        weathering: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#c9963b]"
                  />
                  <div className="flex justify-between text-[11px] text-[#7c8890] mt-1">
                    <span>Factory Fresh</span>
                    <span>Field Worn</span>
                    <span>Battle Scarred</span>
                  </div>
                </div>
              </div>
            )}

            {/* 4. COMPONENT EXPLODED INSPECTION & ANIMATION PREVIEWS */}
            {activeTab === 'inspect' && (
              <div className="grid grid-cols-1 md:grid-cols-2 [@media(max-height:520px)]:grid-cols-1 gap-3 sm:gap-4 text-xs items-center">
                <div>
                  <div className="flex items-center justify-between text-[#9aa5ac] mb-1.5">
                    <label htmlFor="explode-slider" className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#d4a84f]" />
                      <span>Component Exploded View</span>
                    </label>
                    <span className="font-mono-tabular text-[#eef0f2]">
                      {Math.round(explodeAmount * 100)}%
                    </span>
                  </div>
                  <input
                    id="explode-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={explodeAmount}
                    onChange={(e) => onSetExplode(parseFloat(e.target.value))}
                    className="w-full accent-[#c9963b]"
                  />
                </div>

                <div>
                  <div className="text-[#9aa5ac] mb-1.5 font-medium">Preview Animation</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['idle', 'Static Bench'],
                        ['ads_sight', 'ADS Sight Test'],
                        ['inspect', '360° Inspect Tilt'],
                        ['recoil', 'Action Cycle'],
                        ['reload', 'Reload Sequence'],
                      ] as Array<[GunsmithAnimMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onSetAnimMode(mode)}
                        className={`px-3 py-1.5 cursor-pointer ${
                          animMode === mode
                            ? 'bg-[#c9963b] text-[#111416] font-semibold'
                            : 'bg-[#1a2125] text-[#cbd2d6] hover:bg-[#273138]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 5. SAVED PRESETS & CONFIGURATION COMPARISON */}
            {activeTab === 'compare' && (
              <div className="grid grid-cols-1 md:grid-cols-2 [@media(max-height:520px)]:grid-cols-1 gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <Scale className="w-3.5 h-3.5 text-[#6ec4a7]" />
                    <label htmlFor="compare-select" className="text-[#9aa5ac]">Compare Current Against:</label>
                    <select
                      id="compare-select"
                      value={comparePresetId}
                      onChange={(e) => setComparePresetId(e.target.value)}
                      className="bg-[#1a2125] border border-[#b8a98a]/25 px-2 py-1 text-[#eef0f2]"
                    >
                      <option value="default">Factory {weaponDef.name}</option>
                      {savedPresets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-4 gap-2 bg-[#161c20] border border-[#b8a98a]/15 p-2 font-mono-tabular">
                    <div>
                      <div className="text-[11px] text-[#8d989f]">Handling</div>
                      <div>
                        {comparison.b.handling}{' '}
                        <span className={comparison.delta.handling >= 0 ? 'text-[#6ec4a7]' : 'text-[#e07a5f]'}>
                          ({comparison.delta.handling >= 0 ? `+${comparison.delta.handling}` : comparison.delta.handling})
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8d989f]">Stability</div>
                      <div>
                        {comparison.b.stability}{' '}
                        <span className={comparison.delta.stability >= 0 ? 'text-[#6ec4a7]' : 'text-[#e07a5f]'}>
                          ({comparison.delta.stability >= 0 ? `+${comparison.delta.stability}` : comparison.delta.stability})
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8d989f]">Range</div>
                      <div>
                        {comparison.b.range}{' '}
                        <span className={comparison.delta.range >= 0 ? 'text-[#6ec4a7]' : 'text-[#e07a5f]'}>
                          ({comparison.delta.range >= 0 ? `+${comparison.delta.range}` : comparison.delta.range})
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8d989f]">Weight</div>
                      <div>
                        {comparison.b.weightKg}kg{' '}
                        <span className={comparison.delta.weightKg <= 0 ? 'text-[#6ec4a7]' : 'text-[#e07a5f]'}>
                          ({comparison.delta.weightKg > 0 ? `+${comparison.delta.weightKg}` : comparison.delta.weightKg})
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {savedPresets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onSelectWeapon(p.config.weaponId);
                          onUpdateWeaponConfig(p.config);
                        }}
                        className="px-2.5 py-1 bg-[#1a2125] hover:bg-[#273138] border border-[#b8a98a]/25 text-[#e6e9eb] cursor-pointer"
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleSavePreset} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="Save build name..."
                      aria-label="Save weapon build name"
                      className="flex-1 bg-[#181f23] border border-[#b8a98a]/30 px-2.5 py-1.5 text-[#eef0f2]"
                    />
                    <button
                      type="submit"
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[#c9963b] hover:bg-[#dba648] text-[#111416] font-semibold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Build</span>
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
