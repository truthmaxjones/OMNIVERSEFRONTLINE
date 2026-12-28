import * as THREE from 'three';

export type TextureQualityTier = 'low' | 'medium' | 'high';

export function getHeroTextureSize(tier: TextureQualityTier, baseDesktop = 512): number {
  if (tier === 'low') return Math.max(128, Math.round(baseDesktop * 0.5));
  if (tier === 'high') return Math.min(1024, Math.round(baseDesktop * 1.5));
  return baseDesktop;
}

function makeHeadlessTexture(colorSpace: THREE.ColorSpace = THREE.NoColorSpace): THREE.CanvasTexture {
  const tex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  return tex as unknown as THREE.CanvasTexture;
}

function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Converts a grayscale height canvas into a proper tangent-space normal map
 * (linear NoColorSpace) using a 3x3 Sobel kernel.
 */
export function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength = 2.0,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  return tex;
}

export interface SkinTextureBundle {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates anatomically-mapped facial & body skin PBR maps:
 * - Natural tonal zones (forehead warm, cheekbones/nose subtle vascular warmth, shaved scalp cool-neutral stubble, lower jaw beard-root shadow)
 * - Micro-pore heightfield -> Sobel normal map
 * - Anatomically varied roughness map (T-zone oil sheen ~0.46, cheeks ~0.62, scalp ~0.52)
 */
export function createHeroSkinTextureBundle(
  baseHex: string,
  tier: TextureQualityTier = 'medium',
  anisotropy = 4
): SkinTextureBundle {
  if (typeof document === 'undefined') {
    return {
      albedoMap: makeHeadlessTexture(THREE.SRGBColorSpace),
      normalMap: makeHeadlessTexture(THREE.NoColorSpace),
      roughnessMap: makeHeadlessTexture(THREE.NoColorSpace),
    };
  }
  const size = getHeroTextureSize(tier, 512);
  const rand = seededNoise(918273);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  // Base fill
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);

  // Natural organic skin matte roughness (~0.68 => 174; avoids waxy/plastic shine)
  rctx.fillStyle = 'rgb(174,174,174)';
  rctx.fillRect(0, 0, size, size);

  // Regional skin tone variation (UV mapped on sculpted head: v=0 top of skull, v=1 chin)
  const scalpGrad = ctx.createLinearGradient(0, 0, 0, size);
  scalpGrad.addColorStop(0.0, 'rgba(98, 78, 66, 0.20)');
  scalpGrad.addColorStop(0.22, 'rgba(195, 152, 128, 0.07)');
  scalpGrad.addColorStop(0.45, 'rgba(178, 92, 74, 0.17)'); // cheeks/nose vascular warmth
  scalpGrad.addColorStop(0.66, 'rgba(92, 56, 38, 0.26)'); // cheek/jaw beard-root transition
  scalpGrad.addColorStop(1.0, 'rgba(64, 38, 26, 0.34)');
  ctx.fillStyle = scalpGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle cheekbone & nose bridge vascular rosiness on front face (u near 0.5)
  const cheekBloomL = ctx.createRadialGradient(size * 0.42, size * 0.54, 2, size * 0.42, size * 0.54, size * 0.11);
  cheekBloomL.addColorStop(0, 'rgba(176, 74, 62, 0.20)');
  cheekBloomL.addColorStop(1, 'rgba(176, 74, 62, 0)');
  ctx.fillStyle = cheekBloomL;
  ctx.fillRect(0, 0, size, size);

  const cheekBloomR = ctx.createRadialGradient(size * 0.58, size * 0.54, 2, size * 0.58, size * 0.54, size * 0.11);
  cheekBloomR.addColorStop(0, 'rgba(176, 74, 62, 0.20)');
  cheekBloomR.addColorStop(1, 'rgba(176, 74, 62, 0)');
  ctx.fillStyle = cheekBloomR;
  ctx.fillRect(0, 0, size, size);

  // Nose tip & bridge warmth
  const noseBloom = ctx.createRadialGradient(size * 0.5, size * 0.54, 2, size * 0.5, size * 0.54, size * 0.06);
  noseBloom.addColorStop(0, 'rgba(182, 84, 68, 0.21)');
  noseBloom.addColorStop(1, 'rgba(182, 84, 68, 0)');
  ctx.fillStyle = noseBloom;
  ctx.fillRect(0, 0, size, size);

