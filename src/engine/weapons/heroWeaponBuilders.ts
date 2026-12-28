import * as THREE from 'three';
import {
  ATTACHMENTS,
  getWeaponById,
  validateWeaponConfiguration,
  WEAPON_FINISHES,
} from '../../data/weapons';
import { AttachmentSlot, WeaponConfiguration } from '../../types/game';
import {
  createWeaponPbrTextures,
  TextureQualityTier,
} from '../materials/heroTextures';
import { buildActiveSightMeta, resolveSightOpticKind } from './sightAlignment';
import {
  buildCurvedMagazineShape,
  computeCurvedMagazineFloorplate,
  computeSafeMagazineRib,
  CurvedMagazineParams,
} from './curvedMagazineProfile';
import { getWeaponExteriorSpec } from './weaponSpecs';
import {
  computeMagazineDropOffsetLocal,
  getMagazinePresentationSpec,
} from './magazinePresentation';
import type { BuiltWeaponRig } from './weaponBuilder';

/**
 * Extrudes a 2D side-profile shape (x = +Z forward, y = +Y up) centered on X = 0.
 */
function extrudeSideProfile(
  shape: THREE.Shape,
  widthX: number,
  bevelThickness = 0.0016,
  bevelSize = 0.0014,
  bevelSegments = 2
): THREE.BufferGeometry {
  const depth = Math.max(0.001, widthX - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 9,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Revolves a [radius, zCoord] profile cleanly along weapon +Z axis.
 */
function latheAlongZ(points: Array<[number, number]>, segments = 16): THREE.BufferGeometry {
  const vecs = points.map(([r, z]) => new THREE.Vector2(Math.max(0.0005, r), z));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Batched MIL-STD-1913 Picatinny rail teeth along any Z span (minimal draw calls for mobile).
 */
function buildRailTeeth(
  spans: Array<{ zStart: number; zEnd: number; x: number; y: number; clock: 12 | 3 | 6 | 9 }>,
  material: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.InstancedMesh | null {
  const pitch = 0.0102;
  const lugLen = 0.0049;
  const lugW = 0.0208;
  const lugH = 0.0038;
  const matrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const s of spans) {
    const count = Math.floor((s.zEnd - s.zStart) / pitch);
    if (count < 1) continue;
    for (let i = 0; i < count; i++) {
      dummy.position.set(s.x, s.y, s.zStart + (i + 0.5) * pitch);
      dummy.rotation.set(0, 0, 0);
      if (s.clock === 3) dummy.rotation.z = -Math.PI / 2;
      else if (s.clock === 9) dummy.rotation.z = Math.PI / 2;
      else if (s.clock === 6) dummy.rotation.z = Math.PI;
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }
  }
  if (matrices.length === 0) return null;
  const geo = trackGeo(new THREE.BoxGeometry(lugW, lugH, lugLen));
  const inst = new THREE.InstancedMesh(geo, material, matrices.length);
  matrices.forEach((m, i) => inst.setMatrixAt(i, m));
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

/**
 * Hero Exterior 3D Builder for all 16 non-M4A1 weapons in OmniVerse: FRONTLINE:
 * - Handguns: SIG M17, Glock 19, Beretta M9
 * - SMGs: HK MP5A3, HK MP7A2, UMP45
 * - Rifles: HK416A5, AK-12, FN SCAR-H, M27 IAR
 * - Shotguns: Mossberg 500, Benelli M4
 * - Precision: M110, M40A5
 * - LMGs: RPK (45-rd curved / 75-rd drum, clubfoot wood stock, finned barrel + bipod)
 *         M240B (hinged top feed cover, perforated heat shield, linked brass belt + ammo box, heavy bipod)
 */
export function buildHeroExteriorWeapon(
  rawConfig: WeaponConfiguration,
  qualityTier: TextureQualityTier = 'medium'
): BuiltWeaponRig {
  const { sanitized: config } = validateWeaponConfiguration(rawConfig);
  const def = getWeaponById(config.weaponId);
  const spec = getWeaponExteriorSpec(def.id);
  const finish = WEAPON_FINISHES[config.finish] ?? WEAPON_FINISHES.matte_oxide;

  const root = new THREE.Group();
  root.name = `Weapon_${def.id}_Hero`;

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
  const trackBundle = (b: { albedoMap: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }) => {
    texs.push(b.albedoMap, b.normalMap, b.roughnessMap);
    return b;
  };

  const w = config.weathering;
  const anodized = trackBundle(createWeaponPbrTextures(finish.primaryHex, 'anodized_metal', w, qualityTier));
  const steelTex = trackBundle(createWeaponPbrTextures(0x23272c, 'parkerized_steel', w, qualityTier));
  const polymerTex = trackBundle(createWeaponPbrTextures(finish.secondaryHex, 'polymer_stipple', w, qualityTier));
  const rubberTex = trackBundle(createWeaponPbrTextures(0x1b1d1f, 'rubber_ribbed', w * 0.7, qualityTier));

  const receiverMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: anodized.albedoMap,
      normalMap: anodized.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: anodized.roughnessMap,
      metalness: Math.max(0.45, finish.metalness - w * 0.12),
      roughness: Math.min(0.68, finish.roughness + 0.08 + w * 0.16),
    })
  );

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: steelTex.albedoMap,
      normalMap: steelTex.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: steelTex.roughnessMap,
      metalness: 0.85,
      roughness: Math.min(0.6, 0.34 + w * 0.16),
    })
  );

  const brightSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9ca3aa, metalness: 0.9, roughness: 0.25 })
  );

  const polymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: polymerTex.albedoMap,
      normalMap: polymerTex.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: polymerTex.roughnessMap,
      metalness: 0.08,
      roughness: 0.74,
    })
  );

  const smoothPolymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: finish.secondaryHex,
      roughnessMap: polymerTex.roughnessMap,
      metalness: 0.1,
      roughness: 0.62,
    })
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rubberTex.albedoMap,
      normalMap: rubberTex.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: rubberTex.roughnessMap,
      metalness: 0.04,
      roughness: 0.86,
    })
  );

  // Laminated birch/oak wood furniture material for classic RPK stock & forend
  const rpkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c4625,
      roughnessMap: rubberTex.roughnessMap,
      metalness: 0.04,
      roughness: 0.64,
    })
  );

  // Bakelite orange-brown polymer for RPK curved magazine contrast
  const bakeliteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8b4628,
      roughnessMap: polymerTex.roughnessMap,
      metalness: 0.06,
      roughness: 0.56,
    })
  );

  // Olive drab cordura / steel ammo box & brass cartridge links for M240B
  const ammoBoxOliveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x454f38,
      roughnessMap: polymerTex.roughnessMap,
      metalness: 0.12,
      roughness: 0.78,
    })
  );
  const brassCaseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcba14a, metalness: 0.86, roughness: 0.26 })
  );
  const copperTipMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb0683c, metalness: 0.82, roughness: 0.30 })
  );

  const darkRecessMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0b0d0f, metalness: 0.35, roughness: 0.88 })
  );

  const opticGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b86aa,
      emissive: 0x0a2536,
      emissiveIntensity: 0.22,
      metalness: 0.08,
      roughness: 0.04,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const sightDotMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xeaf7e6 }));
  const brassBeadMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd4a84c, metalness: 0.85, roughness: 0.28 })
  );
  const redDotMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b28 }));

  const parts: BuiltWeaponRig['parts'] = {};
  const registerPart = (key: AttachmentSlot | 'receiver', explodeOffset: THREE.Vector3): THREE.Group => {
    const g = new THREE.Group();
    g.name = `Part_${key}`;
    root.add(g);
    parts[key] = { group: g, basePos: g.position.clone(), explodeOffset };
    return g;
  };

  const barrelAtt = config.attachments.barrel ? ATTACHMENTS[config.attachments.barrel] : undefined;
  const muzzleAtt = config.attachments.muzzle ? ATTACHMENTS[config.attachments.muzzle] : undefined;
  const hgAtt = config.attachments.handguard ? ATTACHMENTS[config.attachments.handguard] : undefined;
  const opticAtt = config.attachments.optic ? ATTACHMENTS[config.attachments.optic] : undefined;
  const ubAtt = config.attachments.underbarrel ? ATTACHMENTS[config.attachments.underbarrel] : undefined;
  const gripAtt = config.attachments.grip ? ATTACHMENTS[config.attachments.grip] : undefined;
  const magAtt = config.attachments.magazine ? ATTACHMENTS[config.attachments.magazine] : undefined;
  const stockAtt = config.attachments.stock ? ATTACHMENTS[config.attachments.stock] : undefined;

  const receiverGroup = registerPart('receiver', new THREE.Vector3(0, 0, 0));
  const boltGroup = new THREE.Group();
  boltGroup.name = 'ActionCycleGroup';
  receiverGroup.add(boltGroup);

  // Hinged top feed cover pivot for belt-fed M240B
  let feedCoverPivot: THREE.Group | null = null;

  const barrelGroup = registerPart('barrel', new THREE.Vector3(0, 0, 0.14));
  const muzzleGroup = registerPart('muzzle', new THREE.Vector3(0, 0, 0.24));
  const hgGroup = registerPart('handguard', new THREE.Vector3(0, 0.08, 0.1));
  const ubGroup = registerPart('underbarrel', new THREE.Vector3(0, -0.11, 0.08));
  const magGroup = registerPart('magazine', new THREE.Vector3(0, -0.16, 0.03));
  const gripGroup = registerPart('grip', new THREE.Vector3(0, -0.09, -0.05));
  const stockGroup = registerPart('stock', new THREE.Vector3(0, 0, -0.18));
  const opticGroup = registerPart('optic', new THREE.Vector3(0, 0.13, 0));

  let boreY = 0.044;
  let topRailY = 0.072;
  let barrelEndZ = 0.36;
  let muzzleEndZ = 0.40;
  let boltTravelM = 0.055;
  let boltRotOnCycle = 0;

  const resolvedOpticKind = resolveSightOpticKind(opticAtt?.visualStyle);
  const sightMeta = buildActiveSightMeta(config.attachments.optic, opticAtt?.visualStyle, def.category);
  const sightAnchor = new THREE.Object3D();
  sightAnchor.name = 'Socket_SightAlign';

  // =========================================================================
  // CATEGORY A: HERO HANDGUNS (SIG M17, Glock 19, Beretta M9)
  // =========================================================================
  if (def.category === 'handgun') {
    const isM9 = def.id === 'beretta_m9';
    const isM17 = def.id === 'sig_m17';
    const slideLen = spec.receiverLengthM + (barrelAtt?.lengthDelta ?? 0) * 0.35;
    const slideW = spec.receiverWidthM;
    const slideH = isM9 ? 0.025 : 0.028;
    const slideRearZ = -slideLen * 0.44;
    const slideFrontZ = slideRearZ + slideLen;
    boreY = 0.030;
    topRailY = 0.045;
    boltTravelM = 0.042;

    // 1. Per-weapon Contoured Pistol Frame (matching each handgun's exact grip rake angle & magwell opening)
    const hgMagSpec = getMagazinePresentationSpec(def.id, def.category);
    const gripRake = hgMagSpec.gripRakeRad;
    const sinR = Math.sin(gripRake);
    const cosR = Math.cos(gripRake);
    const tanR = Math.tan(gripRake);
    const gripTopY = -0.012;
    const gripSpanY = gripTopY - hgMagSpec.magwellBottomY;
    const zTopFront = -0.020;
    const zBotFront = zTopFront - gripSpanY * tanR;
    const heelDepth = hgMagSpec.magDepthM + 0.014;
    const zBotBack = zBotFront - heelDepth;
    const yBotBack = hgMagSpec.magwellBottomY + heelDepth * sinR * 0.45;
    const zTopBack = zBotBack + gripSpanY * tanR * 0.88;
    const zHeelCenter = (zBotFront + zBotBack) * 0.5;
    const yHeelCenter = (hgMagSpec.magwellBottomY + yBotBack) * 0.5;

    const frameShape = new THREE.Shape();
    frameShape.moveTo(slideRearZ + 0.006, 0.017);
    frameShape.lineTo(slideFrontZ - 0.008, 0.017);
    frameShape.lineTo(slideFrontZ - 0.010, -0.004);
    frameShape.lineTo(0.038, -0.004);
    frameShape.lineTo(0.034, -0.032);
    frameShape.lineTo(-0.014, -0.032);
    frameShape.lineTo(zTopFront, gripTopY);
    frameShape.lineTo(zBotFront, hgMagSpec.magwellBottomY);
    frameShape.lineTo(zBotBack, yBotBack);
    frameShape.quadraticCurveTo((zBotBack + zTopBack) * 0.5 - 0.004, -0.048, zTopBack, 0.004);
    frameShape.quadraticCurveTo(slideRearZ - 0.014, 0.014, slideRearZ + 0.006, 0.017);
    frameShape.closePath();

    const tgHole = new THREE.Path();
    tgHole.moveTo(0.028, -0.006);
    tgHole.lineTo(0.026, -0.026);
    tgHole.lineTo(-0.010, -0.026);
    tgHole.lineTo(-0.012, -0.006);
    tgHole.closePath();
    frameShape.holes.push(tgHole);

    const frameMat = isM9 ? receiverMat : isM17 ? smoothPolymerMat : polymerMat;
    const frameMesh = new THREE.Mesh(
      trackGeo(extrudeSideProfile(frameShape, slideW * 0.94, 0.0024, 0.002, 2)),
      frameMat
    );
    receiverGroup.add(frameMesh);

    // Visible recessed magwell heel opening collar aligned strictly to the pistol's grip rake
    const magwellRim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(slideW * 0.96, 0.0055, heelDepth + 0.003)),
      frameMat
    );
    magwellRim.name = `${def.id}_magwell_collar`;
    magwellRim.position.set(0, yHeelCenter + 0.002, zHeelCenter);
    magwellRim.rotation.x = gripRake;
    const magwellCavity = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(hgMagSpec.magWidthM + 0.002, 0.004, hgMagSpec.magDepthM + 0.002)),
      darkRecessMat
    );
    magwellCavity.position.set(0, yHeelCenter - 0.001, zHeelCenter);
    magwellCavity.rotation.x = gripRake;
    receiverGroup.add(magwellRim, magwellCavity);

    // Contoured grip panels aligned strictly to each pistol's grip rake angle
    const panelShape = new THREE.Shape();
    panelShape.moveTo(-0.017, -gripSpanY * 0.36);
    panelShape.lineTo(0.017, -gripSpanY * 0.36);
    panelShape.lineTo(0.015, gripSpanY * 0.34);
    panelShape.lineTo(-0.015, gripSpanY * 0.36);
    panelShape.closePath();
    const panelGeo = trackGeo(extrudeSideProfile(panelShape, 0.0045, 0.001, 0.0008, 1));
    const midGripY = yHeelCenter + cosR * (gripSpanY * 0.50);
    const midGripZ = zHeelCenter + sinR * (gripSpanY * 0.50);
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(panelGeo, gripAtt?.visualStyle === 'rubber' ? rubberMat : polymerMat);
      panel.position.set(side * (slideW * 0.47), midGripY, midGripZ);
      panel.rotation.x = gripRake;
      gripGroup.add(panel);
    }

    // Trigger bow + takedown lever + magazine release button
    const trigger = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0055, 0.02, 0.0075)), steelMat);
    trigger.position.set(0, -0.014, 0.006);
    trigger.rotation.x = 0.25;
    const takedown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.004, 0.004, slideW + 0.006, 8)).rotateZ(Math.PI / 2), steelMat);
    takedown.position.set(0, 0.009, 0.032);
    const magRelease = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.008, 0.010)), steelMat);
    magRelease.position.set(slideW * 0.49, -0.022, -0.026);
    receiverGroup.add(trigger, takedown, magRelease);

    if (isM9) {
      const hammer = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 10)).rotateZ(Math.PI / 2), steelMat);
      hammer.position.set(0, 0.024, slideRearZ - 0.006);
      receiverGroup.add(hammer);
    } else if (isM17) {
      const safety = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(slideW + 0.01, 0.007, 0.018)), steelMat);
      safety.position.set(0, 0.016, slideRearZ + 0.022);
      receiverGroup.add(safety);
    }

    const railTeeth = buildRailTeeth(
      [{ zStart: 0.042, zEnd: slideFrontZ - 0.014, x: 0, y: -0.0055, clock: 6 }],
      steelMat,
      trackGeo
    );
    if (railTeeth) receiverGroup.add(railTeeth);

    // 2. Reciprocating Machined Slide
    const slideMat = isM17 ? receiverMat : steelMat;
    if (isM9) {
      for (const side of [-1, 1]) {
        const sideWall = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.008, slideH * 0.85, slideLen * 0.96)),
          slideMat
        );
        sideWall.position.set(side * (slideW * 0.36), 0.029, (slideRearZ + slideFrontZ) * 0.5);
        boltGroup.add(sideWall);
      }
      const rearBridge = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(slideW * 0.94, slideH, 0.054)),
        slideMat
      );
      rearBridge.position.set(0, 0.030, slideRearZ + 0.027);
      const frontRing = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(slideW * 0.9, slideH * 0.86, 0.026)),
        slideMat
      );
      frontRing.position.set(0, 0.029, slideFrontZ - 0.013);
      boltGroup.add(rearBridge, frontRing);
    } else {
      const slideShape = new THREE.Shape();
      slideShape.moveTo(slideRearZ, 0.017);
      slideShape.lineTo(slideFrontZ, 0.017);
      slideShape.lineTo(slideFrontZ - 0.005, 0.017 + slideH);
      slideShape.lineTo(slideRearZ + 0.006, 0.017 + slideH);
      slideShape.closePath();
      const slideMesh = new THREE.Mesh(
        trackGeo(extrudeSideProfile(slideShape, slideW, 0.0026, 0.0022, 2)),
        slideMat
      );
      boltGroup.add(slideMesh);

      const port = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.013, 0.036)), brightSteelMat);
      port.position.set(-slideW * 0.44, 0.034, 0.008);
      boltGroup.add(port);
    }

    // Rear & front cocking serrations
    const serrationCount = isM17 ? 6 : 5;
    for (let i = 0; i < serrationCount; i++) {
      for (const side of [-1, 1]) {
        const ser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0022, slideH * 0.72, 0.0026)), darkRecessMat);
        ser.position.set(side * (slideW * 0.5), 0.030, slideRearZ + 0.014 + i * 0.006);
        ser.rotation.x = isM17 ? 0.16 : 0;
        boltGroup.add(ser);
      }
    }

    // 3-dot contrast night iron sights on slide
    const sightY = topRailY + 0.0038;
    const frontSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.007, 0.009)), steelMat);
    frontSight.position.set(0, topRailY + 0.003, slideFrontZ - 0.014);
    const frontDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0014, 8)), sightDotMat);
    frontDot.position.set(0, sightY, slideFrontZ - 0.0188);
    frontDot.rotation.y = Math.PI;
    const rearSightL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0052, 0.007, 0.011)), steelMat);
    rearSightL.position.set(-0.0058, topRailY + 0.003, slideRearZ + 0.018);
    const rearSightR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0052, 0.007, 0.011)), steelMat);
    rearSightR.position.set(0.0058, topRailY + 0.003, slideRearZ + 0.018);
    const rearDotL = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0012, 8)), sightDotMat);
    rearDotL.position.set(-0.0058, sightY, slideRearZ + 0.0122);
    rearDotL.rotation.y = Math.PI;
    const rearDotR = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0012, 8)), sightDotMat);
    rearDotR.position.set(0.0058, sightY, slideRearZ + 0.0122);
    rearDotR.rotation.y = Math.PI;
    boltGroup.add(frontSight, frontDot, rearSightL, rearSightR, rearDotL, rearDotR);

    // 3. Stepped Lathe Pistol Barrel
    const isThreaded = barrelAtt?.visualStyle === 'threaded';
    barrelEndZ = slideFrontZ + (isM9 ? 0.014 : 0.005) + (isThreaded ? 0.020 : 0);
    const bPts: Array<[number, number]> = [
      [0.0084, 0.0],
      [0.0084, barrelEndZ - 0.016],
      [0.0074, barrelEndZ],
    ];
    const bMesh = new THREE.Mesh(trackGeo(latheAlongZ(bPts, 14)), isM9 ? brightSteelMat : steelMat);
    bMesh.position.set(0, boreY, 0);
    barrelGroup.add(bMesh);

    const boreHole = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0042, 10)), darkRecessMat);
    boreHole.position.set(0, boreY, barrelEndZ + 0.0007);
    barrelGroup.add(boreHole);

    // 4. Per-weapon Sculpted Pistol Magazine seated strictly collinear inside the grip magwell opening
    const isExtMag = magAtt?.visualStyle === 'extended';
    const magLen = isExtMag ? hgMagSpec.magLengthExtM : hgMagSpec.magLengthStdM;
    const extProtrudeM = isExtMag ? hgMagSpec.magLengthExtM - hgMagSpec.magLengthStdM : 0;
    // Anchor magazine assembly at the exact visible magwell heel opening along the grip rake axis
    const magPivot = new THREE.Group();
    magPivot.name = `${hgMagSpec.assetId}_assembly`;
    magPivot.position.set(0, yHeelCenter, zHeelCenter);
    magPivot.rotation.x = gripRake;

    const magBodyMat = def.id === 'glock_19' ? polymerMat : steelMat;
    const magBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(hgMagSpec.magWidthM, magLen, hgMagSpec.magDepthM)),
      magBodyMat
    );
    magBody.name = `${hgMagSpec.assetId}_body`;
    // Upper section seats cleanly inside grip (+Y local), extended section protrudes cleanly below (-Y local)
    magBody.position.set(0, magLen * 0.5 - extProtrudeM - 0.004, 0);

    // Tapered feed-lip collar at top of magazine (clearly visible when extracted during reload)
    const feedCollar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(hgMagSpec.magWidthM * 0.78, 0.012, hgMagSpec.magDepthM * 0.86)),
      brightSteelMat
    );
    feedCollar.position.set(0, magLen - extProtrudeM + 0.001, 0.001);

    // Subtle witness-hole groove along rear/side spine
    const witnessStrip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(hgMagSpec.magWidthM + 0.0012, magLen * 0.52, 0.0045)),
      darkRecessMat
    );
    witnessStrip.position.set(0, magLen * 0.45 - extProtrudeM, -hgMagSpec.magDepthM * 0.22);

    // Per-weapon contoured basepad seated flush against grip magwell heel (or extended base)
    const basepadY = -extProtrudeM - hgMagSpec.basepadHeightM * 0.5 - 0.0015;
    const basepadMat = isM17 ? smoothPolymerMat : isM9 ? steelMat : polymerMat;
    const basepad = new THREE.Mesh(
      trackGeo(
        new THREE.BoxGeometry(
          hgMagSpec.magWidthM * hgMagSpec.basepadWidthScale,
          hgMagSpec.basepadHeightM,
          hgMagSpec.basepadDepthM
        )
      ),
      basepadMat
    );
    basepad.name = `${hgMagSpec.assetId}_basepad`;
    basepad.position.set(0, basepadY, 0.002);

    const floorLip = new THREE.Mesh(
      trackGeo(
        new THREE.BoxGeometry(
          hgMagSpec.magWidthM * (hgMagSpec.basepadWidthScale + 0.06),
          0.0038,
          hgMagSpec.basepadDepthM + 0.003
        )
      ),
      rubberMat
    );
    floorLip.position.set(0, basepadY - hgMagSpec.basepadHeightM * 0.5 - 0.0015, 0.0025);

    magPivot.add(magBody, feedCollar, witnessStrip, basepad, floorLip);
    magGroup.add(magPivot);

    // 5. Pistol Optics (FIXED: checks resolvedOpticKind === 'micro_red_dot'!)
    if (resolvedOpticKind === 'micro_red_dot') {
      const optZ = slideRearZ + 0.042;
      const mrBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.007, 0.044)), steelMat);
      mrBase.position.set(0, topRailY + 0.0035, optZ);
      const mrHood = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0135, 0.0025, 8, 16, Math.PI)), receiverMat);
      mrHood.position.set(0, topRailY + 0.013, optZ + 0.004);
      const mrGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.022, 0.016)), opticGlassMat);
      mrGlass.position.set(0, topRailY + 0.015, optZ + 0.004);
      const mrDotMat = trackMat(
        new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.26 })
      );
      const mrDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.001, 8, 8)), mrDotMat);
      mrDot.position.set(0, topRailY + 0.015, optZ + 0.002);
      opticGroup.add(mrBase, mrHood, mrGlass, mrDot);
      sightAnchor.position.set(0, topRailY + 0.015, optZ + 0.002);
    } else {
      sightAnchor.position.set(0, sightY, slideRearZ + 0.018);
    }
    opticGroup.add(sightAnchor);

    if (ubAtt && (ubAtt.visualStyle === 'light' || ubAtt.visualStyle === 'laser')) {
      const x300 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.022, 0.066)), steelMat);
      x300.position.set(0, -0.015, slideFrontZ - 0.028);
      const bezel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0115, 0.0115, 0.016, 12)).rotateX(Math.PI / 2), steelMat);
      bezel.position.set(0, -0.015, slideFrontZ + 0.012);
      const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0095, 10)), opticGlassMat);
      lens.position.set(0, -0.015, slideFrontZ + 0.0205);
      ubGroup.add(x300, bezel, lens);
    }

    // 6. Muzzle device
    muzzleEndZ = barrelEndZ;
    if (muzzleAtt && muzzleAtt.visualStyle.startsWith('suppressor')) {
      const supLen = Math.max(0.125, muzzleAtt.lengthDelta ?? 0.14);
      const sup = new THREE.Mesh(
        trackGeo(latheAlongZ([[0.012, 0], [0.016, 0.01], [0.016, supLen - 0.006], [0.014, supLen]], 18)),
        steelMat
      );
      sup.position.set(0, boreY, barrelEndZ);
      muzzleGroup.add(sup);
      muzzleEndZ = barrelEndZ + supLen;
    } else if (muzzleAtt && muzzleAtt.visualStyle === 'brake') {
      const compLen = 0.032;
      const compShape = new THREE.Shape();
      compShape.moveTo(0, -0.012);
      compShape.lineTo(compLen, -0.011);
      compShape.lineTo(compLen - 0.003, 0.012);
      compShape.lineTo(0, 0.013);
      compShape.closePath();
      const comp = new THREE.Mesh(trackGeo(extrudeSideProfile(compShape, slideW * 0.92, 0.0016, 0.0014, 2)), steelMat);
      comp.position.set(0, boreY - 0.001, barrelEndZ);
      const topPort = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.005, 0.014)), darkRecessMat);
      topPort.position.set(0, boreY + 0.011, barrelEndZ + compLen * 0.55);
      muzzleGroup.add(comp, topPort);
      muzzleEndZ = barrelEndZ + compLen;
    }
  } else {
    // =========================================================================
    // CATEGORY B: HERO LONG ARMS (SMGs, Rifles, Shotguns, Precision, LMGs)
    // =========================================================================
    const recLen = spec.receiverLengthM;
    const recW = spec.receiverWidthM;
    const recRearZ = -recLen * 0.48;
    const recFrontZ = recRearZ + recLen;
    const hgLen = spec.handguardLengthM;
    const hgStartZ = recFrontZ + 0.004;
    const hgEndZ = hgStartZ + hgLen;
    const barrelLen = spec.barrelLengthM + (barrelAtt?.lengthDelta ?? 0);
    barrelEndZ =
      def.id === 'rpk'
        ? recFrontZ + Math.max(hgLen + 0.24, barrelLen * 0.82)
        : def.id === 'm240b'
          ? recFrontZ + Math.max(hgLen + 0.14, barrelLen * 0.80)
          : recFrontZ + Math.max(hgLen + 0.035, barrelLen * 0.78);
    boreY =
      def.id === 'm240b'
        ? 0.052
        : def.category === 'shotgun' || def.id === 'm40a5'
          ? 0.040
          : 0.045;
    topRailY =
      def.id === 'm240b'
        ? 0.104
        : def.id === 'hk416a5' || def.id === 'm27_iar' || def.id === 'fn_scar_h'
          ? 0.078
          : 0.070;

    // -----------------------------------------------------------------------
    // 1. VARIANT-SPECIFIC RECEIVER, CONTROLS & ACTION CYCLE GROUP
    // -----------------------------------------------------------------------
    if (def.id === 'hk_mp5a3') {
      const lowerSh = new THREE.Shape();
      lowerSh.moveTo(recRearZ, 0.002);
      lowerSh.lineTo(recFrontZ, 0.002);
      lowerSh.lineTo(recFrontZ, 0.056);
      lowerSh.lineTo(recRearZ, 0.056);
      lowerSh.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(lowerSh, recW * 0.88, 0.003, 0.0025, 2)), steelMat));

      const cockingTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0125, 0.0125, recLen + hgLen - 0.015, 16)).rotateX(Math.PI / 2),
        steelMat
      );
      cockingTube.position.set(0, 0.062, recRearZ + (recLen + hgLen) * 0.5);
      receiverGroup.add(cockingTube);

      const chKnob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006, 0.007, 0.032, 10)).rotateZ(Math.PI / 2), polymerMat);
      chKnob.position.set(0.024, 0.063, hgEndZ - 0.025);
      boltGroup.add(chKnob);

      const drum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 12)), steelMat);
      drum.position.set(0, 0.076, recRearZ + 0.045);
      const frontHood = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.011, 0.0026, 8, 16)), steelMat);
      frontHood.position.set(0, 0.075, hgEndZ + 0.008);
      const frontPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0014, 0.0016, 0.011, 6)), steelMat);
      frontPost.position.set(0, 0.072, hgEndZ + 0.008);
      receiverGroup.add(drum, frontHood, frontPost);

      const sefSh = new THREE.Shape();
      sefSh.moveTo(recRearZ + 0.015, 0.004);
      sefSh.lineTo(recRearZ + 0.128, 0.004);
      sefSh.lineTo(recRearZ + 0.120, -0.022);
      sefSh.lineTo(recRearZ + 0.022, -0.022);
      sefSh.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sefSh, recW * 0.80, 0.0018, 0.0016, 2)), rubberMat));
    } else if (def.id === 'hk_mp7a2') {
      const pdwShape = new THREE.Shape();
      pdwShape.moveTo(recRearZ, -0.004);
      pdwShape.lineTo(hgEndZ - 0.006, -0.004);
      pdwShape.lineTo(hgEndZ, 0.018);
      pdwShape.lineTo(hgEndZ - 0.008, 0.066);
      pdwShape.lineTo(recRearZ + 0.008, 0.066);
      pdwShape.lineTo(recRearZ, 0.056);
      pdwShape.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(pdwShape, recW, 0.0038, 0.0032, 3)), polymerMat));
      // Vent slots along forward PDW shroud
      for (let i = 0; i < 3; i++) {
        for (const side of [-1, 1]) {
          const vent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.003, 0.011, 0.016)), darkRecessMat);
          vent.position.set(side * (recW * 0.49), 0.036, recFrontZ + 0.012 + i * 0.026);
          receiverGroup.add(vent);
        }
      }
      const chRear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.011, 0.018)), steelMat);
      chRear.position.set(0, 0.052, recRearZ - 0.008);
      boltGroup.add(chRear);
    } else if (def.id === 'ump45') {
      const umpShape = new THREE.Shape();
      umpShape.moveTo(recRearZ, -0.012);
      umpShape.lineTo(recFrontZ, -0.010);
      umpShape.lineTo(hgEndZ, 0.002);
      umpShape.lineTo(hgEndZ - 0.006, 0.065);
      umpShape.lineTo(recRearZ + 0.008, 0.065);
      umpShape.lineTo(recRearZ, 0.054);
      umpShape.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(umpShape, recW, 0.0036, 0.003, 3)), polymerMat));
      // UMP45 cooling vents on forend
      for (let i = 0; i < 4; i++) {
        for (const side of [-1, 1]) {
          const vent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.003, 0.013, 0.018)), darkRecessMat);
          vent.position.set(side * (recW * 0.49), 0.036, hgStartZ + 0.020 + i * 0.028);
          receiverGroup.add(vent);
        }
      }
      const boltPort = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.018, 0.056)), brightSteelMat);
      boltPort.position.set(-recW * 0.47, 0.044, 0.03);
      boltGroup.add(boltPort);
    } else if (def.id === 'ak12' || def.id === 'rpk') {
      const isRpk = def.id === 'rpk';
      // Stamped Kalashnikov receiver (with heavier bulged front trunnion on RPK!)
      const akLower = new THREE.Shape();
      akLower.moveTo(recRearZ, -0.006);
      akLower.lineTo(recFrontZ, -0.006);
      akLower.lineTo(recFrontZ, 0.038);
      akLower.lineTo(recRearZ, 0.038);
      akLower.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(akLower, recW, 0.0022, 0.0018, 2)), receiverMat));

      if (isRpk) {
        // Signature RPK reinforced bulged front trunnion cheeks
        const bulge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(recW + 0.008, 0.038, 0.054)), steelMat);
        bulge.position.set(0, 0.018, recFrontZ - 0.026);
        receiverGroup.add(bulge);
      }

      // Contoured tapered stamped dust cover (replaces flat box!)
      const dcShape = new THREE.Shape();
      dcShape.moveTo(recRearZ + 0.004, 0.036);
      dcShape.lineTo(recFrontZ - 0.006, 0.036);
      dcShape.lineTo(recFrontZ - 0.014, 0.066);
      dcShape.lineTo(recRearZ + 0.014, 0.064);
      dcShape.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(dcShape, recW * 0.88, 0.004, 0.0035, 3)), steelMat));

      // Ribbed dust-cover reinforcement ridges on RPK / AK-12
      for (let i = 0; i < 4; i++) {
        const rib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(recW * 0.91, 0.004, 0.008)), receiverMat);
        rib.position.set(0, 0.058, recRearZ + 0.045 + i * 0.042);
        receiverGroup.add(rib);
      }

      // Right-side Kalashnikov charging handle & bolt carrier
      const akCarrier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.016, 0.088)), steelMat);
      akCarrier.position.set(-recW * 0.46, 0.042, 0.02);
      const akHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0055, 0.007, 0.028, 10)).rotateZ(Math.PI / 2), steelMat);
      akHandle.position.set(-recW * 0.5 - 0.013, 0.042, 0.048);
      boltGroup.add(akCarrier, akHandle);

      // Iconic right-side safety/selector paddle
      const selBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.003, 0.014, 0.095)), steelMat);
      selBar.position.set(-recW * 0.52, 0.024, -0.02);
      selBar.rotation.x = 0.08;
      receiverGroup.add(selBar);

      // Gas tube above handguard + 90° gas block + hooded front sight post
      const gasTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0095, 0.0095, hgLen + 0.045, 12)).rotateX(Math.PI / 2),
        steelMat
      );
      gasTube.position.set(0, boreY + 0.024, hgStartZ + (hgLen + 0.03) * 0.5);
      const gasBlockZ = isRpk ? hgEndZ + 0.065 : hgEndZ + 0.042;
      const gasBlock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.048, 0.040)), steelMat);
      gasBlock.position.set(0, boreY + 0.018, gasBlockZ);
      const frontSightZ = isRpk ? barrelEndZ - 0.048 : gasBlockZ + 0.004;
      const fsTower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.044, 0.024)), steelMat);
      fsTower.position.set(0, boreY + 0.024, frontSightZ);
      const akHood = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0095, 0.0022, 6, 14, Math.PI * 1.15)), steelMat);
      akHood.position.set(0, boreY + 0.048, frontSightZ);
      akHood.rotation.z = -0.22;
      const akPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0014, 0.0014, 0.013, 6)), steelMat);
      akPost.position.set(0, boreY + 0.045, frontSightZ);
      receiverGroup.add(gasTube, gasBlock, fsTower, akHood, akPost);

      // Rear tangent leaf iron sight block on RPK/AK-12
      const rearLeaf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.020, 0.012, 0.036)), steelMat);
      rearLeaf.position.set(0, topRailY + 0.004, isRpk ? recFrontZ - 0.018 : recRearZ + 0.034);
      receiverGroup.add(rearLeaf);
    } else if (def.id === 'm240b') {
      // =====================================================================
      // HERO FN M240B GENERAL-PURPOSE BELT-FED MACHINE GUN
      // =====================================================================
      // Heavy riveted rectangular steel receiver body with top bevels
      const m240Body = new THREE.Shape();
      m240Body.moveTo(recRearZ, -0.018);
      m240Body.lineTo(recFrontZ, -0.018);
      m240Body.lineTo(recFrontZ, 0.072);
      m240Body.lineTo(recRearZ, 0.072);
      m240Body.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(m240Body, recW, 0.0032, 0.0028, 2)), steelMat));

      // Side reinforcement rails & structural rivets along receiver flanks
      for (const side of [-1, 1]) {
        const railStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.014, recLen * 0.88)), receiverMat);
        railStrip.position.set(side * (recW * 0.51), 0.018, (recRearZ + recFrontZ) * 0.5);
        receiverGroup.add(railStrip);
        for (let r = 0; r < 6; r++) {
          const rivet = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.0038, 0.0038, 0.006, 8)).rotateZ(Math.PI / 2),
            brightSteelMat
          );
          rivet.position.set(side * (recW * 0.52), 0.048, recRearZ + 0.045 + r * 0.068);
          receiverGroup.add(rivet);
        }
      }

      // Left-side (+X) belt feed tray chute & right-side (-X) brass ejection chute
      const feedTray = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.024, 0.088)), brightSteelMat);
      feedTray.position.set(recW * 0.44, 0.056, 0.058);
      const ejectChute = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.026, 0.072)), darkRecessMat);
      ejectChute.position.set(-recW * 0.46, 0.024, 0.058);
      receiverGroup.add(feedTray, ejectChute);

      // Right-side reciprocating M240B T-shaped non-reciprocating charging handle
      const chSlot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.010, 0.165)), darkRecessMat);
      chSlot.position.set(-recW * 0.51, 0.036, 0.025);
      const chHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.0075, 0.036, 10)).rotateZ(Math.PI / 2), polymerMat);
      chHandle.position.set(-recW * 0.5 - 0.018, 0.036, 0.085);
      receiverGroup.add(chSlot);
      boltGroup.add(chHandle);

      // Hinged Top Feed Cover pivoted at front (recFrontZ - 0.045) so reload visibly opens the tray!
      feedCoverPivot = new THREE.Group();
      feedCoverPivot.name = 'M240B_FeedCoverPivot';
      feedCoverPivot.position.set(0, 0.074, recFrontZ - 0.045);
      receiverGroup.add(feedCoverPivot);

      const coverLen = recLen * 0.72;
      const coverShape = new THREE.Shape();
      coverShape.moveTo(-coverLen, 0);
      coverShape.lineTo(0.015, 0);
      coverShape.lineTo(0.005, 0.028);
      coverShape.lineTo(-coverLen + 0.012, 0.028);
      coverShape.closePath();
      const coverMesh = new THREE.Mesh(trackGeo(extrudeSideProfile(coverShape, recW * 0.94, 0.003, 0.0025, 2)), receiverMat);
      const coverRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.0065, coverLen * 0.84)), steelMat);
      coverRail.position.set(0, 0.029, -coverLen * 0.48);
      const coverTeeth = buildRailTeeth(
        [{ zStart: -coverLen * 0.88, zEnd: -coverLen * 0.08, x: 0, y: 0.033, clock: 12 }],
        steelMat,
        trackGeo
      );
      // Rear ladder iron sight mounted on feed cover
      const ladderBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.016, 0.024)), steelMat);
      ladderBase.position.set(0, 0.036, -coverLen + 0.026);
      feedCoverPivot.add(coverMesh, coverRail, ladderBase);
      if (coverTeeth) feedCoverPivot.add(coverTeeth);

      // Heavy under-barrel gas cylinder tube + regulator collar
      const gasTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0145, 0.0145, hgLen + 0.06, 14)).rotateX(Math.PI / 2),
        steelMat
      );
      gasTube.position.set(0, boreY - 0.034, hgStartZ + (hgLen + 0.05) * 0.5);
      const gasReg = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.044, 12)).rotateX(Math.PI / 2),
        brightSteelMat
      );
      gasReg.position.set(0, boreY - 0.034, hgEndZ + 0.045);
      // Quick-change barrel carry handle folding right-upper
      const carryStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.065, 8)), steelMat);
      carryStem.position.set(-0.024, boreY + 0.038, hgStartZ + 0.035);
      carryStem.rotation.z = 0.42;
      const carryGrip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.092, 12)).rotateX(Math.PI / 2), polymerMat);
      carryGrip.position.set(-0.040, boreY + 0.062, hgStartZ + 0.075);
      // Front sight tower on M240B barrel
      const m240Fs = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.052, 0.026)), steelMat);
      m240Fs.position.set(0, boreY + 0.032, barrelEndZ - 0.055);
      receiverGroup.add(gasTube, gasReg, carryStem, carryGrip, m240Fs);
    } else if (def.id === 'fn_scar_h') {
      const upperSh = new THREE.Shape();
      upperSh.moveTo(recRearZ, 0.016);
      upperSh.lineTo(hgEndZ, 0.016);
      upperSh.lineTo(hgEndZ - 0.008, 0.072);
      upperSh.lineTo(recRearZ + 0.008, 0.072);
      upperSh.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(upperSh, recW, 0.0028, 0.0024, 3)), receiverMat));

      // SCAR-H upper receiver side cooling ports & torque bolts
      for (let i = 0; i < 4; i++) {
        for (const side of [-1, 1]) {
          const vent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.003, 0.010, 0.022)), darkRecessMat);
          vent.position.set(side * (recW * 0.49), 0.048, hgStartZ + 0.024 + i * 0.036);
          receiverGroup.add(vent);
        }
      }

      const lowerSh = new THREE.Shape();
      lowerSh.moveTo(recRearZ + 0.015, 0.018);
      lowerSh.lineTo(0.115, 0.018);
      lowerSh.lineTo(0.105, -0.032);
      lowerSh.lineTo(0.020, -0.032);
      lowerSh.lineTo(0.012, -0.010);
      lowerSh.lineTo(-0.056, -0.010);
      lowerSh.lineTo(recRearZ + 0.015, 0.002);
      lowerSh.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(lowerSh, recW * 0.9, 0.0022, 0.0018, 2)), smoothPolymerMat));

      const scarCh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0055, 0.0065, 0.034, 10)).rotateZ(Math.PI / 2), steelMat);
      scarCh.position.set(recW * 0.5 + 0.015, 0.048, 0.085);
      boltGroup.add(scarCh);
    } else if (def.category === 'shotgun') {
      const sgShape = new THREE.Shape();
      sgShape.moveTo(recRearZ, -0.006);
      sgShape.lineTo(recFrontZ, -0.006);
      sgShape.lineTo(recFrontZ, 0.058);
      sgShape.quadraticCurveTo(recRearZ + 0.02, 0.062, recRearZ, 0.042);
      sgShape.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sgShape, recW, 0.005, 0.004, 3)), def.id === 'benelli_m4' ? steelMat : receiverMat));

      const boltFace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.018, 0.072)), brightSteelMat);
      boltFace.position.set(-recW * 0.46, 0.034, 0.02);
      boltGroup.add(boltFace);

      if (def.id === 'benelli_m4') {
        const benHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.006, 0.024, 10)).rotateZ(Math.PI / 2), steelMat);
        benHandle.position.set(-recW * 0.5 - 0.011, 0.034, 0.01);
        boltGroup.add(benHandle);
        const grRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.007, 0.0022, 8, 14)), steelMat);
        grRing.position.set(0, 0.076, recRearZ + 0.035);
        receiverGroup.add(grRing);
      } else {
        const tangSafety = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.006, 0.02)), steelMat);
        tangSafety.position.set(0, 0.056, recRearZ + 0.018);
        receiverGroup.add(tangSafety);
      }

      const tubeLen = barrelEndZ - recFrontZ - 0.035;
      const magTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0125, 0.0125, tubeLen, 14)).rotateX(Math.PI / 2),
        steelMat
      );
      magTube.position.set(0, boreY - 0.027, recFrontZ + tubeLen * 0.5);
      const magCap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0142, 0.0135, 0.022, 14)).rotateX(Math.PI / 2),
        darkRecessMat
      );
      magCap.position.set(0, boreY - 0.027, recFrontZ + tubeLen + 0.008);
      const clamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.048, 0.018)), steelMat);
      clamp.position.set(0, boreY - 0.013, recFrontZ + tubeLen - 0.02);
      magGroup.add(magTube, magCap, clamp);
      if (def.id === 'mossberg_500') {
        const beadPedestal = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0032, 0.004, 0.006, 8)), steelMat);
        beadPedestal.position.set(0, boreY + 0.013, barrelEndZ - 0.022);
        const brassBead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0026, 8, 8)), brassBeadMat);
        brassBead.position.set(0, boreY + 0.017, barrelEndZ - 0.022);
        barrelGroup.add(beadPedestal, brassBead);
      }
    } else if (def.id === 'm40a5') {
      const chassisShape = new THREE.Shape();
      chassisShape.moveTo(recRearZ - 0.055, -0.024);
      chassisShape.lineTo(hgEndZ, -0.012);
      chassisShape.lineTo(hgEndZ - 0.01, 0.022);
      chassisShape.lineTo(recFrontZ, 0.026);
      chassisShape.lineTo(recRearZ, 0.026);
      chassisShape.lineTo(recRearZ - 0.055, 0.014);
      chassisShape.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(chassisShape, recW, 0.0055, 0.0045, 3)), smoothPolymerMat));

      const actionCyl = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0175, 0.0175, recLen * 0.94, 18)).rotateX(Math.PI / 2),
        steelMat
      );
      actionCyl.position.set(0, boreY, (recRearZ + recFrontZ) * 0.5);
      receiverGroup.add(actionCyl);

      boltTravelM = 0.088;
      boltRotOnCycle = 0.92;
      const boltCyl = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0095, 0.0095, 0.145, 14)).rotateX(Math.PI / 2),
        brightSteelMat
      );
      boltCyl.position.set(0, boreY, recRearZ + 0.085);
      const boltStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.044, 10)).rotateZ(Math.PI / 2.4), steelMat);
      boltStem.position.set(-0.022, boreY - 0.008, recRearZ + 0.032);
      const boltKnob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0115, 12, 10)), steelMat);
      boltKnob.position.set(-0.042, boreY - 0.016, recRearZ + 0.032);
      boltGroup.add(boltCyl, boltStem, boltKnob);

      const nvBridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.014, 0.095)), steelMat);
      nvBridge.position.set(0, topRailY - 0.002, hgStartZ + 0.085);
      receiverGroup.add(nvBridge);
    } else {
      // HK416A5 / M27 IAR / M110 SR-25
      const upperSh = new THREE.Shape();
      upperSh.moveTo(recRearZ, 0.022);
      upperSh.lineTo(recFrontZ, 0.022);
      upperSh.lineTo(recFrontZ + 0.004, topRailY - 0.004);
      upperSh.lineTo(recRearZ + 0.004, topRailY - 0.004);
      upperSh.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(upperSh, recW, 0.0022, 0.0018, 2)), receiverMat));

      const lowerSh = new THREE.Shape();
      lowerSh.moveTo(recRearZ - 0.003, 0.024);
      lowerSh.lineTo(recRearZ - 0.003, 0.056);
      lowerSh.lineTo(recRearZ + 0.018, 0.056);
      lowerSh.lineTo(recRearZ + 0.024, 0.024);
      lowerSh.lineTo(recFrontZ, 0.024);
      lowerSh.lineTo(recFrontZ - 0.006, -0.028);
      lowerSh.lineTo(0.024, -0.032);
      lowerSh.lineTo(0.018, -0.012);
      lowerSh.lineTo(-0.048, -0.012);
      lowerSh.lineTo(recRearZ + 0.004, 0.004);
      lowerSh.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(lowerSh, recW * 0.94, 0.002, 0.0016, 2)), receiverMat));

      const ejBolt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.068, 10)).rotateX(Math.PI / 2), brightSteelMat);
      ejBolt.position.set(-recW * 0.42, 0.046, 0.025);
      const chBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.009, 0.014)), steelMat);
      chBar.position.set(0, topRailY - 0.011, recRearZ - 0.016);
      boltGroup.add(ejBolt, chBar);
    }

    // Closed 3-piece contoured trigger guard bow + curved trigger for all long arms
    const tgZ = def.id === 'm240b' ? -0.105 : -0.018;
    const tgY = def.id === 'm240b' ? -0.044 : -0.038;
    const tgBottom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.0045, 0.056)), steelMat);
    tgBottom.position.set(0, tgY, tgZ);
    const tgFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.032, 0.005)), steelMat);
    tgFront.position.set(0, tgY + 0.016, tgZ + 0.026);
    tgFront.rotation.x = 0.22;
    const tgRear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.028, 0.005)), steelMat);
    tgRear.position.set(0, tgY + 0.014, tgZ - 0.026);
    tgRear.rotation.x = -0.18;
    const trig = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.022, 0.007)), steelMat);
    trig.position.set(0, tgY + 0.018, tgZ);
    trig.rotation.x = 0.2;
    receiverGroup.add(tgBottom, tgFront, tgRear, trig);

    // Top Picatinny Rail Spine + Machined Teeth (skip Mossberg 500 and M240B which has rail on feedCoverPivot)
    if (def.id !== 'mossberg_500' && def.id !== 'm240b') {
      const railStart = recRearZ + 0.012;
      const railEnd =
        def.id === 'm40a5' || def.id === 'benelli_m4' || def.id === 'hk_mp5a3' || def.id === 'rpk'
          ? recFrontZ - 0.01
          : hgEndZ - 0.006;
      const railSpine = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0214, 0.0065, Math.max(0.08, railEnd - railStart))),
        steelMat
      );
      railSpine.position.set(0, topRailY - 0.002, (railStart + railEnd) * 0.5);
      receiverGroup.add(railSpine);
      const topTeeth = buildRailTeeth(
        [{ zStart: railStart + 0.004, zEnd: railEnd - 0.004, x: 0, y: topRailY + 0.0024, clock: 12 }],
        steelMat,
        trackGeo
      );
      if (topTeeth) receiverGroup.add(topTeeth);
    }

    // -----------------------------------------------------------------------
    // 2. STEPPED / HEAVY / FINNED LATHE BARREL & MUZZLE DEVICE
    // -----------------------------------------------------------------------
    const isHeavyBarrel =
      barrelAtt?.visualStyle === 'heavy' ||
      barrelAtt?.visualStyle === 'heavy_long' ||
      def.id === 'rpk' ||
      def.id === 'm240b';
    const bR = def.silhouette.barrelRadius * (isHeavyBarrel ? 1.12 : 1.0);
    const bProfile: Array<[number, number]> =
      def.id === 'm40a5'
        ? [
            [bR * 1.48, recFrontZ - 0.022],
            [bR * 1.32, recFrontZ + 0.075],
            [bR * 1.08, barrelEndZ - 0.02],
            [bR * 0.96, barrelEndZ],
          ]
        : def.id === 'rpk' || def.id === 'm240b'
          ? [
              [bR * 1.42, recFrontZ - 0.015],
              [bR * 1.32, recFrontZ + 0.14],
              [bR * 1.12, barrelEndZ - 0.04],
              [bR * 1.02, barrelEndZ],
            ]
          : [
              [bR * 1.28, recFrontZ - 0.012],
              [bR * 1.12, recFrontZ + 0.06],
              [bR, barrelEndZ - 0.012],
              [bR * 0.88, barrelEndZ],
            ];
    const barrelMesh = new THREE.Mesh(trackGeo(latheAlongZ(bProfile, 16)), steelMat);
    barrelMesh.position.set(0, boreY, 0);
    barrelGroup.add(barrelMesh);

    // Barrel fluting ribs on M40A5 & cooling fins on RPK/M240B
    if (def.id === 'rpk') {
      for (let f = 0; f < 5; f++) {
        const fin = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(bR * 1.18, 0.0022, 6, 14)), steelMat);
        fin.position.set(0, boreY, hgEndZ + 0.016 + f * 0.011);
        barrelGroup.add(fin);
      }
    }

    const boreHole = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(bR * 0.52, 10)), darkRecessMat);
    boreHole.position.set(0, boreY, barrelEndZ + 0.0008);
    barrelGroup.add(boreHole);

    // Muzzle Device
    const mzStyle = muzzleAtt?.visualStyle ?? (def.id === 'ak12' ? 'brake' : 'none');
    muzzleEndZ = barrelEndZ;
    if (mzStyle.startsWith('suppressor')) {
      const supLen = Math.max(0.15, muzzleAtt?.lengthDelta ?? 0.175);
      const supMesh = new THREE.Mesh(
        trackGeo(latheAlongZ([[bR * 1.25, 0], [0.020, 0.014], [0.020, supLen - 0.008], [0.018, supLen]], 20)),
        steelMat
      );
      supMesh.position.set(0, boreY, barrelEndZ);
      muzzleGroup.add(supMesh);
      muzzleEndZ = barrelEndZ + supLen;
    } else if (mzStyle === 'brake') {
      const brakeLen = 0.056;
      const brShape = new THREE.Shape();
      brShape.moveTo(0, -0.011);
      brShape.lineTo(brakeLen, -0.010);
      brShape.lineTo(brakeLen, 0.010);
      brShape.lineTo(0, 0.011);
      brShape.closePath();
      const brake = new THREE.Mesh(trackGeo(extrudeSideProfile(brShape, 0.024, 0.002, 0.0018, 2)), steelMat);
      brake.position.set(0, boreY, barrelEndZ);
      muzzleGroup.add(brake);
      for (const pz of [0.018, 0.038]) {
        const port = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0255, 0.011, 0.01)), darkRecessMat);
        port.position.set(0, boreY, barrelEndZ + pz);
        muzzleGroup.add(port);
      }
      muzzleEndZ = barrelEndZ + brakeLen;
    } else if (mzStyle === 'flash_hider' || def.category === 'rifle' || def.category === 'lmg' || def.id === 'm110') {
      const fhLen = def.id === 'm240b' ? 0.068 : 0.044;
      const fh = new THREE.Mesh(
        trackGeo(latheAlongZ([[bR, 0], [0.0125, 0.010], [0.0135, fhLen - 0.006], [0.0115, fhLen]], 14)),
        steelMat
      );
      fh.position.set(0, boreY, barrelEndZ);
      muzzleGroup.add(fh);
      muzzleEndZ = barrelEndZ + fhLen;
    }

    // -----------------------------------------------------------------------
    // 3. VARIANT-SPECIFIC HANDGUARD / HEAT SHIELD / PUMP FOREND
    // -----------------------------------------------------------------------
    const hgCenterZ = (hgStartZ + hgEndZ) * 0.5;
    if (def.id === 'mossberg_500') {
      const pumpBase = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.023, 0.024, hgLen, 16)).rotateX(Math.PI / 2),
        polymerMat
      );
      pumpBase.position.set(0, boreY - 0.027, hgCenterZ);
      boltGroup.add(pumpBase);
      for (let r = 0; r < 10; r++) {
        const rib = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0242, 0.0024, 6, 14)), rubberMat);
        rib.position.set(0, boreY - 0.027, hgStartZ + 0.018 + r * ((hgLen - 0.036) / 9));
        boltGroup.add(rib);
      }
    } else if (def.id === 'benelli_m4') {
      const argo = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.024, 0.026, hgLen, 16)).rotateX(Math.PI / 2),
        polymerMat
      );
      argo.scale.set(0.96, 1.15, 1);
      argo.position.set(0, boreY - 0.012, hgCenterZ);
      hgGroup.add(argo);
    } else if (def.id === 'hk_mp5a3') {
      const mp5Hg = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.021, 0.025, hgLen, 14)).rotateX(Math.PI / 2),
        polymerMat
      );
      mp5Hg.scale.set(0.88, 1.12, 1);
      mp5Hg.position.set(0, boreY - 0.006, hgCenterZ);
      hgGroup.add(mp5Hg);
    } else if (def.id === 'rpk') {
      // Laminated RPK wood (or tactical quad-rail) two-piece vented upper/lower forend
      const useQuad = hgAtt?.visualStyle === 'quad_rail';
      const rpkHgMat = useQuad ? polymerMat : rpkWoodMat;
      const lowerHg = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.022, 0.025, hgLen, 14)).rotateX(Math.PI / 2),
        rpkHgMat
      );
      lowerHg.scale.set(0.92, 0.85, 1);
      lowerHg.position.set(0, boreY - 0.008, hgCenterZ);
      const upperHg = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0155, 0.016, hgLen * 0.88, 12)).rotateX(Math.PI / 2),
        rpkHgMat
      );
      upperHg.position.set(0, boreY + 0.022, hgCenterZ - 0.006);
      const retainerBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.044, 0.014)), steelMat);
      retainerBand.position.set(0, boreY + 0.004, hgEndZ);
      hgGroup.add(lowerHg, upperHg, retainerBand);
      if (useQuad) {
        const sideTeeth = buildRailTeeth(
          [
            { zStart: hgStartZ + 0.015, zEnd: hgEndZ - 0.015, x: 0.023, y: boreY, clock: 3 },
            { zStart: hgStartZ + 0.015, zEnd: hgEndZ - 0.015, x: -0.023, y: boreY, clock: 9 },
            { zStart: hgStartZ + 0.015, zEnd: hgEndZ - 0.015, x: 0, y: boreY - 0.026, clock: 6 },
          ],
          steelMat,
          trackGeo
        );
        if (sideTeeth) hgGroup.add(sideTeeth);
      }
    } else if (def.id === 'm240b') {
      // Perforated steel upper heat shield + lower polymer heat guard + side rails
      const heatShield = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.032, 0.034, hgLen, 14, 1, true, -Math.PI * 0.45, Math.PI * 0.9)).rotateX(Math.PI / 2),
        steelMat
      );
      heatShield.position.set(0, boreY + 0.004, hgCenterZ);
      const lowerGuard = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.064, 0.034, hgLen * 0.94)),
        polymerMat
      );
      lowerGuard.position.set(0, boreY - 0.032, hgCenterZ);
      hgGroup.add(heatShield, lowerGuard);
      // Cooling perforations along heat shield
      for (let i = 0; i < 6; i++) {
        for (const side of [-1, 1]) {
          const hole = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0055, 8)), darkRecessMat);
          hole.position.set(side * 0.031, boreY + 0.018, hgStartZ + 0.032 + i * ((hgLen - 0.064) / 5));
          hole.rotation.y = side * (Math.PI / 2);
          hgGroup.add(hole);
        }
      }
    } else if (def.id !== 'm40a5' && def.id !== 'hk_mp7a2' && def.id !== 'ump45') {
      const isMlok = hgAtt?.visualStyle === 'mlok';
      const hgBody = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0235, 0.0245, hgLen, 8)).rotateX(Math.PI / 2),
        def.id === 'ak12' ? polymerMat : receiverMat
      );
      hgBody.rotation.z = Math.PI / 8;
      hgBody.position.set(0, boreY, hgCenterZ);
      hgGroup.add(hgBody);

      if (!isMlok) {
        const sideTeeth = buildRailTeeth(
          [
            { zStart: hgStartZ + 0.01, zEnd: hgEndZ - 0.01, x: 0.024, y: boreY, clock: 3 },
            { zStart: hgStartZ + 0.01, zEnd: hgEndZ - 0.01, x: -0.024, y: boreY, clock: 9 },
            { zStart: hgStartZ + 0.01, zEnd: hgEndZ - 0.01, x: 0, y: boreY - 0.026, clock: 6 },
          ],
          steelMat,
          trackGeo
        );
        if (sideTeeth) hgGroup.add(sideTeeth);
      } else {
        for (let i = 0; i < 4; i++) {
          const sz = hgStartZ + 0.03 + i * ((hgLen - 0.06) / 3);
          for (const side of [-1, 1]) {
            const slot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.008, 0.028)), darkRecessMat);
            slot.position.set(side * 0.0225, boreY, sz);
            hgGroup.add(slot);
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 4. WEAPON-SPECIFIC SCULPTED MAGAZINES & BELT-FED AMMO BOXES
    // -----------------------------------------------------------------------
    const magStyle = def.silhouette.magStyle;
    const isExtMag = magAtt?.visualStyle === 'extended';
    const [mx, my, mz] = spec.magAnchor;

    if (magStyle === 'm240_belt_box') {
      // M240B 100-rd Soft Cordura Pouch or 200-rd Steel Linked Ammo Box + Articulated Brass Cartridge Belt!
      const is200 = magAtt?.visualStyle === 'belt_200';
      const boxW = is200 ? 0.115 : 0.088;
      const boxH = is200 ? 0.155 : 0.125;
      const boxD = is200 ? 0.145 : 0.112;

      const boxSh = new THREE.Shape();
      boxSh.moveTo(-boxD * 0.5, -boxH * 0.5);
      boxSh.lineTo(boxD * 0.5, -boxH * 0.5);
      boxSh.lineTo(boxD * 0.48, boxH * 0.5);
      boxSh.lineTo(-boxD * 0.48, boxH * 0.5);
      boxSh.closePath();
      const ammoBox = new THREE.Mesh(
        trackGeo(extrudeSideProfile(boxSh, boxW, 0.005, 0.004, 2)),
        ammoBoxOliveMat
      );
      ammoBox.position.set(mx, my - boxH * 0.25, mz);
      const hangerBracket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.042, 0.044)), steelMat);
      hangerBracket.position.set(recW * 0.48, -0.012, mz);
      const latchStrap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(boxW + 0.006, 0.014, boxD * 0.82)), darkRecessMat);
      latchStrap.position.set(mx, my + boxH * 0.16, mz);
      magGroup.add(ammoBox, hangerBracket, latchStrap);

      // Visible 6-round articulated linked 7.62 brass cartridge belt curving up into left feed tray!
      const roundGeo = trackGeo(new THREE.CylinderGeometry(0.0052, 0.0056, 0.046, 8)).rotateX(Math.PI / 2);
      const tipGeo = trackGeo(new THREE.ConeGeometry(0.0050, 0.020, 8)).rotateX(Math.PI / 2);
      const linkGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.013, 0.018));
      for (let i = 0; i < 6; i++) {
        const t = i / 5; // 0 = emerging from box, 1 = inside feed tray
        const rx = THREE.MathUtils.lerp(mx + 0.012, recW * 0.40, t);
        const ry = THREE.MathUtils.lerp(my + boxH * 0.28, 0.056, t) + Math.sin(t * Math.PI) * 0.012;
        const rz = mz;
        const roundGroup = new THREE.Group();
        const casing = new THREE.Mesh(roundGeo, brassCaseMat);
        const bullet = new THREE.Mesh(tipGeo, copperTipMat);
        bullet.position.z = 0.032;
        const link = new THREE.Mesh(linkGeo, darkRecessMat);
        link.position.z = -0.004;
        roundGroup.add(casing, bullet, link);
        roundGroup.position.set(rx, ry, rz);
        roundGroup.rotation.z = (1 - t) * 0.65;
        magGroup.add(roundGroup);
      }
    } else if (def.id === 'rpk' && magAtt?.visualStyle === 'rpk_drum') {
      // Iconic 75-Round RPK Steel Drum Magazine seated cleanly into receiver magwell
      const feedNeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.030, 0.056, 0.062)), steelMat);
      feedNeck.position.set(0, my - 0.022, mz);
      const drumCyl = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.082, 0.082, 0.044, 24)).rotateX(Math.PI / 2),
        steelMat
      );
      drumCyl.position.set(0, my - 0.112, mz + 0.006);
      const drumRim = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.076, 0.0045, 8, 24)),
        darkRecessMat
      );
      drumRim.position.set(0, my - 0.112, mz + 0.029);
      const windKey = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.010, 0.014)), brightSteelMat);
      windKey.position.set(0, my - 0.112, mz + 0.032);
      magGroup.add(feedNeck, drumCyl, drumRim, windKey);
    } else if (def.id === 'hk_mp7a2') {
      // Dedicated HK MP7A2 4.6x30mm Elongated Slim Through-Grip PDW Magazine Exterior Model
      // (Never reuses generic M4/STANAG/rifle magazine silhouette!)
      const mp7Spec = getMagazinePresentationSpec('hk_mp7a2', 'smg');
      const rake = mp7Spec.gripRakeRad;
      const tanR = Math.tan(rake);
      const gripTopY = -0.004;
      const gripSpanY = gripTopY - mp7Spec.magwellBottomY;
      const zTopFront = -0.004;
      const zBotFront = zTopFront - gripSpanY * tanR;
      const heelDepth = mp7Spec.magDepthM + 0.013;
      const zBotBack = zBotFront - heelDepth;
      const zHeelCenter = (zBotFront + zBotBack) * 0.5;
      const yHeelCenter = mp7Spec.magwellBottomY;

      const mp7Len = isExtMag ? mp7Spec.magLengthExtM : mp7Spec.magLengthStdM;
      const upperInsideGripM = 0.098;
      const lowerProtrudeM = mp7Len - upperInsideGripM;

      const mp7MagPivot = new THREE.Group();
      mp7MagPivot.name = 'mp7a2_pdw_mag_assembly';
      mp7MagPivot.position.set(0, yHeelCenter, zHeelCenter);
      mp7MagPivot.rotation.x = rake;

      // Slim elongated curved-front PDW magazine body profile (2D side contour extruded cleanly)
      const halfD = mp7Spec.magDepthM * 0.5;
      const mp7Shape = new THREE.Shape();
      // Subtle authentic MP7 slim forward taper toward bottom floorplate
      mp7Shape.moveTo(halfD, upperInsideGripM);
      mp7Shape.lineTo(halfD + 0.0035, -lowerProtrudeM);
      mp7Shape.lineTo(-halfD + 0.0015, -lowerProtrudeM + 0.002);
      mp7Shape.lineTo(-halfD, upperInsideGripM);
      mp7Shape.closePath();

      const mp7Body = new THREE.Mesh(
        trackGeo(extrudeSideProfile(mp7Shape, mp7Spec.magWidthM, 0.0015, 0.0013, 2)),
        smoothPolymerMat
      );
      mp7Body.name = 'mp7a2_magazine_body';
      mp7MagPivot.add(mp7Body);

      // Tapered steel feed-lip collar at upper feed end (visible cleanly during reload extraction)
      const feedCollar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(mp7Spec.magWidthM * 0.78, 0.016, mp7Spec.magDepthM * 0.84)),
        steelMat
      );
      feedCollar.name = 'mp7a2_feed_collar';
      feedCollar.position.set(0, upperInsideGripM + 0.006, 0.0005);
      mp7MagPivot.add(feedCollar);

      // Translucent smoke polymer side witness windows with subtle brass round-count indicator strip
      const brassIndicatorMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xb9944d, roughness: 0.36, metalness: 0.72 })
      );
      for (const side of [-1, 1]) {
        const windowSlot = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.0014, lowerProtrudeM * 0.62, 0.0085)),
          darkRecessMat
        );
        windowSlot.name = `mp7a2_witness_window_${side > 0 ? 'L' : 'R'}`;
        windowSlot.position.set(side * (mp7Spec.magWidthM * 0.5 + 0.0004), -lowerProtrudeM * 0.46, 0.0015);
        const brassHint = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.0009, lowerProtrudeM * 0.48, 0.0046)),
          brassIndicatorMat
        );
        brassHint.position.set(side * (mp7Spec.magWidthM * 0.5 + 0.0008), -lowerProtrudeM * 0.48, 0.0015);
        // Subtle molded side vertical seam rib (manufactured polymer mold line)
        const sideSeam = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.0014, lowerProtrudeM * 0.82, 0.0032)),
          smoothPolymerMat
        );
        sideSeam.position.set(side * (mp7Spec.magWidthM * 0.5 + 0.0003), -lowerProtrudeM * 0.46, -0.0085);
        mp7MagPivot.add(windowSlot, brassHint, sideSeam);
      }

      // Iconic HK MP7A2 stepped ergonomic polymer floorplate with side thumb ledges
      const floorBase = new THREE.Mesh(
        trackGeo(
          new THREE.BoxGeometry(
            mp7Spec.magWidthM * mp7Spec.basepadWidthScale,
            mp7Spec.basepadHeightM,
            mp7Spec.basepadDepthM
          )
        ),
        rubberMat
      );
      floorBase.name = 'mp7a2_floorplate';
      floorBase.position.set(0, -lowerProtrudeM - mp7Spec.basepadHeightM * 0.45, 0.0035);
      const floorToe = new THREE.Mesh(
        trackGeo(
          new THREE.BoxGeometry(
            mp7Spec.magWidthM * (mp7Spec.basepadWidthScale + 0.08),
            0.0045,
            mp7Spec.basepadDepthM + 0.005
          )
        ),
        polymerMat
      );
      floorToe.position.set(0, -lowerProtrudeM - mp7Spec.basepadHeightM * 0.92, 0.0045);
      mp7MagPivot.add(floorBase, floorToe);

      magGroup.add(mp7MagPivot);
    } else if (magStyle !== 'tube') {
      const isRpk45 = magStyle === 'rpk_45_curved';
      const magH =
        (isExtMag ? 1.28 : 1.0) *
        (isRpk45
          ? 0.275
          : magStyle === 'curved_smg' || magStyle === 'straight_smg'
            ? 0.195
            : magStyle === 'ak_curved'
              ? 0.215
              : magStyle === 'dmr_box'
                ? 0.145
                : magStyle === 'box_762'
                  ? 0.155
                  : 0.182);
      const magD =
        magStyle === 'curved_smg' || magStyle === 'straight_smg'
          ? 0.034
          : magStyle === 'box_762' || magStyle === 'dmr_box'
            ? 0.072
            : 0.060;
      const magW = magStyle === 'curved_smg' || magStyle === 'straight_smg' ? 0.023 : 0.027;
      const curveZ = isRpk45
        ? 0.105
        : magStyle === 'ak_curved'
          ? 0.068
          : magStyle === 'curved_smg'
            ? 0.044
            : magStyle === 'stanag'
              ? 0.028
              : 0.004;

      const topY = my + 0.026;
      const magParams: CurvedMagazineParams = {
        topY,
        magH,
        magD,
        magW,
        mz,
        curveZ,
        straightDrop: magStyle === 'stanag' ? 0.042 : 0,
      };
      const mSh = buildCurvedMagazineShape(magParams);

      const mMat = isRpk45
        ? bakeliteMat
        : magStyle === 'ak_curved' || magStyle === 'straight_smg' || magAtt?.visualStyle === 'polymer'
          ? polymerMat
          : steelMat;
      const magBodyMesh = new THREE.Mesh(trackGeo(extrudeSideProfile(mSh, magW, 0.0018, 0.0014, 2)), mMat);
      magBodyMesh.name = 'magazine_body';
      magGroup.add(magBodyMesh);

      // Contoured floorplate lip derived directly from exact quadratic Bézier bottom edge
      const fpSpec = computeCurvedMagazineFloorplate(magParams);
      const fp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(magW + 0.0045, 0.0095, fpSpec.depthZ)), rubberMat);
      fp.name = 'magazine_floorplate';
      fp.position.set(0, fpSpec.y, fpSpec.z);
      fp.rotation.x = fpSpec.rotationX;
      magGroup.add(fp);

      // Horizontal stiffening ribs strictly constrained inside the curved magazine body envelope
      const ribCount = isRpk45 ? 4 : 3;
      for (let r = 1; r <= ribCount; r++) {
        const frac = 0.16 + (r / (ribCount + 1)) * 0.72;
        const ribSpec = computeSafeMagazineRib(magParams, frac, 0.0046, 0.0048);
        const rib = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(magW + 0.0028, ribSpec.heightY, ribSpec.depthZ)),
          darkRecessMat
        );
        rib.name = `magazine_rib_${r}`;
        rib.position.set(0, ribSpec.y, ribSpec.z);
        rib.rotation.x = ribSpec.rotationX;
        magGroup.add(rib);
      }
    }

    // -----------------------------------------------------------------------
    // 5. CONTOURED PISTOL GRIP (dedicated through-magwell grip for HK MP7A2; standard for other long arms)
    // -----------------------------------------------------------------------
    if (def.id === 'hk_mp7a2') {
      const mp7Spec = getMagazinePresentationSpec('hk_mp7a2', 'smg');
      const tanR = Math.tan(mp7Spec.gripRakeRad);
      const gyTop = -0.004;
      const gripSpanY = gyTop - mp7Spec.magwellBottomY;
      const zTopFront = -0.004;
      const zBotFront = zTopFront - gripSpanY * tanR;
      const heelDepth = mp7Spec.magDepthM + 0.013;
      const zBotBack = zBotFront - heelDepth;
      const zTopBack = zTopFront - heelDepth - 0.004;

      const mp7GripSh = new THREE.Shape();
      mp7GripSh.moveTo(zTopFront, gyTop);
      mp7GripSh.lineTo(zBotFront, mp7Spec.magwellBottomY);
      mp7GripSh.lineTo(zBotBack, mp7Spec.magwellBottomY + 0.004);
      mp7GripSh.quadraticCurveTo((zBotBack + zTopBack) * 0.5 - 0.004, gyTop - gripSpanY * 0.45, zTopBack, gyTop + 0.004);
      mp7GripSh.closePath();

      const mp7GripMesh = new THREE.Mesh(
        trackGeo(extrudeSideProfile(mp7GripSh, 0.032, 0.0032, 0.0028, 2)),
        gripAtt?.visualStyle === 'rubber' ? rubberMat : polymerMat
      );
      mp7GripMesh.name = 'mp7a2_pistol_grip';
      const heelCollar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.034, 0.006, heelDepth + 0.004)),
        smoothPolymerMat
      );
      heelCollar.position.set(0, mp7Spec.magwellBottomY + 0.002, (zBotFront + zBotBack) * 0.5);
      heelCollar.rotation.x = mp7Spec.gripRakeRad;
      gripGroup.add(mp7GripMesh, heelCollar);
    } else if (def.id !== 'mossberg_500' && def.id !== 'm40a5') {
      const gx = spec.gripAnchor[2];
      const gyTop = def.id === 'm240b' ? -0.016 : -0.006;
      const gSh = new THREE.Shape();
      gSh.moveTo(gx + 0.026, gyTop);
      gSh.lineTo(gx - 0.006, gyTop - 0.100);
      gSh.lineTo(gx - 0.042, gyTop - 0.089);
      gSh.quadraticCurveTo(gx - 0.022, gyTop - 0.039, gx - 0.006, gyTop + 0.008);
      gSh.closePath();
      gripGroup.add(
        new THREE.Mesh(
          trackGeo(extrudeSideProfile(gSh, 0.031, 0.0042, 0.0035, 2)),
          def.id === 'rpk' ? bakeliteMat : gripAtt?.visualStyle === 'rubber' ? rubberMat : polymerMat
        )
      );
    }

    // -----------------------------------------------------------------------
    // 6. VARIANT-SPECIFIC BUTTSTOCKS (including RPK Clubfoot & M240B Buttstock)
    // -----------------------------------------------------------------------
    const stockLen = spec.stockLengthM * (stockAtt?.visualStyle === 'collapsed' ? 0.62 : 1.0);
    const buttZ = recRearZ - stockLen;

    if (def.id === 'rpk') {
      // Iconic laminated wood RPK "Clubfoot" buttstock with underside gripping cutout
      const sSh = new THREE.Shape();
      sSh.moveTo(recRearZ, 0.038);
      sSh.lineTo(buttZ + 0.006, 0.028);
      sSh.lineTo(buttZ, -0.095);
      sSh.lineTo(buttZ + 0.032, -0.092);
      sSh.quadraticCurveTo(buttZ + 0.095, -0.084, buttZ + 0.125, -0.038);
      sSh.lineTo(recRearZ - 0.015, -0.018);
      sSh.lineTo(recRearZ, -0.004);
      sSh.closePath();
      stockGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sSh, 0.038, 0.005, 0.004, 3)), rpkWoodMat));
    } else if (def.id === 'm240b') {
      // Heavy hydraulic-buffer M240B polymer buttstock + folding top shoulder rest plate
      const sSh = new THREE.Shape();
      sSh.moveTo(recRearZ, 0.068);
      sSh.lineTo(buttZ + 0.008, 0.056);
      sSh.lineTo(buttZ, -0.088);
      sSh.lineTo(buttZ + 0.038, -0.084);
      sSh.quadraticCurveTo(buttZ + 0.12, -0.042, recRearZ, -0.014);
      sSh.closePath();
      stockGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sSh, 0.048, 0.005, 0.004, 3)), smoothPolymerMat));
      const shoulderRest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.006, 0.105)), receiverMat);
      shoulderRest.position.set(0, 0.064, buttZ + 0.062);
      stockGroup.add(shoulderRest);
    } else if (def.id === 'fn_scar_h') {
      const sSh = new THREE.Shape();
      sSh.moveTo(recRearZ, 0.062);
      sSh.lineTo(buttZ + 0.006, 0.068);
      sSh.lineTo(buttZ, -0.062);
      sSh.lineTo(buttZ + 0.055, -0.056);
      sSh.lineTo(buttZ + 0.088, 0.006);
      sSh.lineTo(recRearZ, 0.012);
      sSh.closePath();
      stockGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sSh, 0.036, 0.0038, 0.0032, 3)), smoothPolymerMat));
      const cheekSh = new THREE.Shape();
      cheekSh.moveTo(buttZ + 0.038, 0.064);
      cheekSh.lineTo(buttZ + 0.152, 0.064);
      cheekSh.lineTo(buttZ + 0.144, 0.080);
      cheekSh.lineTo(buttZ + 0.046, 0.080);
      cheekSh.closePath();
      stockGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(cheekSh, 0.038, 0.003, 0.0025, 2)), polymerMat));
    } else if (def.id === 'hk_mp5a3' || def.id === 'hk_mp7a2') {
      const rodLen = Math.max(0.08, stockLen - 0.006);
      for (const side of [-1, 1]) {
        const rod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.011, rodLen)), steelMat);
        rod.position.set(side * (recW * 0.50), 0.034, recRearZ - rodLen * 0.5);
        stockGroup.add(rod);
      }
      const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.105, 0.022)), rubberMat);
      cap.position.set(0, 0.008, buttZ + 0.006);
      stockGroup.add(cap);
    } else if (def.id === 'benelli_m4') {
      const recoilTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0145, 0.0145, stockLen * 0.94, 14)).rotateX(Math.PI / 2), steelMat);
      recoilTube.position.set(0, 0.034, recRearZ - stockLen * 0.46);
      const m4StockSh = new THREE.Shape();
      m4StockSh.moveTo(buttZ + 0.185, 0.052);
      m4StockSh.lineTo(buttZ + 0.008, 0.048);
      m4StockSh.lineTo(buttZ + 0.008, -0.072);
      m4StockSh.lineTo(buttZ + 0.048, -0.068);
      m4StockSh.lineTo(buttZ + 0.165, 0.012);
      m4StockSh.lineTo(buttZ + 0.185, 0.020);
      m4StockSh.closePath();
      const m4Sleeve = new THREE.Mesh(trackGeo(extrudeSideProfile(m4StockSh, 0.036, 0.0035, 0.003, 2)), polymerMat);
      const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.122, 0.018)), rubberMat);
      pad.position.set(0, -0.012, buttZ + 0.002);
      stockGroup.add(recoilTube, m4Sleeve, pad);
    } else if (def.id === 'ump45') {
      const umpStockSh = new THREE.Shape();
      umpStockSh.moveTo(recRearZ, 0.048);
      umpStockSh.lineTo(buttZ + 0.008, 0.044);
      umpStockSh.lineTo(buttZ + 0.008, -0.056);
      umpStockSh.lineTo(buttZ + 0.030, -0.056);
      umpStockSh.lineTo(recRearZ, 0.004);
      umpStockSh.closePath();
      const hole = new THREE.Path();
      hole.moveTo(recRearZ - 0.028, 0.034);
      hole.lineTo(buttZ + 0.034, 0.030);
      hole.lineTo(buttZ + 0.034, -0.034);
      hole.lineTo(recRearZ - 0.028, 0.016);
      hole.closePath();
      umpStockSh.holes.push(hole);
      const umpStock = new THREE.Mesh(trackGeo(extrudeSideProfile(umpStockSh, 0.026, 0.0022, 0.002, 2)), polymerMat);
      const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.106, 0.018)), rubberMat);
      pad.position.set(0, -0.006, buttZ + 0.002);
      stockGroup.add(umpStock, pad);
    } else if (def.id === 'm40a5') {
      const sSh = new THREE.Shape();
      sSh.moveTo(recRearZ, 0.024);
      sSh.lineTo(buttZ + 0.002, 0.038);
      sSh.lineTo(buttZ + 0.002, -0.088);
      sSh.lineTo(buttZ + 0.032, -0.088);
      sSh.lineTo(recRearZ - 0.075, -0.022);
      sSh.lineTo(recRearZ - 0.055, -0.095);
      sSh.lineTo(recRearZ - 0.020, -0.095);
      sSh.lineTo(recRearZ, -0.022);
      sSh.closePath();
      stockGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sSh, 0.042, 0.005, 0.004, 3)), smoothPolymerMat));

      const saddle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.048, 0.135)), polymerMat);
      saddle.position.set(0, 0.044, buttZ + 0.115);
      for (const kz of [buttZ + 0.085, buttZ + 0.145]) {
        const knob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.014, 10)).rotateZ(Math.PI / 2), steelMat);
        knob.position.set(-0.027, 0.022, kz);
        stockGroup.add(knob);
      }
      stockGroup.add(saddle);
    } else if (def.id === 'mossberg_500' || def.id === 'm110') {
      const sSh = new THREE.Shape();
      sSh.moveTo(recRearZ, 0.044);
      sSh.lineTo(buttZ + 0.006, 0.036);
      sSh.lineTo(buttZ, -0.086);
      sSh.lineTo(buttZ + 0.024, -0.086);
      sSh.lineTo(recRearZ - 0.02, -0.014);
      sSh.lineTo(recRearZ, -0.004);
      sSh.closePath();
      stockGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sSh, 0.038, 0.004, 0.0035, 2)), polymerMat));
    } else {
      const buf = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.015, stockLen * 0.85, 14)).rotateX(Math.PI / 2), receiverMat);
      buf.position.set(0, boreY, recRearZ - stockLen * 0.42);
      const sSh = new THREE.Shape();
      sSh.moveTo(buttZ + 0.165, boreY + 0.02);
      sSh.lineTo(buttZ + 0.006, boreY + 0.022);
      sSh.lineTo(buttZ, boreY - 0.092);
      sSh.lineTo(buttZ + 0.022, boreY - 0.092);
      sSh.lineTo(buttZ + 0.135, boreY - 0.036);
      sSh.lineTo(buttZ + 0.165, boreY - 0.02);
      sSh.closePath();
      stockGroup.add(buf, new THREE.Mesh(trackGeo(extrudeSideProfile(sSh, 0.035, 0.0035, 0.003, 2)), smoothPolymerMat));
    }

    const buttPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(def.id === 'm240b' ? 0.050 : 0.040, 0.118, 0.015)), rubberMat);
    buttPad.position.set(0, boreY - 0.036, buttZ - 0.004);
    stockGroup.add(buttPad);

    for (const pinZ of [recRearZ + 0.022, recFrontZ - 0.028]) {
      const pin = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0032, 0.0032, recW + 0.004, 8)).rotateZ(Math.PI / 2),
        steelMat
      );
      pin.position.set(0, 0.018, pinZ);
      receiverGroup.add(pin);
    }
    const qdSocket = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.0065, 0.0018, 6, 12)).rotateY(Math.PI / 2),
      steelMat
    );
    qdSocket.position.set(recW * 0.5 + 0.003, boreY - 0.012, recRearZ + 0.015);
    stockGroup.add(qdSocket);

    // -----------------------------------------------------------------------
    // 7. OPTICS, 3D RETICLES & EXACT SIGHT ALIGNMENT ANCHORS
    // -----------------------------------------------------------------------
    const mountY = topRailY + 0.006;
    const openTubeMat = trackMat(receiverMat.clone());
    openTubeMat.side = THREE.DoubleSide;

    if (resolvedOpticKind === 'tube_red_dot' || resolvedOpticKind === 'micro_red_dot') {
      const optZ = def.id === 'm240b' ? -0.02 : 0.02;
      const isMicro = resolvedOpticKind === 'micro_red_dot';
      const centerY = mountY + (isMicro ? 0.022 : 0.032);
      const riser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, isMicro ? 0.014 : 0.020, isMicro ? 0.044 : 0.056)), steelMat);
      riser.position.set(0, mountY + (isMicro ? 0.007 : 0.01), optZ);
      const tubeR = isMicro ? 0.0135 : 0.018;
      const tubeL = isMicro ? 0.054 : 0.088;
      const tube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(tubeR, tubeR, tubeL, 16, 1, true)).rotateX(Math.PI / 2),
        openTubeMat
      );
      tube.position.set(0, centerY, optZ);
      const frontRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(tubeR - 0.0008, 0.0022, 6, 16)), steelMat);
      frontRing.position.set(0, centerY, optZ + tubeL * 0.5);
      const rearRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(tubeR - 0.0008, 0.0022, 6, 16)), steelMat);
      rearRing.position.set(0, centerY, optZ - tubeL * 0.5);
      const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(tubeR - 0.0025, 14)), opticGlassMat);
      lens.position.set(0, centerY, optZ + tubeL * 0.46);
      const dot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0016, 8, 8)), redDotMat);
      dot.position.set(0, centerY, optZ);
      opticGroup.add(riser, tube, frontRing, rearRing, lens, dot);
      sightAnchor.position.set(0, centerY, optZ);
    } else if (resolvedOpticKind === 'holo') {
      const optZ = def.id === 'm240b' ? -0.02 : 0.024;
      const centerY = mountY + 0.031;
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.016, 0.082)), steelMat);
      base.position.set(0, mountY + 0.008, optZ);
      const wallL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0045, 0.034, 0.050)), receiverMat);
      wallL.position.set(0.0185, mountY + 0.032, optZ - 0.006);
      const wallR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0045, 0.034, 0.050)), receiverMat);
      wallR.position.set(-0.0185, mountY + 0.032, optZ - 0.006);
      const topBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0415, 0.0045, 0.050)), receiverMat);
      topBar.position.set(0, mountY + 0.049, optZ - 0.006);
      const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.030, 0.025)), opticGlassMat);
      pane.position.set(0, centerY, optZ + 0.012);
      const reticleRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.0042, 0.005, 16)), redDotMat);
      reticleRing.position.set(0, centerY, optZ + 0.011);
      reticleRing.rotation.y = Math.PI;
      const dot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0011, 6, 6)), redDotMat);
      dot.position.set(0, centerY, optZ + 0.011);
      opticGroup.add(base, wallL, wallR, topBar, pane, reticleRing, dot);
      sightAnchor.position.set(0, centerY, optZ + 0.011);
    } else if (resolvedOpticKind !== 'irons') {
      // 4x Prism / 1-6x LPVO / 3-12x Precision Sniper Scope with true 3D crosshair/chevron reticle
      const isLong = resolvedOpticKind === 'sniper_scope' || resolvedOpticKind === 'lpvo';
      const scLen = resolvedOpticKind === 'sniper_scope' ? 0.345 : isLong ? 0.255 : 0.155;
      const objR = resolvedOpticKind === 'sniper_scope' ? 0.027 : 0.021;
      const optZ = def.id === 'm240b' ? -0.015 : 0.025;
      const centerY = mountY + 0.038;
      const tube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.016, 0.016, scLen * 0.54, 16, 1, true)).rotateX(Math.PI / 2),
        openTubeMat
      );
      tube.position.set(0, centerY, optZ);
      const bell = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(objR, 0.016, 0.072, 18, 1, true)).rotateX(Math.PI / 2),
        openTubeMat
      );
      bell.position.set(0, centerY, optZ + scLen * 0.27 + 0.036);
      const eyeBell = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.016, 0.021, 0.052, 16, 1, true)).rotateX(Math.PI / 2),
        openTubeMat
      );
      eyeBell.position.set(0, centerY, optZ - scLen * 0.27 - 0.026);
      const elev = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0095, 0.0095, 0.014, 12)), receiverMat);
      elev.position.set(0, centerY + 0.0235, optZ);
      const wind = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.014, 12)).rotateZ(Math.PI / 2), receiverMat);
      wind.position.set(-0.0235, centerY, optZ);
      const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(objR * 0.88, 16)), opticGlassMat);
      lens.position.set(0, centerY, optZ + scLen * 0.27 + 0.068);
      const eyeLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.019, 16)), opticGlassMat);
      eyeLens.rotation.y = Math.PI;
      eyeLens.position.set(0, centerY, optZ - scLen * 0.27 - 0.048);
      // 3D reticle crosshairs + illuminated center aiming point
      const hHair = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.0007, 0.0005)), darkRecessMat);
      hHair.position.set(0, centerY, optZ + 0.014);
      const vHair = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0007, 0.026, 0.0005)), darkRecessMat);
      vHair.position.set(0, centerY, optZ + 0.014);
      const retDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0012, 6, 6)), redDotMat);
      retDot.position.set(0, centerY, optZ + 0.014);
      for (const rz of [-0.036, 0.036]) {
        const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0185, 0.0038, 8, 16)), receiverMat);
        ring.position.set(0, centerY, optZ + rz);
        const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.016, 0.014)), receiverMat);
        leg.position.set(0, mountY + 0.008, optZ + rz);
        opticGroup.add(ring, leg);
      }
      opticGroup.add(tube, bell, eyeBell, elev, wind, lens, eyeLens, hHair, vHair, retDot);
      sightAnchor.position.set(0, centerY, optZ);
    } else {
      // Built-in Iron Sights alignment anchor (and flip-up rear aperture for flat-top rifles/SMGs)
      const ironY =
        def.id === 'mossberg_500'
          ? boreY + 0.019
          : def.id === 'm240b'
            ? topRailY + 0.014
            : def.id === 'hk_mp5a3'
              ? 0.077
              : def.id === 'benelli_m4'
                ? 0.076
                : topRailY + 0.016;
      const ironZ = def.id === 'mossberg_500' ? recRearZ + 0.03 : recRearZ + 0.042;
      if (
        def.id !== 'hk_mp5a3' &&
        def.id !== 'benelli_m4' &&
        def.id !== 'mossberg_500' &&
        def.id !== 'rpk' &&
        def.id !== 'ak12' &&
        def.id !== 'm240b'
      ) {
        const rearAp = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0056, 0.0020, 6, 14)), steelMat);
        rearAp.position.set(0, ironY, ironZ);
        const frontPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.003, 0.016, 0.006)), steelMat);
        frontPost.position.set(0, ironY - 0.004, hgEndZ - 0.018);
        opticGroup.add(rearAp, frontPost);
      }
      sightAnchor.position.set(0, ironY, ironZ);
    }
    opticGroup.add(sightAnchor);

    // Underbarrel accessories & integrated LMG bipods
    const ubStyle = ubAtt?.visualStyle ?? 'none';
    const ubZ = Math.min(hgEndZ - 0.035, spec.foregripAnchor[2]);
    if (ubStyle === 'vertical_grip') {
      const vg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.013, 0.105, 14)), polymerMat);
      vg.position.set(0, boreY - 0.075, ubZ);
      ubGroup.add(vg);
    } else if (ubStyle === 'angled_grip') {
      const afg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.026, 0.092)), polymerMat);
      afg.position.set(0, boreY - 0.038, ubZ);
      afg.rotation.x = 0.22;
      ubGroup.add(afg);
    } else if (ubStyle === 'bipod') {
      const bpZ = def.id === 'rpk' ? barrelEndZ - 0.085 : def.id === 'm240b' ? hgEndZ + 0.025 : hgEndZ - 0.028;
      const bpMount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.020, 0.044)), steelMat);
      bpMount.position.set(0, boreY - 0.032, bpZ);
      ubGroup.add(bpMount);
      const legLen = def.id === 'rpk' || def.id === 'm240b' ? 0.235 : 0.19;
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0058, 0.0052, legLen, 10)), steelMat);
        leg.position.set(side * 0.042, boreY - 0.032 - legLen * 0.45, bpZ + 0.012);
        leg.rotation.z = side * 0.26;
        const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.008, 0.022)), rubberMat);
        foot.position.set(side * 0.072, boreY - 0.032 - legLen * 0.88, bpZ + 0.012);
        ubGroup.add(leg, foot);
      }
    } else if (ubStyle === 'light' || ubStyle === 'laser') {
      const mod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.011, 0.092, 12)).rotateX(Math.PI / 2), steelMat);
      mod.position.set(-0.036, boreY + 0.006, hgEndZ - 0.04);
      ubGroup.add(mod);
    }
  }

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, boreY, muzzleEndZ + 0.012);
  muzzleGroup.add(muzzleTip);

  const gripAnchor = new THREE.Object3D();
  gripAnchor.name = 'Socket_RightGrip';
  gripAnchor.position.set(spec.gripAnchor[0], spec.gripAnchor[1], spec.gripAnchor[2]);
  receiverGroup.add(gripAnchor);

  const foregripAnchor = new THREE.Object3D();
  foregripAnchor.name = 'Socket_LeftForegrip';
  foregripAnchor.position.set(spec.foregripAnchor[0], spec.foregripAnchor[1], spec.foregripAnchor[2]);
  receiverGroup.add(foregripAnchor);

  const magAnchor = new THREE.Object3D();
  magAnchor.name = 'Socket_MagazineWell';
  magAnchor.position.set(spec.magAnchor[0], spec.magAnchor[1], spec.magAnchor[2]);
  receiverGroup.add(magAnchor);

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  const resolvedMagSpec = getMagazinePresentationSpec(def.id, def.category);

  return {
    root,
    muzzleTip,
    gripAnchor,
    foregripAnchor,
    sightAnchor,
    sightMeta,
    magAnchor,
    magSpec: resolvedMagSpec,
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
      const a = Math.max(0, Math.min(1, amount));
      boltGroup.position.z = -a * boltTravelM;
      if (boltRotOnCycle > 0) {
        boltGroup.rotation.z = Math.min(1, a * 2.5) * boltRotOnCycle;
      }
    },
    setMagDrop(amount: number) {
      if (parts.magazine && def.silhouette.magStyle !== 'tube') {
        const [ox, oy, oz] = computeMagazineDropOffsetLocal(resolvedMagSpec, amount);
        parts.magazine.group.position.set(
          parts.magazine.basePos.x + ox,
          parts.magazine.basePos.y + oy,
          parts.magazine.basePos.z + oz
        );
      }
    },
    setFeedCoverOpen(amount: number) {
      if (feedCoverPivot) {
        const clamped = Math.max(0, Math.min(1, amount));
        // Hinges upward around front pivot (+X rotation lifts rear of feed cover cleanly)
        feedCoverPivot.rotation.x = clamped * 1.18;
      }
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
