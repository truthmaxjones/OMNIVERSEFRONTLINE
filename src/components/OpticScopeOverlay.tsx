import React, { useEffect, useMemo, useState } from 'react';
import { ActiveSightMeta } from '../types/game';
import { TextureQualityTier } from '../engine/materials/heroTextures';
import {
  computeScopeViewportGeometry,
  getOpticViewingSpec,
  RETICLE_BRIGHTNESS_LABELS,
  ReticleBrightnessLevel,
} from '../engine/weapons/opticReticles';

interface OpticScopeOverlayProps {
  activeSight?: ActiveSightMeta;
  adsBlend01: number;
  qualityTier: TextureQualityTier;
  brightness: ReticleBrightnessLevel;
  onCycleBrightness: () => void;
}

/**
 * Resolution-Independent First-Person Optical Sight & Magnified Scope Overlay.
 *
 * Coordinated directly with the 3D weapon sightAnchor & ADS blend:
 * - Non-magnified optics (micro_red_dot, tube_red_dot, holo) project a crisp, zero-drift
 *   collimated vector reticle strictly centered on the optical axis with zero heavy black mask.
 * - Magnified scopes (prism_4x, lpvo, sniper_scope) present a large, strictly circular
 *   high-FOV viewing aperture (78%-86% of viewport height) with machined ocular bezel,
 *   subtle lens edge curvature, and razor-sharp etched + illuminated category-specific reticles.
 */