  // Eye socket & under-brow natural ambient occlusion + subtle glabella focus lines
  for (const cx of [0.43, 0.57]) {
    const eyeAo = ctx.createRadialGradient(size * cx, size * 0.47, 2, size * cx, size * 0.47, size * 0.068);
    eyeAo.addColorStop(0, 'rgba(62, 36, 28, 0.30)');
    eyeAo.addColorStop(0.55, 'rgba(130, 72, 58, 0.14)');
    eyeAo.addColorStop(1, 'rgba(54, 34, 26, 0)');
    ctx.fillStyle = eyeAo;
    ctx.fillRect(0, 0, size, size);
  }

  // Subtle glabella & horizontal forehead micro-expression lines (height + soft AO)
  ctx.strokeStyle = 'rgba(84, 52, 40, 0.16)';
  ctx.lineWidth = Math.max(1, size * 0.0028);
  hctx.strokeStyle = 'rgba(72, 72, 72, 0.36)';
  hctx.lineWidth = Math.max(1, size * 0.003);
  for (const gx of [-0.011, 0.011]) {
    ctx.beginPath();
    ctx.moveTo(size * (0.5 + gx), size * 0.37);
    ctx.lineTo(size * (0.5 + gx * 0.7), size * 0.425);
    ctx.stroke();
    hctx.beginPath();
    hctx.moveTo(size * (0.5 + gx), size * 0.37);
    hctx.lineTo(size * (0.5 + gx * 0.7), size * 0.425);
    hctx.stroke();
  }

  // Subtle nostril cavity shadow & alar crease
  for (const nxOff of [-0.018, 0.018]) {
    const nostrilShadow = ctx.createRadialGradient(
      size * (0.5 + nxOff),
      size * 0.578,
      1,
      size * (0.5 + nxOff),
      size * 0.578,
      size * 0.016
    );
    nostrilShadow.addColorStop(0, 'rgba(42, 22, 18, 0.48)');
    nostrilShadow.addColorStop(1, 'rgba(42, 22, 18, 0)');
    ctx.fillStyle = nostrilShadow;
    ctx.fillRect(0, 0, size, size);
  }

  // Shaved side-scalp buzz/follicle shadow (matches Cam portrait shaved temples)
  const follicleCount = Math.floor(size * 6.5);
  for (let i = 0; i < follicleCount; i++) {
    const fx = rand() * size;
    const fy = rand() * size * 0.36;
    if (fy < size * 0.09 || Math.abs(fx / size - 0.5) > 0.12) {
      ctx.fillStyle = 'rgba(64, 44, 34, 0.15)';
      ctx.fillRect(fx, fy, 1.5, 1.5);
    }
  }

  // Subtle lower-cheek & sideburn auburn stubble transition into beard line
  const stubbleCount = Math.floor(size * 5.0);
  for (let i = 0; i < stubbleCount; i++) {
    const sx = size * (0.26 + rand() * 0.48);
    const sy = size * (0.54 + rand() * 0.36);
    ctx.fillStyle = rand() > 0.38 ? 'rgba(98, 48, 24, 0.22)' : 'rgba(66, 34, 18, 0.16)';
    ctx.fillRect(sx, sy, 1.4, 1.8);
  }

