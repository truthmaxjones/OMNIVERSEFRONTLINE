import * as THREE from 'three';
import { SurfaceMaterialType } from '../../types/game';

export interface MaterialSpec {
  type: SurfaceMaterialType;
  label: string;
  description: string;
  baseRoughness: number;
  metalness: number;
  impactColor: number;
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  baseColor: THREE.Color;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createProceduralTextureSet(
  type: SurfaceMaterialType,
  maxAniso: number,
  size = 256
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const linearScale = size / 256;
  const densityScale = linearScale * linearScale;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const rand = seededRand(type.split('').reduce((a, c) => a + c.charCodeAt(0) * 31, 1337));

  // Base fill
  const baseColors: Record<SurfaceMaterialType, [string, string]> = {
    soil: ['#5b4634', '#463425'],
    mud: ['#3d2e22', '#2b2017'],
    grass: ['#465934', '#384a28'],
    gravel: ['#6e6b63', '#525049'],
    rock: ['#636669', '#4a4d50'],
    concrete: ['#8d908e', '#767a78'],
    asphalt: ['#313538', '#232629'],
    wood: ['#7c5b3e', '#5d422a'],
    drywall: ['#d4d0c7', '#c5c0b6'],
    brick: ['#884738', '#6b3428'],
    glass: ['#8cb2bf', '#6d94a3'],
    metal: ['#5d656c', '#454c52'],
    water: ['#2d5663', '#1d3c47'],
  };

  const [c1, c2] = baseColors[type];
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#d8d8d8';
  rctx.fillRect(0, 0, size, size);

  if (type === 'brick') {
    const rows = Math.max(8, Math.round(8 * linearScale));
    const cols = Math.max(4, Math.round(4 * linearScale));
    const bh = size / rows;
    const bw = size / cols;
    ctx.fillStyle = '#a49b8c'; // mortar
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#282828';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#f5f5f5'; // matte recessed mortar
    rctx.fillRect(0, 0, size, size);
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + offset;
        const by = r * bh;
        const shade = Math.floor((rand() - 0.5) * 32);
        ctx.fillStyle = `rgb(${130 + shade}, ${66 + Math.floor(shade * 0.6)}, ${50 + Math.floor(shade * 0.5)})`;
        ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
        // Subtle kiln-fired mottling per brick
        ctx.fillStyle = `rgba(30,18,14,${0.06 + rand() * 0.12})`;
        ctx.fillRect(bx + 4, by + 3, (bw - 8) * (0.4 + rand() * 0.5), bh - 6);
        bctx.fillStyle = `rgb(${188 + Math.floor(rand() * 30)},${188 + Math.floor(rand() * 30)},${188 + Math.floor(rand() * 30)})`;
        bctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
        const rv = Math.floor(175 + rand() * 50);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
      }
    }
  } else if (type === 'wood') {
    rctx.fillStyle = '#c8c8c8';
    rctx.fillRect(0, 0, size, size);
    for (let i = 0; i < Math.round(84 * linearScale); i++) {
      const y = (i / 84) * size;
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.globalAlpha = 0.25 + rand() * 0.28;
      ctx.fillRect(0, y, size, 2 + rand() * 4);
      const bv = i % 2 === 0 ? 148 : 106;
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(0, y, size, 2.5);
      const rv = i % 2 === 0 ? 185 : 225;
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(0, y, size, 2.5);
    }
    ctx.globalAlpha = 1;
    // Subtle wood knots
    for (let k = 0; k < 4; k++) {
      const kx = 24 + rand() * (size - 48);
      const ky = 16 + rand() * (size - 32);
      ctx.fillStyle = 'rgba(42,27,16,0.45)';
      ctx.beginPath();
      ctx.ellipse(kx, ky, 9 + rand() * 6, 4 + rand() * 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Plank seams
    ctx.strokeStyle = 'rgba(22,15,10,0.62)';
    ctx.lineWidth = 2;
    bctx.strokeStyle = '#2a2a2a';
    bctx.lineWidth = 2;
    rctx.strokeStyle = '#f8f8f8';
    rctx.lineWidth = 2;
    for (let p = 1; p < 4; p++) {
      for (const targetCtx of [ctx, bctx, rctx]) {
        targetCtx.beginPath();
        targetCtx.moveTo(0, p * 64);
        targetCtx.lineTo(size, p * 64);
        targetCtx.stroke();
      }
    }
  } else if (type === 'concrete' || type === 'drywall') {
    // Weathered aggregate + mottled damp/dry roughness patches
    for (let i = 0; i < 24; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const pr = 18 + rand() * 36;
      const dark = rand() > 0.5;
      ctx.fillStyle = dark ? 'rgba(30,34,32,0.06)' : 'rgba(225,228,224,0.05)';
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      const rv = Math.floor(170 + rand() * 75);
      rctx.fillStyle = `rgba(${rv},${rv},${rv},0.35)`;
      rctx.beginPath();
      rctx.arc(px, py, pr, 0, Math.PI * 2);
      rctx.fill();
    }
    for (let i = 0; i < Math.round(1100 * densityScale); i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1 + rand() * 3.5;
      const v = rand() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgba(${v},${v},${v},${0.03 + rand() * 0.055})`;
      ctx.fillRect(x, y, r, r);
      const bv = Math.floor(105 + rand() * 48);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, r, r);
    }
    if (type === 'concrete') {
      // Expansion seams + subtle formwork tie holes
      ctx.strokeStyle = 'rgba(34,37,35,0.34)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, size - 2, size - 2);
      ctx.beginPath();
      ctx.moveTo(0, size * 0.5);
      ctx.lineTo(size, size * 0.5);
      ctx.stroke();
      bctx.strokeStyle = '#383838';
      bctx.lineWidth = 2;
      bctx.strokeRect(1, 1, size - 2, size - 2);
      for (const tx of [32, 128, 224]) {
        for (const ty of [64, 192]) {
          ctx.fillStyle = 'rgba(36,38,36,0.36)';
          ctx.beginPath();
          ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (type === 'metal') {
    rctx.fillStyle = '#929292';
    rctx.fillRect(0, 0, size, size);
    // Brushed steel horizontal grain + subtle oil-sheen variation
    for (let i = 0; i < Math.round(220 * linearScale); i++) {
      const y = rand() * size;
      const lum = Math.floor(82 + rand() * 44);
      ctx.fillStyle = `rgba(${lum},${lum + 4},${lum + 8},0.35)`;
      ctx.fillRect(0, y, size, 1 + rand() * 2);
      bctx.fillStyle = `rgb(${lum + 38},${lum + 38},${lum + 38})`;
      bctx.fillRect(0, y, size, 1.5);
      const rv = Math.floor(110 + rand() * 90);
      rctx.fillStyle = `rgba(${rv},${rv},${rv},0.4)`;
      rctx.fillRect(0, y, size, 1.5);
    }
    // Subtle brushed panel edges + rivets
    ctx.strokeStyle = 'rgba(205,214,222,0.28)';
    ctx.strokeRect(2, 2, size - 4, size - 4);
    rctx.strokeStyle = '#606060';
    rctx.strokeRect(2, 2, size - 4, size - 4);
  } else if (type === 'asphalt' || type === 'gravel') {
    const count = Math.round((type === 'gravel' ? 1600 : 1400) * densityScale);
    if (type === 'asphalt') {
      // Subtle worn tire-track lanes slightly glossier & darker
      ctx.fillStyle = 'rgba(18,20,22,0.22)';
      ctx.fillRect(size * 0.16, 0, size * 0.22, size);
      ctx.fillRect(size * 0.62, 0, size * 0.22, size);
      rctx.fillStyle = '#b4b4b4';
      rctx.fillRect(size * 0.16, 0, size * 0.22, size);
      rctx.fillRect(size * 0.62, 0, size * 0.22, size);
    }
    for (let i = 0; i < count; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const s = type === 'gravel' ? 2 + rand() * 4.5 : 1 + rand() * 2.5;
      const shade = type === 'gravel' ? Math.floor(72 + rand() * 82) : Math.floor(28 + rand() * 46);
      ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
      ctx.fillRect(x, y, s, s);
      const b = Math.floor(65 + rand() * 130);
      bctx.fillStyle = `rgb(${b},${b},${b})`;
      bctx.fillRect(x, y, s, s);
      const rv = Math.floor(165 + rand() * 80);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, s, s);
    }
    if (type === 'asphalt') {
      // Hairline tar expansion crack
      ctx.strokeStyle = 'rgba(14,15,17,0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 92);
      ctx.lineTo(84, 98);
      ctx.lineTo(164, 88);
      ctx.lineTo(size, 95);
      ctx.stroke();
    }
  } else if (type === 'grass') {
    for (let i = 0; i < Math.round(1800 * densityScale); i++) {
      const x = rand() * size;
      const y = rand() * size;
      const isDry = rand() < 0.14;
      const g = isDry ? Math.floor(82 + rand() * 24) : Math.floor(74 + rand() * 48);
      const r = isDry ? Math.floor(96 + rand() * 26) : Math.floor(g * 0.7 + rand() * 14);
      const b = Math.floor(g * 0.42);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 4 + rand() * 5);
      const bv = 95 + Math.floor(rand() * 85);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 4);
      const rv = 190 + Math.floor(rand() * 60);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, 2, 4);
    }
  } else if (type === 'rock') {
    for (let i = 0; i < Math.round(85 * densityScale); i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 14 + rand() * 44;
      const h = 10 + rand() * 34;
      const s = Math.floor(66 + rand() * 56);
      ctx.fillStyle = `rgba(${s},${s + 2},${s + 5},0.52)`;
      ctx.fillRect(x, y, w, h);
      const b = Math.floor(50 + rand() * 155);
      bctx.fillStyle = `rgba(${b},${b},${b},0.65)`;
      bctx.fillRect(x, y, w, h);
      const rv = Math.floor(145 + rand() * 95);
      rctx.fillStyle = `rgba(${rv},${rv},${rv},0.6)`;
      rctx.fillRect(x, y, w, h);
    }
    // Stratified granite mineral fissure lines + faint moss flecks
    ctx.strokeStyle = 'rgba(28,31,34,0.38)';
    ctx.lineWidth = 1.5;
    for (let f = 0; f < 6; f++) {
      const fy = rand() * size;
      ctx.beginPath();
      ctx.moveTo(0, fy);
      ctx.lineTo(size * 0.5, fy + (rand() - 0.5) * 20);
      ctx.lineTo(size, fy + (rand() - 0.5) * 14);
      ctx.stroke();
    }
  } else {
    // soil, mud, glass, water fine organic variation
    for (let i = 0; i < Math.round(1050 * densityScale); i++) {
      const x = rand() * size;
      const y = rand() * size;
      const s = 2 + rand() * 5;
      ctx.fillStyle = rand() > 0.5 ? c2 : c1;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(x, y, s, s);
      const b = Math.floor(85 + rand() * 85);
      bctx.fillStyle = `rgb(${b},${b},${b})`;
      bctx.fillRect(x, y, s, s);
      const rv = type === 'mud' ? Math.floor(80 + rand() * 140) : Math.floor(185 + rand() * 65);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, s, s);
    }
    ctx.globalAlpha = 1;
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAniso;

  return { map, bumpMap, roughnessMap };
}

function createBarkMaterial(maxAniso: number, trackTex: (t: THREE.Texture) => void, size = 256): THREE.MeshStandardMaterial {
  const linearScale = size / 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bctx = b.getContext('2d')!;

  const rand = seededRand(88421);
  ctx.fillStyle = '#473628';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, size, size);

  // Vertical Appalachian pine/oak bark ridges and dark furrows
  for (let i = 0; i < Math.round(160 * linearScale); i++) {
    const x = rand() * size;
    const w = 2 + rand() * 7;
    const isFurrow = rand() < 0.42;
    ctx.fillStyle = isFurrow
      ? `rgba(26,18,12,${0.45 + rand() * 0.35})`
      : `rgba(${86 + Math.floor(rand() * 28)},${68 + Math.floor(rand() * 22)},${52 + Math.floor(rand() * 18)},0.55)`;
    ctx.fillRect(x, 0, w, size);
    const bv = isFurrow ? Math.floor(30 + rand() * 45) : Math.floor(155 + rand() * 75);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, 0, w, size);
  }
  // Subtle pale lichen flecks
  for (let i = 0; i < Math.round(38 * linearScale * linearScale); i++) {
    ctx.fillStyle = 'rgba(132,144,124,0.22)';
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 3 + rand() * 6, 2 + rand() * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 3);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 3);
  bumpMap.anisotropy = maxAniso;

  trackTex(map);
  trackTex(bumpMap);

  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    bumpMap,
    bumpScale: 0.09,
    roughness: 0.92,
    metalness: 0.0,
  });
}

export class PbrMaterialLibrary {
  private specs = new Map<SurfaceMaterialType, MaterialSpec>();
  private textures: THREE.Texture[] = [];
  private textureSets = new Map<SurfaceMaterialType, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture }>();
  private weatherMaterials: Array<{ material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial; baseRoughness: number; baseColor: THREE.Color }> = [];
  private barkMaterial: THREE.MeshStandardMaterial;
  private readonly textureSize: number;
  private maxAnisotropy: number;
  private readonly hardwareMaxAnisotropy: number;

  constructor(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean) {
    const mobileLike = /Android|iPhone|iPad/i.test(navigator.userAgent);
    const deviceMemory = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? (mobileLike ? 4 : 8));
    const constrainedDevice = mobileLike && deviceMemory <= 4;
    this.textureSize = Math.max(128, Math.min(isSoftwareGl ? 256 : constrainedDevice ? 384 : 512, renderer.capabilities.maxTextureSize));
    this.hardwareMaxAnisotropy = Math.max(1, renderer.capabilities.getMaxAnisotropy());
    this.maxAnisotropy = Math.min(isSoftwareGl ? 2 : constrainedDevice ? 4 : 8, this.hardwareMaxAnisotropy);
    this.barkMaterial = createBarkMaterial(this.maxAnisotropy, (t) => this.textures.push(t), this.textureSize);

    const defs: Array<{
      type: SurfaceMaterialType;
      label: string;
      description: string;
      roughness: number;
      metalness: number;
      bumpScale: number;
      impactColor: number;
      repeat: number;
    }> = [
      { type: 'soil', label: 'Appalachian Soil', description: 'Loamy forest earth with organic grit and soft impact absorption.', roughness: 0.92, metalness: 0.0, bumpScale: 0.06, impactColor: 0x6b4f35, repeat: 4 },
      { type: 'mud', label: 'Wet Shoreline Mud', description: 'Saturated clay mud with low roughness sheen along creek banks.', roughness: 0.42, metalness: 0.04, bumpScale: 0.05, impactColor: 0x3b2a1c, repeat: 3 },
      { type: 'grass', label: 'Woodland Grass', description: 'Layered southeastern meadow turf and pine-needle understory.', roughness: 0.88, metalness: 0.0, bumpScale: 0.05, impactColor: 0x4f6338, repeat: 6 },
      { type: 'gravel', label: 'Crushed Gravel', description: 'Compacted aggregate road shoulder and range floor.', roughness: 0.86, metalness: 0.02, bumpScale: 0.08, impactColor: 0x827d73, repeat: 4 },
      { type: 'rock', label: 'Appalachian Granite', description: 'Fractured ridge bedrock with coarse mineral relief.', roughness: 0.8, metalness: 0.05, bumpScale: 0.1, impactColor: 0x9aa0a6, repeat: 3 },
      { type: 'concrete', label: 'Reinforced Concrete', description: 'Poured military pad concrete with weathered expansion seams.', roughness: 0.84, metalness: 0.02, bumpScale: 0.05, impactColor: 0xb8bab6, repeat: 2 },
      { type: 'asphalt', label: 'Installation Asphalt', description: 'Aggregate roadway tarmac with subtle tire wear and rain sheen.', roughness: 0.76, metalness: 0.04, bumpScale: 0.05, impactColor: 0x454a4f, repeat: 4 },
      { type: 'wood', label: 'Structural Timber', description: 'Weathered pine planks and tactical barricade lumber.', roughness: 0.78, metalness: 0.0, bumpScale: 0.06, impactColor: 0xa67c52, repeat: 2 },
      { type: 'drywall', label: 'Interior Drywall', description: 'Matte gypsum interior partition paneling with chalky dust response.', roughness: 0.9, metalness: 0.0, bumpScale: 0.02, impactColor: 0xe6e2d8, repeat: 2 },
      { type: 'brick', label: 'Masonry Brick', description: 'Kiln-fired red clay masonry with recessed mortar courses.', roughness: 0.85, metalness: 0.0, bumpScale: 0.09, impactColor: 0xa85542, repeat: 2 },
      { type: 'glass', label: 'Ballistic Glass', description: 'Reflective laminated glazing with crisp specular highlight and shatter VFX.', roughness: 0.08, metalness: 0.1, bumpScale: 0.01, impactColor: 0xcbe8f5, repeat: 1 },
      { type: 'metal', label: 'AR500 Range Steel', description: 'Brushed tactical steel plating producing sparks and metallic clang.', roughness: 0.36, metalness: 0.86, bumpScale: 0.04, impactColor: 0xffc864, repeat: 2 },
      { type: 'water', label: 'Appalachian Water', description: 'Translucent flowing stream and calm pond water with specular ripples.', roughness: 0.12, metalness: 0.15, bumpScale: 0.03, impactColor: 0x8cc2d4, repeat: 4 },
    ];

    for (const d of defs) {
      const { map, bumpMap, roughnessMap } = createProceduralTextureSet(d.type, this.maxAnisotropy, this.textureSize);
      this.textureSets.set(d.type, { map, bumpMap, roughnessMap });
      map.repeat.set(d.repeat, d.repeat);
      bumpMap.repeat.set(d.repeat, d.repeat);
      roughnessMap.repeat.set(d.repeat, d.repeat);
      this.textures.push(map, bumpMap, roughnessMap);

      let material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
      if (d.type === 'glass') {
        material = new THREE.MeshPhysicalMaterial({
          color: 0xb7d9e6,
          roughness: 0.08,
          metalness: 0.1,
          transparent: true,
          opacity: isSoftwareGl ? 0.42 : 0.38,
          transmission: isSoftwareGl ? 0 : 0.55,
          ior: 1.52,
          depthWrite: false,
        });
      } else if (d.type === 'water') {
        material = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map,
          bumpMap,
          bumpScale: d.bumpScale,
          roughness: d.roughness,
          metalness: d.metalness,
          transparent: true,
          opacity: 0.78,
        });
      } else {
        material = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map,
          bumpMap,
          bumpScale: d.bumpScale,
          roughnessMap,
          roughness: d.roughness,
          metalness: d.metalness,
        });
      }

      this.specs.set(d.type, {
        type: d.type,
        label: d.label,
        description: d.description,
        baseRoughness: d.roughness,
        metalness: d.metalness,
        impactColor: d.impactColor,
        material,
        baseColor: material.color.clone(),
      });
    }
  }

  getSpec(type: SurfaceMaterialType): MaterialSpec {
    return this.specs.get(type)!;
  }

  getMaterial(type: SurfaceMaterialType): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
    return this.specs.get(type)!.material;
  }

  getBarkMaterial(): THREE.MeshStandardMaterial {
    return this.barkMaterial;
  }

  getAllSpecs(): MaterialSpec[] {
    return Array.from(this.specs.values());
  }


  /**
   * Updates anisotropic filtering across all PBR textures in real time,
   * clamped safely to the WebGL context's hardware capability limit.
   */
  setAnisotropy(requestedAnisotropy: number): number {
    const clamped = Math.max(1, Math.min(Math.round(requestedAnisotropy), this.hardwareMaxAnisotropy));
    if (clamped === this.maxAnisotropy) return clamped;
    this.maxAnisotropy = clamped;
    for (const tex of this.textures) {
      tex.anisotropy = clamped;
      tex.needsUpdate = true;
    }
    return clamped;
  }

  /**
   * Builds a biome-aware terrain atlas with smooth multi-sample biome transition
   * blending across a 1.8m radial kernel so surface boundaries (grass/mud/gravel/rock/asphalt)
   * feather organically instead of hard single-texel steps.
   */
  createTerrainTextureSet(
    worldSize: number,
    surfaceAt: (x: number, z: number) => SurfaceMaterialType,
    size = this.textureSize
  ): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
    type PixelSource = { data: Uint8ClampedArray; width: number; height: number; repeatX: number; repeatY: number };
    const readSource = (texture: THREE.CanvasTexture): PixelSource => {
      const image = texture.image as HTMLCanvasElement;
      const context = image.getContext('2d');
      if (!context) throw new Error('Terrain material source canvas is unavailable.');
      return {
        data: context.getImageData(0, 0, image.width, image.height).data,
        width: image.width,
        height: image.height,
        repeatX: texture.repeat.x,
        repeatY: texture.repeat.y,
      };
    };
    const sources = new Map<SurfaceMaterialType, {
      color: PixelSource; bump: PixelSource; roughness: PixelSource;
    }>();
    for (const [type, set] of this.textureSets) {
      sources.set(type, {
        color: readSource(set.map),
        bump: readSource(set.bumpMap),
        roughness: readSource(set.roughnessMap),
      });
    }

    const colorCanvas = document.createElement('canvas');
    const bumpCanvas = document.createElement('canvas');
    const roughCanvas = document.createElement('canvas');
    for (const canvas of [colorCanvas, bumpCanvas, roughCanvas]) {
      canvas.width = size;
      canvas.height = size;
    }
    const colorCtx = colorCanvas.getContext('2d')!;
    const bumpCtx = bumpCanvas.getContext('2d')!;
    const roughCtx = roughCanvas.getContext('2d')!;
    const colorImage = colorCtx.createImageData(size, size);
    const bumpImage = bumpCtx.createImageData(size, size);
    const roughImage = roughCtx.createImageData(size, size);

    const sampleLuma = (source: PixelSource, u: number, v: number): number => {
      const ru = ((u * source.repeatX) % 1 + 1) % 1;
      const rv = ((v * source.repeatY) % 1 + 1) % 1;
      const px = Math.min(source.width - 1, Math.floor(ru * source.width));
      const py = Math.min(source.height - 1, Math.floor((1 - rv) * source.height));
      const index = (py * source.width + px) * 4;
      return (source.data[index] * 0.2126 + source.data[index + 1] * 0.7152 + source.data[index + 2] * 0.0722) / 255;
    };

    const sampleChannel = (source: PixelSource, u: number, v: number): number => {
      const ru = ((u * source.repeatX) % 1 + 1) % 1;
      const rv = ((v * source.repeatY) % 1 + 1) % 1;
      const px = Math.min(source.width - 1, Math.floor(ru * source.width));
      const py = Math.min(source.height - 1, Math.floor((1 - rv) * source.height));
      return source.data[(py * source.width + px) * 4];
    };

    // 5-tap cross kernel in world meters for organic biome border blending
    const blendRadiusM = 1.85;
    const offsets: Array<[number, number, number]> = [
      [0, 0, 0.44],
      [blendRadiusM, 0, 0.14],
      [-blendRadiusM, 0, 0.14],
      [0, blendRadiusM, 0.14],
      [0, -blendRadiusM, 0.14],
    ];
    const fallback = sources.get('soil')!;

    for (let y = 0; y < size; y++) {
      const v = 1 - y / Math.max(1, size - 1);
      const worldZ = (v - 0.5) * worldSize;
      for (let x = 0; x < size; x++) {
        const u = x / Math.max(1, size - 1);
        const worldX = (u - 0.5) * worldSize;

        // Fast path: check center + 4 neighbors; only multi-sample when near a biome border
        const centerType = surfaceAt(worldX, worldZ);
        const n1 = surfaceAt(worldX + blendRadiusM, worldZ);
        const n2 = surfaceAt(worldX - blendRadiusM, worldZ);
        const n3 = surfaceAt(worldX, worldZ + blendRadiusM);
        const n4 = surfaceAt(worldX, worldZ - blendRadiusM);

        let luma = 0;
        let bumpVal = 0;
        let roughVal = 0;

        if (centerType === n1 && centerType === n2 && centerType === n3 && centerType === n4) {
          const source = sources.get(centerType) ?? fallback;
          luma = sampleLuma(source.color, u, v);
          bumpVal = sampleChannel(source.bump, u, v);
          roughVal = sampleChannel(source.roughness, u, v);
        } else {
          const tapTypes: SurfaceMaterialType[] = [centerType, n1, n2, n3, n4];
          for (let k = 0; k < 5; k++) {
            const w = offsets[k][2];
            const source = sources.get(tapTypes[k]) ?? fallback;
            luma += sampleLuma(source.color, u, v) * w;
            bumpVal += sampleChannel(source.bump, u, v) * w;
            roughVal += sampleChannel(source.roughness, u, v) * w;
          }
        }

        const i = (y * size + x) * 4;
        // Grayscale albedo detail multiplies the existing biome vertex tint.
        const detail = Math.max(0.70, Math.min(1.14, 0.76 + luma * 0.36)) * 255;
        colorImage.data[i] = detail;
        colorImage.data[i + 1] = detail;
        colorImage.data[i + 2] = detail;
        colorImage.data[i + 3] = 255;
        bumpImage.data[i] = bumpVal;
        bumpImage.data[i + 1] = bumpVal;
        bumpImage.data[i + 2] = bumpVal;
        bumpImage.data[i + 3] = 255;
        roughImage.data[i] = roughVal;
        roughImage.data[i + 1] = roughVal;
        roughImage.data[i + 2] = roughVal;
        roughImage.data[i + 3] = 255;
      }
    }

    colorCtx.putImageData(colorImage, 0, 0);
    bumpCtx.putImageData(bumpImage, 0, 0);
    roughCtx.putImageData(roughImage, 0, 0);
    const map = new THREE.CanvasTexture(colorCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.colorSpace = THREE.NoColorSpace;
    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.colorSpace = THREE.NoColorSpace;
    for (const texture of [map, bumpMap, roughnessMap]) {
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.anisotropy = this.maxAnisotropy;
      texture.generateMipmaps = true;
      texture.needsUpdate = true;
      this.textures.push(texture);
    }
    return { map, bumpMap, roughnessMap };
  }

  registerWeatherMaterial(
    material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
    baseRoughness = material.roughness,
    baseColor = material.color.clone()
  ): void {
    this.weatherMaterials.push({ material, baseRoughness, baseColor: baseColor.clone() });
  }

  setWeatherWetness(wetness: number): void {
    const w = Math.max(0, Math.min(1, wetness));
    for (const spec of this.specs.values()) {
      if (spec.type === 'glass' || spec.type === 'water' || spec.type === 'drywall') continue;
      // Wet outdoor surfaces become visibly glossier/darker-reflective
      const targetRough = Math.max(0.14, spec.baseRoughness * (1 - w * 0.52));
      spec.material.roughness = targetRough;
      spec.material.color.copy(spec.baseColor).multiplyScalar(1 - w * 0.075);
    }
    for (const entry of this.weatherMaterials) {
      entry.material.roughness = Math.max(0.14, entry.baseRoughness * (1 - w * 0.52));
      entry.material.color.copy(entry.baseColor).multiplyScalar(1 - w * 0.075);
    }
  }

  dispose(): void {
    this.barkMaterial.dispose();
    for (const spec of this.specs.values()) {
      spec.material.dispose();
    }
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.specs.clear();
    this.textureSets.clear();
    this.weatherMaterials = [];
    this.textures = [];
  }
}
