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
  maxAniso: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = seededRand(type.split('').reduce((a, c) => a + c.charCodeAt(0) * 31, 1337));

  // Base fill
  const baseColors: Record<SurfaceMaterialType, [string, string]> = {
    soil: ['#5b4634', '#463425'],
    mud: ['#3d2e22', '#2b2017'],
    grass: ['#465934', '#384a28'],
    gravel: ['#6e6b63', '#525049'],
    rock: ['#636669', '#4a4d50'],
    concrete: ['#8d908e', '#767a78'],
    asphalt: ['#34383b', '#26292c'],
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

  if (type === 'brick') {
    const rows = 8;
    const cols = 4;
    const bh = size / rows;
    const bw = size / cols;
    ctx.fillStyle = '#a89f91'; // mortar
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#303030';
    bctx.fillRect(0, 0, size, size);
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + offset;
        const by = r * bh;
        const shade = Math.floor((rand() - 0.5) * 28);
        ctx.fillStyle = `rgb(${132 + shade}, ${68 + Math.floor(shade * 0.6)}, ${52 + Math.floor(shade * 0.5)})`;
        ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
        bctx.fillStyle = '#c8c8c8';
        bctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
      }
    }
  } else if (type === 'wood') {
    for (let i = 0; i < 64; i++) {
      const y = (i / 64) * size;
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.globalAlpha = 0.28 + rand() * 0.25;
      ctx.fillRect(0, y, size, 3 + rand() * 4);
      bctx.fillStyle = i % 2 === 0 ? '#969696' : '#6c6c6c';
      bctx.fillRect(0, y, size, 3);
    }
    ctx.globalAlpha = 1;
    // Plank seams
    ctx.strokeStyle = 'rgba(25,18,12,0.55)';
    ctx.lineWidth = 2;
    for (let p = 1; p < 4; p++) {
      ctx.beginPath();
      ctx.moveTo(0, p * 64);
      ctx.lineTo(size, p * 64);
      ctx.stroke();
    }
  } else if (type === 'concrete' || type === 'drywall') {
    // Subtle weathering & expansion joints
    for (let i = 0; i < 900; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1 + rand() * 3.5;
      const v = rand() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgba(${v},${v},${v},${0.03 + rand() * 0.05})`;
      ctx.fillRect(x, y, r, r);
      const bv = Math.floor(110 + rand() * 40);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, r, r);
    }
    if (type === 'concrete') {
      ctx.strokeStyle = 'rgba(40,42,40,0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, size - 2, size - 2);
    }
  } else if (type === 'metal') {
    // Brushed steel horizontal grain + rivet dots
    for (let i = 0; i < 180; i++) {
      const y = rand() * size;
      const lum = Math.floor(85 + rand() * 38);
      ctx.fillStyle = `rgba(${lum},${lum + 4},${lum + 8},0.35)`;
      ctx.fillRect(0, y, size, 1 + rand() * 2);
      bctx.fillStyle = `rgb(${lum + 40},${lum + 40},${lum + 40})`;
      bctx.fillRect(0, y, size, 1.5);
    }
    // Subtle wear edges
    ctx.strokeStyle = 'rgba(200,210,218,0.25)';
    ctx.strokeRect(2, 2, size - 4, size - 4);
  } else if (type === 'asphalt' || type === 'gravel') {
    const count = type === 'gravel' ? 1400 : 1200;
    for (let i = 0; i < count; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const s = type === 'gravel' ? 2 + rand() * 4.5 : 1 + rand() * 2.5;
      const shade = type === 'gravel' ? Math.floor(75 + rand() * 75) : Math.floor(32 + rand() * 42);
      ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
      ctx.fillRect(x, y, s, s);
      const b = Math.floor(70 + rand() * 120);
      bctx.fillStyle = `rgb(${b},${b},${b})`;
      bctx.fillRect(x, y, s, s);
    }
  } else if (type === 'grass') {
    for (let i = 0; i < 1500; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const g = Math.floor(78 + rand() * 44);
      const r = Math.floor(g * 0.72 + rand() * 14);
      const b = Math.floor(g * 0.44);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 4 + rand() * 5);
      bctx.fillStyle = `rgb(${100 + Math.floor(rand() * 70)},${100 + Math.floor(rand() * 70)},${100 + Math.floor(rand() * 70)})`;
      bctx.fillRect(x, y, 2, 4);
    }
  } else if (type === 'rock') {
    for (let i = 0; i < 65; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 16 + rand() * 42;
      const h = 12 + rand() * 34;
      const s = Math.floor(72 + rand() * 48);
      ctx.fillStyle = `rgba(${s},${s + 2},${s + 4},0.5)`;
      ctx.fillRect(x, y, w, h);
      const b = Math.floor(60 + rand() * 140);
      bctx.fillStyle = `rgba(${b},${b},${b},0.6)`;
      bctx.fillRect(x, y, w, h);
    }
  } else {
    // soil, mud, glass, water fine organic variation
    for (let i = 0; i < 950; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const s = 2 + rand() * 5;
      ctx.fillStyle = rand() > 0.5 ? c2 : c1;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(x, y, s, s);
      const b = Math.floor(90 + rand() * 75);
      bctx.fillStyle = `rgb(${b},${b},${b})`;
      bctx.fillRect(x, y, s, s);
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

  return { map, bumpMap };
}

export class PbrMaterialLibrary {
  private specs = new Map<SurfaceMaterialType, MaterialSpec>();
  private textures: THREE.Texture[] = [];

  constructor(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean) {
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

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
      { type: 'mud', label: 'Wet Shoreline Mud', description: 'Saturated clay mud with low roughness sheen along creek banks.', roughness: 0.38, metalness: 0.04, bumpScale: 0.05, impactColor: 0x3b2a1c, repeat: 3 },
      { type: 'grass', label: 'Woodland Grass', description: 'Layered southeastern meadow turf and pine-needle understory.', roughness: 0.88, metalness: 0.0, bumpScale: 0.05, impactColor: 0x4f6338, repeat: 6 },
      { type: 'gravel', label: 'Crushed Gravel', description: 'Compacted aggregate road shoulder and range floor.', roughness: 0.85, metalness: 0.02, bumpScale: 0.08, impactColor: 0x827d73, repeat: 4 },
      { type: 'rock', label: 'Appalachian Granite', description: 'Fractured ridge bedrock with coarse mineral relief.', roughness: 0.78, metalness: 0.05, bumpScale: 0.1, impactColor: 0x9aa0a6, repeat: 3 },
      { type: 'concrete', label: 'Reinforced Concrete', description: 'Poured military pad concrete with weathered expansion seams.', roughness: 0.82, metalness: 0.02, bumpScale: 0.05, impactColor: 0xb8bab6, repeat: 2 },
      { type: 'asphalt', label: 'Installation Asphalt', description: 'Aggregate roadway tarmac with subtle tire wear and rain sheen.', roughness: 0.74, metalness: 0.04, bumpScale: 0.05, impactColor: 0x454a4f, repeat: 4 },
      { type: 'wood', label: 'Structural Timber', description: 'Weathered pine planks and tactical barricade lumber.', roughness: 0.76, metalness: 0.0, bumpScale: 0.06, impactColor: 0xa67c52, repeat: 2 },
      { type: 'drywall', label: 'Interior Drywall', description: 'Matte gypsum interior partition paneling with chalky dust response.', roughness: 0.9, metalness: 0.0, bumpScale: 0.02, impactColor: 0xe6e2d8, repeat: 2 },
      { type: 'brick', label: 'Masonry Brick', description: 'Kiln-fired red clay masonry with recessed mortar courses.', roughness: 0.84, metalness: 0.0, bumpScale: 0.09, impactColor: 0xa85542, repeat: 2 },
      { type: 'glass', label: 'Ballistic Glass', description: 'Reflective laminated glazing with crisp specular highlight and shatter VFX.', roughness: 0.08, metalness: 0.1, bumpScale: 0.01, impactColor: 0xcbe8f5, repeat: 1 },
      { type: 'metal', label: 'AR500 Range Steel', description: 'Brushed tactical steel plating producing sparks and metallic clang.', roughness: 0.34, metalness: 0.88, bumpScale: 0.04, impactColor: 0xffc864, repeat: 2 },
      { type: 'water', label: 'Appalachian Water', description: 'Translucent flowing stream and calm pond water with specular ripples.', roughness: 0.12, metalness: 0.15, bumpScale: 0.03, impactColor: 0x8cc2d4, repeat: 4 },
    ];

    for (const d of defs) {
      const { map, bumpMap } = createProceduralTextureSet(d.type, maxAniso);
      map.repeat.set(d.repeat, d.repeat);
      bumpMap.repeat.set(d.repeat, d.repeat);
      this.textures.push(map, bumpMap);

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
      });
    }
  }

  getSpec(type: SurfaceMaterialType): MaterialSpec {
    return this.specs.get(type)!;
  }

  getMaterial(type: SurfaceMaterialType): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
    return this.specs.get(type)!.material;
  }

  getAllSpecs(): MaterialSpec[] {
    return Array.from(this.specs.values());
  }

  setWeatherWetness(wetness: number): void {
    const w = Math.max(0, Math.min(1, wetness));
    for (const spec of this.specs.values()) {
      if (spec.type === 'glass' || spec.type === 'water' || spec.type === 'drywall') continue;
      // Wet outdoor surfaces become visibly glossier/darker-reflective
      const targetRough = Math.max(0.14, spec.baseRoughness * (1 - w * 0.52));
      spec.material.roughness = targetRough;
    }
  }

  dispose(): void {
    for (const spec of this.specs.values()) {
      spec.material.dispose();
    }
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.specs.clear();
    this.textures = [];
  }
}