  // Organic skin mottling, subtle outdoor weathering freckles & fine micro-pores
  const mottleCount = Math.floor(size * 2.1);
  for (let i = 0; i < mottleCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 2 + rand() * 7;
    const warm = rand() > 0.46;
    ctx.fillStyle = warm ? 'rgba(196, 118, 86, 0.042)' : 'rgba(116, 102, 90, 0.036)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const poreCount = Math.floor(size * 18);
  for (let i = 0; i < poreCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.7 + rand() * 1.3;
    const dark = rand() > 0.34;
    hctx.fillStyle = dark ? 'rgba(84,84,84,0.52)' : 'rgba(168,168,168,0.34)';
    hctx.fillRect(x, y, r, r);

    const rv = Math.round(162 + rand() * 44);
    rctx.fillStyle = `rgba(${rv},${rv},${rv},0.34)`;
    rctx.fillRect(x, y, r * 1.6, r * 1.6);
  }

  // Restrained T-zone natural oil balance (~0.58 roughness, avoids waxy/glossy look)
  const tZone = rctx.createRadialGradient(size * 0.5, size * 0.44, 4, size * 0.5, size * 0.44, size * 0.16);
  tZone.addColorStop(0, 'rgba(148,148,148,0.44)');
  tZone.addColorStop(1, 'rgba(174,174,174,0)');
  rctx.fillStyle = tZone;
  rctx.fillRect(0, 0, size, size);

  // Subtle forehead expression micro-lines & glabella furrow relief
  hctx.strokeStyle = 'rgba(100,100,100,0.32)';
  hctx.lineWidth = Math.max(1, size / 256);
  for (let row = 0; row < 3; row++) {
    const wy = size * (0.31 + row * 0.025);
    hctx.beginPath();
    hctx.moveTo(size * 0.42, wy);
    hctx.quadraticCurveTo(size * 0.5, wy - size * 0.008, size * 0.58, wy);
    hctx.stroke();
  }
  for (const gx of [0.485, 0.515]) {
    hctx.beginPath();
    hctx.moveTo(size * gx, size * 0.39);
    hctx.lineTo(size * gx, size * 0.445);
    hctx.stroke();
  }

  // Seamless horizontal wrap crossfade across u=0/u=1 seam (eliminates vertical line on back of skull)
  const seamWidth = Math.max(8, Math.round(size * 0.04));
  for (const canvas of [albedoCanvas, heightCanvas, roughCanvas]) {
    const c = canvas.getContext('2d')!;
    const img = c.getImageData(0, 0, size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < seamWidth; x++) {
        const w = 0.5 * (1 - x / seamWidth); // 0.5 at edge -> 0 at seamWidth
        const iL = (y * size + x) * 4;
        const iR = (y * size + (size - 1 - x)) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const vL = d[iL + ch];
          const vR = d[iR + ch];
          d[iL + ch] = Math.round(vL * (1 - w) + vR * w);
          d[iR + ch] = Math.round(vR * (1 - w) + vL * w);
        }
      }
    }
    c.putImageData(img, 0, 0);
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.anisotropy = anisotropy;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.5, 1, 1, anisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;

  return { albedoMap, normalMap, roughnessMap };
}

/**
 * Extends a MeshPhysicalMaterial with a fast, physically plausible warm
 * subsurface-scattering wrap lighting term (zero extra render passes, runs on mobile & SwiftShader).
 */
