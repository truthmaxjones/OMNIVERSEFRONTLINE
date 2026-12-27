import * as THREE from 'three';
import {
  ATTACHMENTS,
  getWeaponById,
  validateWeaponConfiguration,
  WEAPON_FINISHES,
} from '../../data/weapons';
import { AttachmentSlot, WeaponConfiguration } from '../../types/game';
import { TextureQualityTier } from '../materials/heroTextures';
import { buildHeroM4A1 } from './m4a1HeroBuilder';

export interface BuiltWeaponRig {
  root: THREE.Group;
  muzzleTip: THREE.Object3D;
  parts: Partial<Record<AttachmentSlot | 'receiver', { group: THREE.Group; basePos: THREE.Vector3; explodeOffset: THREE.Vector3 }>>;
  setExplode: (amount: number) => void;
  setBoltCycle: (amount: number) => void;
  setMagDrop: (amount: number) => void;
  dispose: () => void;
}

function createWeatheringTexture(baseHex: number, weathering: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const col = new THREE.Color(baseHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  // Subtle brushed metal machining lines
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < size; y += 3) {
    ctx.fillRect(0, y, size, 1);
  }

  // Cosmetic weathering scratches & field dust proportional to weathering [0..1]
  if (weathering > 0.02) {
    const scratchCount = Math.floor(weathering * 140);
    for (let i = 0; i < scratchCount; i++) {
      const x = (i * 47) % size;
      const y = (i * 83) % size;
      const len = 4 + (i % 14) * weathering;
      ctx.strokeStyle = i % 3 === 0 ? `rgba(215,220,225,${0.25 * weathering})` : `rgba(82,66,48,${0.22 * weathering})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + ((i % 3) - 1) * 2);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function buildProceduralWeapon(
  rawConfig: WeaponConfiguration,
  qualityTier: TextureQualityTier = 'medium'
): BuiltWeaponRig {
  const { sanitized: config } = validateWeaponConfiguration(rawConfig);
  if (config.weaponId === 'm4a1') {
    return buildHeroM4A1(config, qualityTier);
  }
  const def = getWeaponById(config.weaponId);
  const finish = WEAPON_FINISHES[config.finish] ?? WEAPON_FINISHES.matte_oxide;

  const root = new THREE.Group();
  root.name = `Weapon_${def.id}`;

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const primaryTex = createWeatheringTexture(finish.primaryHex, config.weathering);
  texs.push(primaryTex);

  const primaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: primaryTex,
      color: 0xffffff,
      metalness: Math.max(0.15, finish.metalness - config.weathering * 0.14),
      roughness: Math.min(0.88, finish.roughness + config.weathering * 0.28),
    })
  );

  const secondaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: finish.secondaryHex,
      metalness: 0.22,
      roughness: 0.72,
    })
  );

  const barrelSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262a2e,
      metalness: 0.86,
      roughness: 0.3 + config.weathering * 0.16,
    })
  );

  const opticGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a6a8a,
      emissive: 0x0b2a38,
      emissiveIntensity: 0.5,
      metalness: 0.2,
      roughness: 0.08,
    })
  );

  const redDotEmissiveMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xff4530 })
  );

  const parts: BuiltWeaponRig['parts'] = {};
  const registerPart = (
    key: AttachmentSlot | 'receiver',
    explodeOffset: THREE.Vector3
  ): THREE.Group => {
    const g = new THREE.Group();
    g.name = `Part_${key}`;
    root.add(g);
    parts[key] = { group: g, basePos: g.position.clone(), explodeOffset };
    return g;
  };

  const sil = def.silhouette;
  // Weapon local coordinate frame: +Z points forward (toward muzzle), +Y up, +X right.
  const isPistol = def.category === 'handgun';

  // --- 1. RECEIVER / SLIDE ---
  const receiverGroup = registerPart('receiver', new THREE.Vector3(0, 0, 0));
  const boltOrSlideGroup = new THREE.Group();
  receiverGroup.add(boltOrSlideGroup);

  if (isPistol) {
    // Lower polymer/alloy frame + dust cover rail
    const frame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(sil.bodyWidth, 0.024, sil.bodyLength * 0.92)),
      secondaryMat
    );
    frame.position.set(0, 0.008, sil.bodyLength * 0.05);
    receiverGroup.add(frame);

    // Trigger guard & trigger
    const guardBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.005, 0.055)), secondaryMat);
    guardBot.position.set(0, -0.026, 0.025);
    const guardFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.032, 0.006)), secondaryMat);
    guardFront.position.set(0, -0.01, 0.052);
    const trigger = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.022, 0.007)), barrelSteelMat);
    trigger.position.set(0, -0.012, 0.024);
    trigger.rotation.x = 0.25;
    receiverGroup.add(guardBot, guardFront, trigger);

    // Slide (Beretta M9 has distinctive open-top slide cutout exposing barrel!)
    if (sil.receiverStyle === 'pistol_open') {
      const slideBack = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(sil.bodyWidth * 1.02, 0.03, sil.bodyLength * 0.4)),
        primaryMat
      );
      slideBack.position.set(0, 0.034, -sil.bodyLength * 0.24);
      const slideFront = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(sil.bodyWidth * 0.98, 0.026, sil.bodyLength * 0.22)),
        primaryMat
      );
      slideFront.position.set(0, 0.032, sil.bodyLength * 0.36);
      for (const s of [-1, 1]) {
        const railSide = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.006, 0.016, sil.bodyLength * 0.44)),
          primaryMat
        );
        railSide.position.set(s * (sil.bodyWidth * 0.44), 0.026, sil.bodyLength * 0.08);
        boltOrSlideGroup.add(railSide);
      }
      boltOrSlideGroup.add(slideBack, slideFront);
    } else {
      const slide = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(sil.bodyWidth * 1.02, 0.032, sil.bodyLength)),
        primaryMat
      );
      slide.position.set(0, 0.034, sil.bodyLength * 0.05);
      boltOrSlideGroup.add(slide);
    }
  } else {
    // Long gun / SMG upper & lower receiver
    const recLen = Math.min(0.28, sil.bodyLength * 0.46);
    const upper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(sil.bodyWidth * 0.92, 0.055, recLen)),
      primaryMat
    );
    upper.position.set(0, 0.042, 0.04);
    receiverGroup.add(upper);

    const lower = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(sil.bodyWidth * 0.86, 0.044, recLen * 0.85)),
      sil.receiverStyle === 'scar' || sil.receiverStyle === 'bolt_action' ? primaryMat : secondaryMat
    );
    lower.position.set(0, -0.002, 0.02);
    receiverGroup.add(lower);

    // Top Picatinny rail spine
    const topRail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.024, 0.01, recLen * 1.02)),
      barrelSteelMat
    );
    topRail.position.set(0, 0.074, 0.04);
    receiverGroup.add(topRail);

    // Trigger guard
    const tGuard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.006, 0.065)), secondaryMat);
    tGuard.position.set(0, -0.038, -0.015);
    receiverGroup.add(tGuard);

    // Bolt handle / charging handle distinctive per model
    if (sil.receiverStyle === 'bolt_action') {
      const boltBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 10)), barrelSteelMat);
      boltBody.rotation.x = Math.PI / 2;
      boltBody.position.set(0, 0.045, -0.02);
      const boltHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.055, 8)), barrelSteelMat);
      boltHandle.rotation.z = Math.PI / 2.4;
      boltHandle.position.set(-0.036, 0.036, -0.055);
      const boltKnob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.011, 8, 8)), barrelSteelMat);
      boltKnob.position.set(-0.06, 0.024, -0.055);
      boltOrSlideGroup.add(boltBody, boltHandle, boltKnob);
    } else {
      const ch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.012, 0.02)), barrelSteelMat);
      ch.position.set(sil.receiverStyle === 'ak12' || sil.receiverStyle === 'scar' ? -0.035 : 0, 0.052, sil.receiverStyle === 'mp5' ? 0.19 : -0.08);
      boltOrSlideGroup.add(ch);
    }
  }

  // --- 2. BARREL ---
  const barrelAtt = config.attachments.barrel ? ATTACHMENTS[config.attachments.barrel] : undefined;
  const effBarrelLen = Math.max(0.08, sil.barrelLength + (barrelAtt?.lengthDelta ?? 0));
  const barrelStartZ = isPistol ? 0.0 : 0.15;
  const barrelEndZ = barrelStartZ + effBarrelLen;

  const barrelGroup = registerPart('barrel', new THREE.Vector3(0, 0, 0.14));
  const barrelGeo = trackGeo(new THREE.CylinderGeometry(sil.barrelRadius, sil.barrelRadius * 1.08, effBarrelLen, 12));
  barrelGeo.rotateX(Math.PI / 2);
  const barrelMesh = new THREE.Mesh(barrelGeo, barrelSteelMat);
  barrelMesh.position.set(0, isPistol ? 0.034 : 0.044, barrelStartZ + effBarrelLen * 0.5);
  barrelGroup.add(barrelMesh);

  // AK-12 gas tube above barrel or shotgun under-barrel magazine tube
  if (sil.receiverStyle === 'ak12') {
    const gasTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, effBarrelLen * 0.56, 8)).rotateX(Math.PI / 2), secondaryMat);
    gasTube.position.set(0, 0.068, barrelStartZ + effBarrelLen * 0.3);
    const gasBlock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.036, 0.028)), barrelSteelMat);
    gasBlock.position.set(0, 0.058, barrelStartZ + effBarrelLen * 0.58);
    barrelGroup.add(gasTube, gasBlock);
  }
  if (def.category === 'shotgun') {
    const tubeExt = config.attachments.magazine === 'mag_tube_ext' ? 0.09 : 0;
    const magTubeLen = effBarrelLen * 0.8 + tubeExt;
    const magTube = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.013, 0.013, magTubeLen, 10)).rotateX(Math.PI / 2),
      barrelSteelMat
    );
    magTube.position.set(0, 0.016, barrelStartZ + magTubeLen * 0.5);
    barrelGroup.add(magTube);
  }

  // --- 3. MUZZLE DEVICE ---
  const muzzleAtt = config.attachments.muzzle ? ATTACHMENTS[config.attachments.muzzle] : undefined;
  const muzzleGroup = registerPart('muzzle', new THREE.Vector3(0, 0, 0.26));
  const muzzleLen = muzzleAtt?.lengthDelta ?? 0;

  if (muzzleAtt && muzzleAtt.visualStyle !== 'none') {
    if (muzzleAtt.visualStyle.startsWith('suppressor')) {
      const r = isPistol ? 0.017 : 0.021;
      const sup = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(r, r, muzzleLen, 14)).rotateX(Math.PI / 2),
        barrelSteelMat
      );
      sup.position.set(0, isPistol ? 0.034 : 0.044, barrelEndZ + muzzleLen * 0.5);
      muzzleGroup.add(sup);
    } else if (muzzleAtt.visualStyle === 'brake') {
      const brake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.024, muzzleLen)), barrelSteelMat);
      brake.position.set(0, isPistol ? 0.034 : 0.044, barrelEndZ + muzzleLen * 0.5);
      muzzleGroup.add(brake);
    } else {
      const fh = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(sil.barrelRadius * 1.45, sil.barrelRadius * 1.25, Math.max(0.04, muzzleLen), 8)).rotateX(Math.PI / 2),
        barrelSteelMat
      );
      fh.position.set(0, isPistol ? 0.034 : 0.044, barrelEndZ + Math.max(0.04, muzzleLen) * 0.5);
      muzzleGroup.add(fh);
    }
  }

  // Muzzle tip anchor for gameplay tracers & muzzle flash
  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, isPistol ? 0.034 : 0.044, barrelEndZ + muzzleLen + 0.02);
  muzzleGroup.add(muzzleTip);

  // --- 4. HANDGUARD / FOREND ---
  if (!isPistol) {
    const hgAtt = config.attachments.handguard ? ATTACHMENTS[config.attachments.handguard] : undefined;
    const hgGroup = registerPart('handguard', new THREE.Vector3(0, 0.07, 0.1));
    const hgLen = Math.min(effBarrelLen * 0.72, 0.32);
    const hgStyle = hgAtt?.visualStyle ?? 'polymer';

    const hgMat = hgStyle === 'quad_rail' || hgStyle === 'mlok' || hgStyle === 'chassis_rail' ? primaryMat : secondaryMat;
    const hgH = hgStyle === 'mlok' ? 0.046 : 0.056;
    const hgW = hgStyle === 'mlok' ? 0.042 : 0.052;
    const hgMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hgW, hgH, hgLen)), hgMat);
    hgMesh.position.set(0, def.category === 'shotgun' ? 0.016 : 0.042, barrelStartZ + hgLen * 0.5 + 0.01);
    hgGroup.add(hgMesh);

    // Rail ribs / M-LOK vents for silhouette detail
    if (hgStyle === 'quad_rail' || hgStyle === 'ribbed') {
      for (let i = 0; i < 6; i++) {
        const rib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hgW * 1.12, hgH * 1.06, 0.012)), barrelSteelMat);
        rib.position.set(0, def.category === 'shotgun' ? 0.016 : 0.042, barrelStartZ + 0.03 + i * (hgLen / 6.5));
        hgGroup.add(rib);
      }
    }
  }

  // --- 5. OPTIC ---
  const opticAtt = config.attachments.optic ? ATTACHMENTS[config.attachments.optic] : undefined;
  const opticGroup = registerPart('optic', new THREE.Vector3(0, 0.14, 0));
  const opticBaseY = isPistol ? 0.052 : 0.082;
  const opticZ = isPistol ? -0.025 : 0.045;

  if (!opticAtt || opticAtt.visualStyle === 'irons') {
    // Front & rear iron sights
    const rearSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.016, 0.016)), barrelSteelMat);
    rearSight.position.set(0, opticBaseY + 0.004, isPistol ? -0.07 : -0.06);
    const frontSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.018, 0.012)), barrelSteelMat);
    frontSight.position.set(0, opticBaseY + 0.005, isPistol ? sil.bodyLength * 0.47 : barrelEndZ - 0.03);
    opticGroup.add(rearSight, frontSight);
  } else if (opticAtt.visualStyle === 'micro_red_dot') {
    const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.022, 0.042)), barrelSteelMat);
    hood.position.set(0, opticBaseY + 0.01, opticZ);
    const dot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0025, 6, 6)), redDotEmissiveMat);
    dot.position.set(0, opticBaseY + 0.012, opticZ);
    opticGroup.add(hood, dot);
  } else if (opticAtt.visualStyle === 'tube_red_dot' || opticAtt.visualStyle === 'holo') {
    const mount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.02, 0.065)), barrelSteelMat);
    mount.position.set(0, opticBaseY + 0.008, opticZ);
    const body =
      opticAtt.visualStyle === 'holo'
        ? new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.042, 0.085)), secondaryMat)
        : new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.019, 0.019, 0.095, 12)).rotateX(Math.PI / 2), secondaryMat);
    body.position.set(0, opticBaseY + 0.034, opticZ);
    const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.014, 10)), opticGlassMat);
    lens.position.set(0, opticBaseY + 0.034, opticZ + 0.046);
    opticGroup.add(mount, body, lens);
  } else {
    // Prism 4x / LPVO / Precision 12x Scope
    const isSniper = opticAtt.visualStyle === 'sniper_scope';
    const scopeLen = isSniper ? 0.34 : opticAtt.visualStyle === 'lpvo' ? 0.25 : 0.16;
    const objR = isSniper ? 0.028 : 0.02;
    const tube = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.016, 0.016, scopeLen, 12)).rotateX(Math.PI / 2),
      barrelSteelMat
    );
    tube.position.set(0, opticBaseY + 0.042, opticZ + 0.02);
    const bell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(objR, 0.017, 0.07, 12)).rotateX(Math.PI / 2),
      barrelSteelMat
    );
    bell.position.set(0, opticBaseY + 0.042, opticZ + 0.02 + scopeLen * 0.44);
    const ring1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.04, 0.018)), secondaryMat);
    ring1.position.set(0, opticBaseY + 0.022, opticZ - 0.025);
    const ring2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.04, 0.018)), secondaryMat);
    ring2.position.set(0, opticBaseY + 0.022, opticZ + 0.065);
    const turret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.018, 8)), barrelSteelMat);
    turret.position.set(0, opticBaseY + 0.062, opticZ + 0.02);
    const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(objR * 0.85, 12)), opticGlassMat);
    lens.position.set(0, opticBaseY + 0.042, opticZ + 0.02 + scopeLen * 0.56);
    opticGroup.add(tube, bell, ring1, ring2, turret, lens);
  }

  // --- 6. UNDERBARREL ACCESSORY ---
  const ubAtt = config.attachments.underbarrel ? ATTACHMENTS[config.attachments.underbarrel] : undefined;
  const ubGroup = registerPart('underbarrel', new THREE.Vector3(0, -0.11, 0.08));
  if (ubAtt && ubAtt.visualStyle !== 'none') {
    const ubZ = isPistol ? sil.bodyLength * 0.3 : barrelStartZ + 0.12;
    const ubY = isPistol ? -0.012 : 0.005;
    if (ubAtt.visualStyle === 'vertical_grip') {
      const vg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.013, 0.11, 10)), secondaryMat);
      vg.position.set(0, ubY - 0.055, ubZ);
      ubGroup.add(vg);
    } else if (ubAtt.visualStyle === 'angled_grip') {
      const ag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.036, 0.11)), secondaryMat);
      ag.position.set(0, ubY - 0.018, ubZ);
      ag.rotation.x = 0.28;
      ubGroup.add(ag);
    } else if (ubAtt.visualStyle === 'bipod') {
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006, 0.005, 0.18, 8)), barrelSteelMat);
        leg.position.set(s * 0.032, ubY - 0.075, ubZ + 0.08);
        leg.rotation.z = s * 0.25;
        leg.rotation.x = 0.18;
        ubGroup.add(leg);
      }
    } else if (ubAtt.visualStyle === 'laser') {
      const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.026, 0.095)), secondaryMat);
      box.position.set(0, 0.084, ubZ + 0.05);
      ubGroup.add(box);
    } else if (ubAtt.visualStyle === 'light') {
      const lamp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.012, 0.075, 10)).rotateX(Math.PI / 2), barrelSteelMat);
      lamp.position.set(isPistol ? 0 : 0.034, isPistol ? -0.014 : 0.038, ubZ);
      ubGroup.add(lamp);
    }
  }

  // --- 7. GRIP ---
  const gripGroup = registerPart('grip', new THREE.Vector3(0, -0.09, -0.05));
  const gripAtt = config.attachments.grip ? ATTACHMENTS[config.attachments.grip] : undefined;
  const gripMat = gripAtt?.visualStyle === 'rubber' ? barrelSteelMat : secondaryMat;
  if (isPistol) {
    const pGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sil.bodyWidth * 0.94, 0.115, 0.048)), gripMat);
    pGrip.position.set(0, -0.048, -0.045);
    pGrip.rotation.x = 0.26;
    gripGroup.add(pGrip);
  } else if (sil.receiverStyle !== 'shotgun_pump' && sil.receiverStyle !== 'bolt_action') {
    const rGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.11, 0.044)), gripMat);
    rGrip.position.set(0, -0.062, -0.055);
    rGrip.rotation.x = 0.28;
    gripGroup.add(rGrip);
  }

  // --- 8. MAGAZINE ---
  const magGroup = registerPart('magazine', new THREE.Vector3(0, -0.18, 0.04));
  const magAtt = config.attachments.magazine ? ATTACHMENTS[config.attachments.magazine] : undefined;
  const isExt = magAtt?.visualStyle === 'extended';
  const magLenMult = isExt ? 1.38 : 1.0;

  if (sil.magStyle === 'pistol_grip') {
    const baseplate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(sil.bodyWidth * 0.88, isExt ? 0.048 : 0.016, 0.046)),
      barrelSteelMat
    );
    baseplate.position.set(0, isExt ? -0.125 : -0.106, -0.06);
    baseplate.rotation.x = 0.26;
    magGroup.add(baseplate);
  } else if (sil.magStyle !== 'tube') {
    const magH = (sil.magStyle === 'dmr_box' ? 0.11 : 0.17) * magLenMult;
    const magW = sil.magStyle === 'curved_smg' || sil.magStyle === 'straight_smg' ? 0.028 : 0.034;
    const magD = sil.magStyle === 'box_762' || sil.magStyle === 'dmr_box' ? 0.072 : 0.056;
    const magZ = sil.receiverStyle === 'mp5' ? 0.11 : 0.085;
    const magMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(magW, magH, magD)),
      magAtt?.visualStyle === 'polymer' ? primaryMat : barrelSteelMat
    );
    magMesh.position.set(0, -0.025 - magH * 0.45, magZ);
    if (sil.magStyle === 'curved_smg' || sil.magStyle === 'ak_curved' || sil.magStyle === 'stanag') {
      magMesh.rotation.x = -0.18;
    }
    magGroup.add(magMesh);
  }

  // --- 9. STOCK ---
  if (!isPistol && sil.stockStyle !== 'none') {
    const stockGroup = registerPart('stock', new THREE.Vector3(0, 0, -0.18));
    const stockAtt = config.attachments.stock ? ATTACHMENTS[config.attachments.stock] : undefined;
    const collapsed = stockAtt?.visualStyle === 'collapsed';
    const stockLen = collapsed ? 0.11 : 0.24;

    if (sil.stockStyle === 'scar_boot') {
      const boot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.11, stockLen)), primaryMat);
      boot.position.set(0, 0.008, -0.1 - stockLen * 0.5);
      const cheek = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.026, stockLen * 0.55)), secondaryMat);
      cheek.position.set(0, 0.065, -0.1 - stockLen * 0.45);
      stockGroup.add(boot, cheek);
    } else if (sil.stockStyle === 'precision_chassis' || stockAtt?.visualStyle === 'precision_adj') {
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.105, stockLen + 0.05)), primaryMat);
      body.position.set(0, 0.004, -0.1 - stockLen * 0.52);
      const riser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.036, 0.11)), secondaryMat);
      riser.position.set(0, 0.068, -0.18);
      stockGroup.add(body, riser);
    } else {
      const buffer = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.016, 0.016, stockLen, 10)).rotateX(Math.PI / 2),
        barrelSteelMat
      );
      buffer.position.set(0, 0.038, -0.09 - stockLen * 0.5);

      const cheekBodyLen = collapsed ? 0.075 : 0.14;
      const cheekBody = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.038, 0.044, cheekBodyLen)),
        secondaryMat
      );
      cheekBody.position.set(0, 0.034, -0.09 - stockLen + cheekBodyLen * 0.5);

      const buttHeight = stockAtt?.visualStyle === 'crane' ? 0.096 : 0.088;
      const buttBack = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.036, buttHeight, 0.038)),
        secondaryMat
      );
      buttBack.position.set(0, 0.014, -0.09 - stockLen + 0.019);

      const buttPad = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.038, buttHeight + 0.006, 0.012)),
        barrelSteelMat
      );
      buttPad.position.set(0, 0.014, -0.09 - stockLen - 0.004);

      const lowerStrut = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.022, 0.016, cheekBodyLen * 0.85)),
        secondaryMat
      );
      lowerStrut.position.set(0, -0.004, -0.09 - stockLen + cheekBodyLen * 0.55);
      lowerStrut.rotation.x = -0.34;

      stockGroup.add(buffer, cheekBody, buttBack, buttPad, lowerStrut);
    }
  }

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return {
    root,
    muzzleTip,
    parts,
    setExplode(amount: number) {
      const clamped = Math.max(0, Math.min(1, amount));
      for (const entry of Object.values(parts)) {
        if (!entry) continue;
        entry.group.position.set(
          entry.basePos.x + entry.explodeOffset.x * clamped,
          entry.basePos.y + entry.explodeOffset.y * clamped,
          entry.basePos.z + entry.explodeOffset.z * clamped
        );
      }
    },
    setBoltCycle(amount: number) {
      boltOrSlideGroup.position.z = -Math.max(0, Math.min(1, amount)) * (isPistol ? 0.038 : 0.055);
    },
    setMagDrop(amount: number) {
      if (parts.magazine) {
        parts.magazine.group.position.y = parts.magazine.basePos.y - Math.max(0, Math.min(1, amount)) * 0.14;
      }
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