export const OpticScopeOverlay: React.FC<OpticScopeOverlayProps> = ({
  activeSight,
  adsBlend01,
  qualityTier,
  brightness,
  onCycleBrightness,
}) => {
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const opticKind = activeSight?.sightType ?? 'irons';
  const spec = useMemo(() => getOpticViewingSpec(opticKind), [opticKind]);
  const geo = useMemo(
    () => computeScopeViewportGeometry(opticKind, viewport.w, viewport.h, qualityTier, brightness),
    [opticKind, viewport.w, viewport.h, qualityTier, brightness]
  );

  // Irons use pure 3D aligned sights; no overlay needed
  if (opticKind === 'irons') return null;

  // Smooth fade-in coordinated with ADS transition (1x sights wait until optic housing is centered)
  const threshold = spec.isMagnifiedScope ? 0.68 : 0.82;
  const opacity = Math.max(0, Math.min(1, (adsBlend01 - threshold) / (1 - threshold)));
  if (opacity <= 0.01) return null;

  const glowFilter =
    geo.glowRadiusPx > 0
      ? `drop-shadow(0 0 ${geo.glowRadiusPx}px ${spec.illuminationHex})`
      : undefined;

  const illumActive = geo.illuminationOpacity > 0.01;
  const activeColor = illumActive ? spec.illuminationHex : spec.etchedHex;

  // Non-magnified collimated 1x optics (Micro Red Dot, Combat Tube Red Dot, Holographic)
  if (!spec.isMagnifiedScope) {
    const svgSize = Math.round(Math.min(viewport.w, viewport.h) * 0.24);
    const half = svgSize / 2;

    return (
      <div
        className="fixed inset-0 pointer-events-none z-10"
        data-optic-overlay={opticKind}
        style={{ opacity }}
        aria-hidden="true"
      >
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ width: svgSize, height: svgSize }}
        >
          <svg
            width={svgSize}
            height={svgSize}
            viewBox="0 0 200 200"
            shapeRendering="geometricPrecision"
            style={{ filter: glowFilter }}
          >
            {spec.reticleStyleId === 'micro_2moa_dot' && (
              <g opacity={illumActive ? geo.illuminationOpacity : 0.45}>
                {/* Subtle anti-glare core halo + crisp 2 MOA dot */}
                <circle cx="100" cy="100" r="4.2" fill={activeColor} opacity="0.22" />
                <circle cx="100" cy="100" r="2.2" fill={activeColor} />
              </g>
            )}

            {spec.reticleStyleId === 'tube_dot_brackets' && (
              <g opacity={illumActive ? geo.illuminationOpacity : 0.55}>
                {/* Crisp 2 MOA center dot + subtle tactical quick-acquisition outer ticks */}
                <circle cx="100" cy="100" r="4.4" fill={activeColor} opacity="0.18" />
                <circle cx="100" cy="100" r="2.3" fill={activeColor} />
                <g stroke={activeColor} strokeWidth="1.4" strokeLinecap="round" opacity="0.62">
                  <line x1="100" y1="68" x2="100" y2="79" />
                  <line x1="100" y1="121" x2="100" y2="132" />
                  <line x1="68" y1="100" x2="79" y2="100" />
                  <line x1="121" y1="100" x2="132" y2="100" />
                </g>
              </g>
            )}

            {spec.reticleStyleId === 'holo_segmented_ring' && (
              <g opacity={illumActive ? geo.illuminationOpacity : 0.55}>
                {/* Original 65 MOA segmented holographic speed ring + 1 MOA dot + 4 cardinal ticks */}
                <circle
                  cx="100"
                  cy="100"
                  r="34"
                  fill="none"
                  stroke={activeColor}
                  strokeWidth="2.0"
                  strokeDasharray="41 12.4"
                  strokeDashoffset="20.5"
                />
                <g stroke={activeColor} strokeWidth="2.0" strokeLinecap="round">
                  <line x1="100" y1="58" x2="100" y2="69" />
                  <line x1="100" y1="131" x2="100" y2="142" />
                  <line x1="58" y1="100" x2="69" y2="100" />
                  <line x1="131" y1="100" x2="142" y2="100" />
                </g>
                <circle cx="100" cy="100" r="2.0" fill={activeColor} />
              </g>
            )}
          </svg>
        </div>

        {/* Compact unobtrusive brightness toggle centered cleanly along bottom margin */}
        {spec.supportsIllumination && adsBlend01 > 0.86 && (
          <button
            type="button"
            onClick={onCycleBrightness}
            title="Cycle Reticle Illumination (B)"
            className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 bg-[#0d1215]/82 border border-[#b8a98a]/30 px-2.5 py-1 text-[10px] font-mono-tabular text-[#dce3e8] hover:border-[#d4a84f] cursor-pointer"
          >
            RETICLE: {RETICLE_BRIGHTNESS_LABELS[brightness]} [B]
          </button>
        )}

        {/* Hidden optical center anchor marker for coordinate inspection */}
        <span data-optic-center={`${half},${half}`} className="sr-only" />
      </div>
    );
  }

  // Magnified Scopes (4x Prism BDC, 1-6x LPVO, 3-12x FFP MIL Sniper Scope):
  // Large, strictly circular optical viewing aperture (78%-86% of min viewport dimension!)
  const r = geo.apertureRadiusPx;
  const cx = geo.centerX;
  const cy = geo.centerY;
  const d = geo.apertureDiameterPx;
  const vb = 1000; // High-precision 1000x1000 SVG coordinate space centered at (500, 500)
  const fineW = Math.max(1.2, geo.fineStrokePx * (vb / Math.max(260, d)));
  const medW = Math.max(2.1, geo.mediumStrokePx * (vb / Math.max(260, d)));
  const heavyW = medW * 2.1;

  return (
    <div
      className="fixed inset-0 pointer-events-none z-10"
      data-optic-overlay={opticKind}
      data-aperture-diameter={d}
      style={{ opacity }}
    >
      {/* Full-viewport precision circular aperture mask (zero stretched ovals on any landscape ratio!) */}
      <svg
        width={viewport.w}
        height={viewport.h}
        viewBox={`0 0 ${viewport.w} ${viewport.h}`}
        className="fixed inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <mask id="frontline-scope-aperture-mask">
            <rect x="0" y="0" width={viewport.w} height={viewport.h} fill="white" />
            <circle cx={cx} cy={cy} r={r} fill="black" />
          </mask>
          <radialGradient id="frontline-scope-edge-vignette" cx="50%" cy="50%" r="50%">
            <stop offset="86%" stopColor="rgba(0,0,0,0)" />
            <stop offset="96%" stopColor="rgba(4,7,10,0.34)" />
            <stop offset="100%" stopColor="rgba(3,5,7,0.88)" />
          </radialGradient>
        </defs>

        {/* Matte ocular black surround outside the large circular aperture */}
        <rect
          x="0"
          y="0"
          width={viewport.w}
          height={viewport.h}
          fill="rgba(5, 7, 9, 0.94)"
          mask="url(#frontline-scope-aperture-mask)"
        />

        {/* Subtle optical glass curvature vignette ONLY at outer 12% edge of clear aperture */}
        <circle cx={cx} cy={cy} r={r} fill="url(#frontline-scope-edge-vignette)" />

        {/* Machined beveled scope ocular housing ring */}
        <circle
          cx={cx}
          cy={cy}
          r={r + geo.bezelThicknessPx * 0.45}
          fill="none"
          stroke="#181e23"
          strokeWidth={geo.bezelThicknessPx}
        />
        <circle
          cx={cx}
          cy={cy}
          r={r + 1}
          fill="none"
          stroke="rgba(165, 184, 198, 0.22)"
          strokeWidth="1.5"
        />
      </svg>

      {/* Crisp Resolution-Independent Vector Reticle strictly centered inside circular aperture */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        style={{ width: d, height: d }}
        aria-hidden="true"
      >
        <svg
          width={d}
          height={d}
          viewBox="0 0 1000 1000"
          shapeRendering="geometricPrecision"
        >
          {/* 1. 4x PRISM BDC CHEVRON RETICLE */}
          {spec.reticleStyleId === 'prism_bdc_chevron' && (
            <g>
              {/* Etched dark outer horizontal & lower vertical lead posts */}
              <g stroke={spec.etchedHex} strokeLinecap="butt">
                <line x1="20" y1="500" x2="365" y2="500" strokeWidth={heavyW} />
                <line x1="635" y1="500" x2="980" y2="500" strokeWidth={heavyW} />
                <line x1="365" y1="500" x2="452" y2="500" strokeWidth={fineW} />
                <line x1="548" y1="500" x2="635" y2="500" strokeWidth={fineW} />
                <line x1="500" y1="528" x2="500" y2="980" strokeWidth={fineW * 1.15} />
                <line x1="500" y1="740" x2="500" y2="980" strokeWidth={heavyW} />

                {/* Ballistic Drop Compensation (BDC) rangefinder stadia: 300m, 400m, 500m, 600m */}
                {[
                  { y: 556, halfW: 38, label: '3' },
                  { y: 604, halfW: 30, label: '4' },
                  { y: 658, halfW: 23, label: '5' },
                  { y: 718, halfW: 18, label: '6' },
                ].map((bar) => (
                  <g key={bar.label}>
                    <line
                      x1={500 - bar.halfW}
                      y1={bar.y}
                      x2={500 + bar.halfW}
                      y2={bar.y}
                      strokeWidth={medW}
                    />
                    <text
                      x={500 + bar.halfW + 10}
                      y={bar.y + 5}
                      fill={spec.etchedHex}
                      fontSize="18"
                      fontFamily="monospace"
                      fontWeight="600"
                    >
                      {bar.label}
                    </text>
                  </g>
                ))}
              </g>

              {/* Illuminated central ballistic chevron (tip strictly at exact optical center 500,500) */}
              <path
                d="M 484 522 L 500 500 L 516 522"
                fill="none"
                stroke={activeColor}
                strokeWidth={medW * 1.35}
                strokeLinecap="round"
                strokeLinejoin="miter"
                opacity={illumActive ? geo.illuminationOpacity : 0.92}
                style={{ filter: glowFilter }}
              />
            </g>
          )}

          {/* 2. 1-6x LPVO TACTICAL HORSESHOE + MIL HASH RETICLE */}
          {spec.reticleStyleId === 'lpvo_tactical_horseshoe' && (
            <g>
              {/* Crisp etched outer duplex stadia & fine MIL hash marks */}
              <g stroke={spec.etchedHex} strokeLinecap="butt">
                <line x1="16" y1="500" x2="290" y2="500" strokeWidth={heavyW} />
                <line x1="710" y1="500" x2="984" y2="500" strokeWidth={heavyW} />
                <line x1="290" y1="500" x2="442" y2="500" strokeWidth={fineW} />
                <line x1="558" y1="500" x2="710" y2="500" strokeWidth={fineW} />
                <line x1="500" y1="558" x2="500" y2="750" strokeWidth={fineW} />
                <line x1="500" y1="750" x2="500" y2="984" strokeWidth={heavyW} />

                {/* Fine windage & elevation MIL ticks */}
                {[-3, -2, -1, 1, 2, 3].map((step) => {
                  const x = 500 + step * 52;
                  const tickH = Math.abs(step) % 2 === 0 ? 11 : 7;
                  return (
                    <line
                      key={`wx-${step}`}
                      x1={x}
                      y1={500 - tickH}
                      x2={x}
                      y2={500 + tickH}
                      strokeWidth={fineW}
                    />
                  );
                })}
                {[1, 2, 3, 4].map((step) => {
                  const y = 500 + step * 52;
                  const tickW = step % 2 === 0 ? 15 : 9;
                  return (
                    <line
                      key={`ey-${step}`}
                      x1={500 - tickW}
                      y1={y}
                      x2={500 + tickW}
                      y2={y}
                      strokeWidth={fineW}
                    />
                  );
                })}
              </g>

              {/* Illuminated segmented tactical horseshoe + crisp center dot */}
              <g
                opacity={illumActive ? geo.illuminationOpacity : 0.92}
                style={{ filter: glowFilter }}
              >
                <path
                  d="M 465 530 A 46 46 0 1 1 535 530"
                  fill="none"
                  stroke={activeColor}
                  strokeWidth={medW * 1.2}
                  strokeLinecap="round"
                />
                <circle cx="500" cy="500" r={medW * 1.15} fill={activeColor} />
              </g>
            </g>
          )}

          {/* 3. 3-12x FFP PRECISION MIL-TREE SNIPER SCOPE RETICLE */}
          {spec.reticleStyleId === 'ffp_mil_tree' && (
            <g>
              {/* Main fine etched optical crosshairs & heavy peripheral acquisition posts */}
              <g stroke={spec.etchedHex} strokeLinecap="butt">
                {/* Heavy outer posts */}
                <line x1="12" y1="500" x2="215" y2="500" strokeWidth={heavyW} />
                <line x1="785" y1="500" x2="988" y2="500" strokeWidth={heavyW} />
                <line x1="500" y1="12" x2="500" y2="215" strokeWidth={heavyW} />
                <line x1="500" y1="815" x2="500" y2="988" strokeWidth={heavyW} />

                {/* Fine precision crosshairs */}
                <line x1="215" y1="500" x2="486" y2="500" strokeWidth={fineW} />
                <line x1="514" y1="500" x2="785" y2="500" strokeWidth={fineW} />
                <line x1="500" y1="215" x2="500" y2="486" strokeWidth={fineW} />
                <line x1="500" y1="514" x2="500" y2="815" strokeWidth={fineW} />

                {/* Horizontal 0.5-MIL and 1-MIL windage graduations */}
                {Array.from({ length: 17 }, (_, idx) => idx - 8)
                  .filter((step) => step !== 0)
                  .map((step) => {
                    const x = 500 + step * 34;
                    const isMajor = Math.abs(step) % 2 === 0;
                    const h = isMajor ? 12 : 6.5;
                    return (
                      <g key={`mil-x-${step}`}>
                        <line x1={x} y1={500 - h} x2={x} y2={500 + h} strokeWidth={fineW} />
                        {isMajor && Math.abs(step) <= 6 && (
                          <text
                            x={x}
                            y={481}
                            textAnchor="middle"
                            fill={spec.etchedHex}
                            fontSize="14"
                            fontFamily="monospace"
                            fontWeight="600"
                          >
                            {Math.abs(step) / 2}
                          </text>
                        )}
                      </g>
                    );
                  })}

                {/* Upper vertical 1-MIL ticks */}
                {[-6, -4, -2].map((step) => {
                  const y = 500 + step * 34;
                  return (
                    <line
                      key={`mil-yu-${step}`}
                      x1={490}
                      y1={y}
                      x2={510}
                      y2={y}
                      strokeWidth={fineW}
                    />
                  );
                })}

                {/* First-Focal-Plane Christmas-Tree Windage/Elevation Holdover Grid below center */}
                {[1, 2, 3, 4, 5, 6, 7].map((milRow) => {
                  const y = 500 + milRow * 42;
                  const maxWindCols = Math.min(5, milRow + 1);
                  return (
                    <g key={`tree-row-${milRow}`}>
                      {/* Center vertical elevation bar */}
                      <line x1={490} y1={y} x2={510} y2={y} strokeWidth={fineW * 1.15} />
                      {/* Subtle windage holdover dots extending left & right */}
                      {Array.from({ length: maxWindCols }, (_, c) => c + 1).map((col) => (
                        <g key={`dot-${milRow}-${col}`}>
                          <circle cx={500 - col * 34} cy={y} r={fineW * 1.25} fill={spec.etchedHex} />
                          <circle cx={500 + col * 34} cy={y} r={fineW * 1.25} fill={spec.etchedHex} />
                        </g>
                      ))}
                      {milRow % 2 === 0 && (
                        <text
                          x={500 + maxWindCols * 34 + 14}
                          y={y + 4}
                          fill={spec.etchedHex}
                          fontSize="14"
                          fontFamily="monospace"
                          fontWeight="600"
                        >
                          {milRow}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>

              {/* Subtle illuminated floating center aiming cross & micro-dot (never washes out distant targets!) */}
              <g
                opacity={illumActive ? geo.illuminationOpacity : 0.92}
                style={{ filter: glowFilter }}
              >
                <line x1="488" y1="500" x2="496" y2="500" stroke={activeColor} strokeWidth={medW * 0.9} />
                <line x1="504" y1="500" x2="512" y2="500" stroke={activeColor} strokeWidth={medW * 0.9} />
                <line x1="500" y1="488" x2="500" y2="496" stroke={activeColor} strokeWidth={medW * 0.9} />
                <line x1="500" y1="504" x2="500" y2="512" stroke={activeColor} strokeWidth={medW * 0.9} />
                <circle cx="500" cy="500" r={fineW * 1.2} fill={activeColor} />
              </g>
            </g>
          )}
        </svg>
      </div>

      {/* Subtle etched optic telemetry & illumination control tucked cleanly outside viewing window */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 pointer-events-auto">
        <div className="bg-[#0b1013]/85 border border-[#b8a98a]/25 px-2.5 py-1 text-[10px] font-mono-tabular tracking-wider text-[#c5cfd6]">
          {spec.displayLabel} · {spec.magnificationLabel}
        </div>
        {spec.supportsIllumination && (
          <button
            type="button"
            onClick={onCycleBrightness}
            title="Cycle Reticle Illumination (B)"
            className="bg-[#0b1013]/85 border border-[#b8a98a]/30 hover:border-[#d4a84f] px-2.5 py-1 text-[10px] font-mono-tabular tracking-wider text-[#e8d5a8] cursor-pointer"
          >
            ILLUM: {RETICLE_BRIGHTNESS_LABELS[brightness]} [B]
          </button>
        )}
      </div>
    </div>
  );
};