export function applySkinSubsurfaceShader(material: THREE.MeshPhysicalMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      // Warm dermal subsurface wrap contribution in shadow terminator
      vec3 sssTint = vec3(0.42, 0.13, 0.07);
      float ndv = clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
      float rimScatter = pow(1.0 - ndv, 2.2) * 0.14;
      reflectedLight.directDiffuse += sssTint * (0.045 + rimScatter) * diffuseColor.rgb;
      `
    );
  };
  material.customProgramCacheKey = () => 'cam_skin_sss_v1';
}

export interface BeardCardTextureBundle {
  albedoMap: THREE.CanvasTexture;
  alphaMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

/**
 * Generates high-detail layered auburn hair-card textures (albedo + strand alpha + strand normal).
 * Individual tapered hairs flow from root (top) to tips (bottom) with copper, auburn,
 * burnt sienna, and darker chestnut root shading matching Cam Jones's reference portrait.
 */
export function createBeardHairCardTextures(
  tier: TextureQualityTier = 'medium',
  anisotropy = 4
): BeardCardTextureBundle {
  if (typeof document === 'undefined') {
    return {
      albedoMap: makeHeadlessTexture(THREE.SRGBColorSpace),
      alphaMap: makeHeadlessTexture(THREE.NoColorSpace),
      normalMap: makeHeadlessTexture(THREE.NoColorSpace),
    };
  }
  const size = getHeroTextureSize(tier, 512);
  const rand = seededNoise(448821);

  const colorC = document.createElement('canvas');
  colorC.width = size;
  colorC.height = size;
  const cctx = colorC.getContext('2d')!;

  const alphaC = document.createElement('canvas');
  alphaC.width = size;
  alphaC.height = size;
  const actx = alphaC.getContext('2d')!;

  const heightC = document.createElement('canvas');
  heightC.width = size;
  heightC.height = size;
  const hctx = heightC.getContext('2d')!;

  // Dark rich auburn base underlayer for alpha-test bleed safety
  cctx.fillStyle = '#36160a';
  cctx.fillRect(0, 0, size, size);

  actx.fillStyle = '#000000';
  actx.fillRect(0, 0, size, size);

  hctx.fillStyle = '#404040';
  hctx.fillRect(0, 0, size, size);

  // Grounded natural Cam Jones beard palette: dark espresso-auburn roots, rich chestnut-red midtones, subtle warm copper highlights
  const palette = [
    '#34160a',
    '#471f0e',
    '#5c2912',
    '#6e3317',
    '#823e1b',
    '#944a22',
    '#2b1208',
    '#522410',
  ];

  // Draw dense organic overlapping hair strands tapering smoothly toward bottom tips
  const strandCount = Math.floor(size * 3.8);
  for (let i = 0; i < strandCount; i++) {
    const startX = size * (0.06 + rand() * 0.88);
    const startY = size * (rand() * 0.18);
    const length = size * (0.52 + rand() * 0.44);
    const drift = (size * 0.5 - startX) * (0.14 + rand() * 0.16) + (rand() - 0.5) * size * 0.10;
    const ctrlX = startX + drift * 0.45 + (rand() - 0.5) * size * 0.06;
    const ctrlY = startY + length * 0.52;
    const endX = startX + drift;
    const endY = Math.min(size * 0.98, startY + length);

    const width = (size / 256) * (0.65 + rand() * 1.15);
    const col = palette[Math.floor(rand() * palette.length)];

    // Color stroke with darker root -> natural auburn/copper tip gradient
    const g = cctx.createLinearGradient(startX, startY, endX, endY);
    g.addColorStop(0, '#2a1107');
    g.addColorStop(0.28, col);
    g.addColorStop(0.84, col);
    g.addColorStop(1, '#8c441e');

    cctx.strokeStyle = g;
    cctx.lineWidth = width * 1.35;
    cctx.lineCap = 'round';
    cctx.beginPath();
    cctx.moveTo(startX, startY);
    cctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    cctx.stroke();

    // Crisp strand alpha mask (dense upper core, feathery individual strand tips)
    const ag = actx.createLinearGradient(startX, startY, endX, endY);
    ag.addColorStop(0, 'rgba(255,255,255,0.2)');
    ag.addColorStop(0.15, 'rgba(255,255,255,0.96)');
    ag.addColorStop(0.72, 'rgba(255,255,255,0.92)');
    ag.addColorStop(1, 'rgba(255,255,255,0.0)');
    actx.strokeStyle = ag;
    actx.lineWidth = width;
    actx.lineCap = 'round';
    actx.beginPath();
    actx.moveTo(startX, startY);
    actx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    actx.stroke();

    // Strand height for anisotropic normal ridges
    const hv = Math.round(135 + rand() * 110);
    hctx.strokeStyle = `rgb(${hv},${hv},${hv})`;
    hctx.lineWidth = width;
    hctx.lineCap = 'round';
    hctx.beginPath();
    hctx.moveTo(startX, startY);
    hctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    hctx.stroke();
  }

  const albedoMap = new THREE.CanvasTexture(colorC);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = anisotropy;

  const alphaMap = new THREE.CanvasTexture(alphaC);
  alphaMap.colorSpace = THREE.NoColorSpace;
  alphaMap.anisotropy = anisotropy;

  const normalMap = heightCanvasToNormalTexture(heightC, 2.4, 1, 1, anisotropy);

  return { albedoMap, alphaMap, normalMap };
}

export interface FabricTextureBundle {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates realistic ripstop / MultiCam / Cordura 1000D tactical fabric maps with
 * twill weave, seam stitching, fabric fold micro-relief, and matte roughness variation.
 */
export function createTacticalFabricBundle(
  baseHex: string,
  style: 'ripstop' | 'multicam' | 'cordura' | 'leather',
  tier: TextureQualityTier = 'medium',
  anisotropy = 4
): FabricTextureBundle {
  if (typeof document === 'undefined') {
    return {
      albedoMap: makeHeadlessTexture(THREE.SRGBColorSpace),
      normalMap: makeHeadlessTexture(THREE.NoColorSpace),
      roughnessMap: makeHeadlessTexture(THREE.NoColorSpace),
    };
  }
  const size = getHeroTextureSize(tier, 512);
  const rand = seededNoise(style === 'multicam' ? 77112 : style === 'cordura' ? 55101 : 33201);

  const colorC = document.createElement('canvas');
  colorC.width = size;
  colorC.height = size;
  const ctx = colorC.getContext('2d')!;

  const heightC = document.createElement('canvas');
  heightC.width = size;
  heightC.height = size;
  const hctx = heightC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rctx = roughC.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = style === 'leather' ? 'rgb(165,165,165)' : 'rgb(218,218,218)';
  rctx.fillRect(0, 0, size, size);

  if (style === 'multicam') {
    // Authentic MultiCam organic dappled woodland-arid blobs
    const patches = ['#5f5a41', '#3b4530', '#7c6f52', '#2c3125', '#968768', '#4c523a'];
    for (let i = 0; i < 85; i++) {
      ctx.fillStyle = patches[Math.floor(rand() * patches.length)];
      ctx.globalAlpha = 0.65 + rand() * 0.25;
      const x = rand() * size;
      const y = rand() * size;
      ctx.beginPath();
      ctx.ellipse(
        x,
        y,
        size * (0.04 + rand() * 0.11),
        size * (0.025 + rand() * 0.07),
        rand() * Math.PI,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Soft fabric drape folds (broad tonal & normal shading)
  for (let i = 0; i < 16; i++) {
    const fx = rand() * size;
    const fy = rand() * size;
    const fw = size * (0.14 + rand() * 0.25);
    const fg = hctx.createLinearGradient(fx, fy, fx + fw, fy + fw * 0.35);
    fg.addColorStop(0, 'rgba(128,128,128,0)');
    fg.addColorStop(0.5, rand() > 0.5 ? 'rgba(164,164,164,0.22)' : 'rgba(92,92,92,0.22)');
    fg.addColorStop(1, 'rgba(128,128,128,0)');
    hctx.fillStyle = fg;
    hctx.fillRect(0, 0, size, size);
  }

  // Fine weave grid
  const step = style === 'cordura' ? Math.max(3, Math.round(size / 96)) : Math.max(4, Math.round(size / 64));
  if (style !== 'leather') {
    ctx.strokeStyle = 'rgba(0,0,0,0.09)';
    ctx.lineWidth = 1;
    hctx.strokeStyle = 'rgba(155,155,155,0.45)';
    hctx.lineWidth = 1;
    for (let p = 0; p < size; p += step) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();

      hctx.beginPath();
      hctx.moveTo(p, 0);
      hctx.lineTo(p, size);
      hctx.moveTo(0, p);
      hctx.lineTo(size, p);
      hctx.stroke();
    }
    // Reinforced ripstop crosshatch every 4th thread
    if (style === 'ripstop' || style === 'multicam') {
      hctx.strokeStyle = 'rgba(205,205,205,0.55)';
      for (let p = 0; p < size; p += step * 4) {
        hctx.beginPath();
        hctx.moveTo(p, 0);
        hctx.lineTo(p, size);
        hctx.moveTo(0, p);
        hctx.lineTo(size, p);
        hctx.stroke();
      }
    }
  } else {
    // Pebbled tactical suede/leather grain
    for (let i = 0; i < size * 10; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      const gv = Math.round(90 + rand() * 85);
      hctx.fillStyle = `rgb(${gv},${gv},${gv})`;
      hctx.fillRect(gx, gy, 2, 2);
      const rv = Math.round(145 + rand() * 55);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(gx, gy, 3, 3);
    }
  }

  // Subtle dust/wear roughness variation
  for (let i = 0; i < size * 2; i++) {
    const wx = rand() * size;
    const wy = rand() * size;
    const wv = Math.round(190 + rand() * 55);
    rctx.fillStyle = `rgba(${wv},${wv},${wv},0.3)`;
    rctx.fillRect(wx, wy, 4, 4);
  }

  const rep = style === 'cordura' ? 3 : 2;
  const albedoMap = new THREE.CanvasTexture(colorC);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(rep, rep);
  albedoMap.anisotropy = anisotropy;

  const normalMap = heightCanvasToNormalTexture(heightC, style === 'cordura' ? 2.4 : 1.7, rep, rep, anisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(rep, rep);
  roughnessMap.anisotropy = anisotropy;

  return { albedoMap, normalMap, roughnessMap };
}

/**
 * Generates an authentic tactical US Flag shoulder patch texture (subdued/full-color
 * reverse-field military patch matching Cam Jones's left shoulder in the references).
 */
export function createUsFlagPatchTexture(anisotropy = 4): THREE.CanvasTexture {
  if (typeof document === 'undefined') {
    return makeHeadlessTexture(THREE.SRGBColorSpace);
  }
  const w = 256;
  const h = 144;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Embroidered border backing
  ctx.fillStyle = '#201e19';
  ctx.fillRect(0, 0, w, h);

  const pad = 8;
  const fw = w - pad * 2;
  const fh = h - pad * 2;
  const stripeH = fh / 13;

  // 13 weathered crimson & off-white stripes
  for (let i = 0; i < 13; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#8c2824' : '#d8cfc0';
    ctx.fillRect(pad, pad + i * stripeH, fw, stripeH + 0.5);
  }

  // Union canton on left (left-arm standard patch)
  const cw = fw * 0.42;
  const ch = stripeH * 7;
  ctx.fillStyle = '#21314d';
  ctx.fillRect(pad, pad, cw, ch);

  // Stars grid
  ctx.fillStyle = '#e0d8c8';
  for (let r = 0; r < 5; r++) {
    for (let col = 0; col < 6; col++) {
      const sx = pad + 8 + col * ((cw - 16) / 5);
      const sy = pad + 7 + r * ((ch - 14) / 4);
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Embroidered stitch lines + subtle grime
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 1;
  for (let x = pad; x < w - pad; x += 3) {
    ctx.beginPath();
    ctx.moveTo(x, pad);
    ctx.lineTo(x, h - pad);
    ctx.stroke();
  }
  ctx.strokeStyle = '#3a342a';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export interface WeaponMetalTextureBundle {
  albedoMap: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

/**
 * Generates physically-accurate Type-III hard-coat anodized aluminum / parkerized steel /
 * textured polymer weapon surface PBR maps with machining lines, edge wear, and roughness variance.
 */
export function createWeaponPbrTextures(
  baseHex: number,
  surfaceType: 'anodized_metal' | 'parkerized_steel' | 'polymer_stipple' | 'rubber_ribbed',
  weathering: number,
  tier: TextureQualityTier = 'medium',
  anisotropy = 4
): WeaponMetalTextureBundle {
  if (typeof document === 'undefined') {
    const col = new THREE.Color(baseHex);
    const a = new THREE.DataTexture(
      new Uint8Array([Math.round(col.r * 255), Math.round(col.g * 255), Math.round(col.b * 255), 255]),
      1,
      1
    );
    const n = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    const r = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    return { albedoMap: a, normalMap: n, roughnessMap: r };
  }

  const size = getHeroTextureSize(tier, 512);
  const rand = seededNoise(baseHex ^ (surfaceType.length * 9973));

  const colorC = document.createElement('canvas');
  colorC.width = size;
  colorC.height = size;
  const ctx = colorC.getContext('2d')!;

  const heightC = document.createElement('canvas');
  heightC.width = size;
  heightC.height = size;
  const hctx = heightC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rctx = roughC.getContext('2d')!;

  const baseCol = new THREE.Color(baseHex);
  ctx.fillStyle = `#${baseCol.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);

  const baseRoughByte =
    surfaceType === 'anodized_metal'
      ? 108
      : surfaceType === 'parkerized_steel'
        ? 92
        : surfaceType === 'polymer_stipple'
          ? 168
          : 205;
  rctx.fillStyle = `rgb(${baseRoughByte},${baseRoughByte},${baseRoughByte})`;
  rctx.fillRect(0, 0, size, size);

  if (surfaceType === 'anodized_metal' || surfaceType === 'parkerized_steel') {
    // Smooth Mil-Spec Type-III bead-blasted anodize / manganese-phosphate satin finish
    for (let i = 0; i < size * 8; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const lum = Math.round(128 + (rand() - 0.5) * 4);
      hctx.fillStyle = `rgb(${lum},${lum},${lum})`;
      hctx.fillRect(x, y, 1, 1);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.008)' : 'rgba(0,0,0,0.01)';
      ctx.fillRect(x, y, 1, 1);
      const rv = Math.max(54, Math.min(220, Math.round(baseRoughByte + (rand() - 0.5) * 18)));
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, 2, 2);
    }
    // Subtle gun-oil handling smudges (slightly glossier patches)
    for (let i = 0; i < 14; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = size * (0.06 + rand() * 0.12);
      const rg = rctx.createRadialGradient(x, y, 2, x, y, rad);
      rg.addColorStop(0, `rgba(${Math.max(45, baseRoughByte - 34)},${Math.max(45, baseRoughByte - 34)},${Math.max(45, baseRoughByte - 34)},0.45)`);
      rg.addColorStop(1, 'rgba(128,128,128,0)');
      rctx.fillStyle = rg;
      rctx.fillRect(0, 0, size, size);
    }
  } else if (surfaceType === 'polymer_stipple') {
    // Fine molded micro-stipple / matte polymer grain (A2 grip, KAC panels, buttstock)
    const step = Math.max(2, Math.round(size / 96));
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const checker = ((x / step + y / step) % 2) === 0;
        const jitter = Math.round((rand() - 0.5) * 26);
        const hv = Math.max(60, Math.min(200, (checker ? 148 : 108) + jitter));
        hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hctx.fillRect(x, y, step, step);
        ctx.fillStyle = checker ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.035)';
        ctx.fillRect(x, y, step, step);
      }
    }
  } else {
    // Ribbed rubberized overmold / buttpad traction
    const step = Math.max(6, Math.round(size / 36));
    for (let y = 0; y < size; y += step) {
      hctx.fillStyle = '#c2c2c2';
      hctx.fillRect(0, y, size, step * 0.45);
      hctx.fillStyle = '#4a4a4a';
      hctx.fillRect(0, y + step * 0.45, size, step * 0.55);
    }
  }

  // Edge wear & field scratches proportional to weathering [0..1]
  if (weathering > 0.02) {
    const scratchCount = Math.floor(weathering * 210);
    for (let i = 0; i < scratchCount; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = (6 + rand() * 24) * (size / 256) * weathering;
      const angle = (rand() - 0.5) * 0.7;
      const isBareMetal = surfaceType !== 'polymer_stipple' && rand() > 0.35;
      ctx.strokeStyle = isBareMetal
        ? `rgba(195, 202, 210, ${0.28 * weathering})`
        : `rgba(88, 74, 56, ${0.24 * weathering})`;
      ctx.lineWidth = Math.max(1, (size / 256) * 0.9);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      ctx.stroke();

      // Bare metal scratches are shinier (lower roughness) and cut slightly into heightfield
      rctx.strokeStyle = isBareMetal ? 'rgba(55,55,55,0.65)' : 'rgba(230,230,230,0.45)';
      rctx.lineWidth = Math.max(1, size / 256);
      rctx.beginPath();
      rctx.moveTo(x, y);
      rctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      rctx.stroke();

      hctx.strokeStyle = 'rgba(52,52,52,0.55)';
      hctx.beginPath();
      hctx.moveTo(x, y);
      hctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      hctx.stroke();
    }
  }

  const uvRep = surfaceType === 'polymer_stipple' ? 12 : surfaceType === 'rubber_ribbed' ? 8 : 5;

  const albedoMap = new THREE.CanvasTexture(colorC);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(uvRep, uvRep);
  albedoMap.anisotropy = anisotropy;

  const normalMap = heightCanvasToNormalTexture(
    heightC,
    surfaceType === 'polymer_stipple' ? 1.8 : surfaceType === 'rubber_ribbed' ? 1.5 : 0.14,
    uvRep,
    uvRep,
    anisotropy
  );

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(uvRep, uvRep);
  roughnessMap.anisotropy = anisotropy;

  return { albedoMap, normalMap, roughnessMap };
}
