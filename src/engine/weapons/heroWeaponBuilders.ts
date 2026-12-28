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
import { getWeaponExteriorSpec } from './weaponSpecs';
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
 * Batched MIL-STD-1913 Picatinny rail teeth along any Z span (minimal draw calls for Moto G Play!).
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
 * Hero Exterior 3D Builder for all 14 non-M4A1 weapons in the OmniVerse: FRONTLINE arsenal:
 * - Handguns: SIG M17, Glock 19, Beretta M9
 * - SMGs: HK MP5A3, HK MP7A2, UMP45
 * - Rifles: HK416A5, AK-12, FN SCAR-H, M27 IAR
 * - Shotguns: Mossberg 500, Benelli M4
 * - Precision: M110, M40A5
 *
 * Uses contoured extruded receivers/slides/chassis, lathe stepped barrels, instanced Picatinny
 * rails, PBR normal/roughness separation (anodized aluminum, parkerized steel, stippled polymer,
 * ribbed rubber, optic glass), variant-specific controls, and hand IK sockets.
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
      opacity: 0.26,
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

    // 1. Contoured Pistol Frame (dustcover rail, undercut trigger guard, beaver-tail tang, stippled grip)
    const frameShape = new THREE.Shape();
    frameShape.moveTo(slideRearZ + 0.006, 0.017);
    frameShape.lineTo(slideFrontZ - 0.008, 0.017);
    frameShape.lineTo(slideFrontZ - 0.010, -0.004);
    frameShape.lineTo(0.038, -0.004); // dustcover end -> trigger guard front
    frameShape.lineTo(0.034, -0.032);
    frameShape.lineTo(-0.016, -0.032); // undercut trigger guard bottom
    frameShape.lineTo(-0.022, -0.012);
    // Ergonomic grip frontstrap
    frameShape.lineTo(-0.046, -0.108);
    frameShape.lineTo(-0.095, -0.100);
    // Curved backstrap -> beaver-tail tang
    frameShape.quadraticCurveTo(-0.076, -0.048, -0.070, 0.004);
    frameShape.quadraticCurveTo(slideRearZ - 0.014, 0.014, slideRearZ + 0.006, 0.017);
    frameShape.closePath();

    // Carve trigger guard hole cleanly
    const tgHole = new THREE.Path();
    tgHole.moveTo(0.028, -0.006);
    tgHole.lineTo(0.026, -0.026);
    tgHole.lineTo(-0.010, -0.026);
    tgHole.lineTo(-0.012, -0.006);
    tgHole.closePath();
    frameShape.holes.push(tgHole);

    const frameMat = isM9 ? receiverMat : isM17 ? smoothPolymerMat : polymerMat;
    const frameMesh = new THREE.Mesh(
      trackGeo(extrudeSideProfile(frameShape, slideW * 0.94, 0.0022, 0.0018, 2)),
      frameMat
    );
    receiverGroup.add(frameMesh);

    // Side grip panels (Beretta M9 checkered panels or stippled pads)
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.004, 0.076, 0.042)),
        polymerMat
      );
      panel.position.set(side * (slideW * 0.48), -0.056, -0.055);
      panel.rotation.x = 0.25;
      gripGroup.add(panel);
    }

    // Trigger bow + takedown lever + slide release
    const trigger = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.02, 0.008)), steelMat);
    trigger.position.set(0, -0.014, 0.006);
    trigger.rotation.x = 0.25;
    const takedown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(slideW + 0.006, 0.007, 0.014)), steelMat);
    takedown.position.set(0, 0.009, 0.032);
    receiverGroup.add(trigger, takedown);

    if (isM9) {
      // Exposed Italian Beretta spur hammer
      const hammer = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 10)).rotateZ(Math.PI / 2), steelMat);
      hammer.position.set(0, 0.024, slideRearZ - 0.006);
      receiverGroup.add(hammer);
    } else if (isM17) {
      // Ambidextrous M17 manual thumb safety paddles
      const safety = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(slideW + 0.01, 0.007, 0.018)), steelMat);
      safety.position.set(0, 0.016, slideRearZ + 0.022);
      receiverGroup.add(safety);
    }

    // Dustcover accessory rail
    const railTeeth = buildRailTeeth(
      [{ zStart: 0.042, zEnd: slideFrontZ - 0.014, x: 0, y: -0.0055, clock: 6 }],
      steelMat,
      trackGeo
    );
    if (railTeeth) receiverGroup.add(railTeeth);

    // 2. Reciprocating Machined Slide (attached to boltGroup so firing & reload cycle the slide!)
    const slideMat = isM17 ? receiverMat : steelMat;
    if (isM9) {
      // Beretta M9 iconic open-top scalloped slide exposing cylindrical barrel!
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
      slideShape.lineTo(slideFrontZ - 0.004, 0.017 + slideH);
      slideShape.lineTo(slideRearZ + 0.005, 0.017 + slideH);
      slideShape.closePath();
      const slideMesh = new THREE.Mesh(
        trackGeo(extrudeSideProfile(slideShape, slideW, 0.0022, 0.002, 2)),
        slideMat
      );
      boltGroup.add(slideMesh);

      // Ejection port recess + breech hood
      const port = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.013, 0.036)), brightSteelMat);
      port.position.set(-slideW * 0.44, 0.034, 0.008);
      boltGroup.add(port);
    }

    // Machined rear & front slide serrations
    const serrationCount = isM17 ? 6 : 5;
    for (let i = 0; i < serrationCount; i++) {
      for (const side of [-1, 1]) {
        const ser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0022, slideH * 0.72, 0.0026)), darkRecessMat);
        ser.position.set(side * (slideW * 0.5), 0.030, slideRearZ + 0.014 + i * 0.006);
        ser.rotation.x = isM17 ? 0.16 : 0;
        boltGroup.add(ser);
      }
    }

    // Iron sights on slide with contrast 3-dot night sight inserts
    const frontSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.007, 0.009)), steelMat);
    frontSight.position.set(0, topRailY + 0.003, slideFrontZ - 0.014);
    const frontDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0014, 8)), sightDotMat);
    frontDot.position.set(0, topRailY + 0.0038, slideFrontZ - 0.0188);
    frontDot.rotation.y = Math.PI;
    const rearSightL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0052, 0.007, 0.011)), steelMat);
    rearSightL.position.set(-0.0056, topRailY + 0.003, slideRearZ + 0.018);
    const rearSightR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0052, 0.007, 0.011)), steelMat);
    rearSightR.position.set(0.0056, topRailY + 0.003, slideRearZ + 0.018);
    const rearDotL = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0012, 8)), sightDotMat);
    rearDotL.position.set(-0.0056, topRailY + 0.0035, slideRearZ + 0.0122);
    rearDotL.rotation.y = Math.PI;
    const rearDotR = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0012, 8)), sightDotMat);
    rearDotR.position.set(0.0056, topRailY + 0.0035, slideRearZ + 0.0122);
    rearDotR.rotation.y = Math.PI;
    boltGroup.add(frontSight, frontDot, rearSightL, rearSightR, rearDotL, rearDotR);

    // 3. Stepped Lathe Pistol Barrel (extended if threaded)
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

    // 4. Pistol Magazine inside grip + flared basepad
    const isExtMag = magAtt?.visualStyle === 'extended';
    const magLen = isExtMag ? 0.145 : 0.102;
    const magBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(slideW * 0.68, magLen, 0.032)), steelMat);
    magBody.position.set(0, -0.056 - (isExtMag ? 0.02 : 0), -0.056 - (isExtMag ? 0.006 : 0));
    magBody.rotation.x = 0.25;
    const basepad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(slideW * 0.86, 0.013, 0.044)), polymerMat);
    basepad.position.set(0, -0.106 - (isExtMag ? 0.04 : 0), -0.070 - (isExtMag ? 0.011 : 0));
    basepad.rotation.x = 0.25;
    magGroup.add(magBody, basepad);

    // 5. Pistol Optics (Mini Reflex) & Underbarrel Weapon Light
    if (opticAtt && opticAtt.visualStyle === 'micro_dot') {
      const mrBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.008, 0.044)), steelMat);
      mrBase.position.set(0, topRailY + 0.004, slideRearZ + 0.042);
      const mrHood = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.013, 0.0024, 6, 14, Math.PI)), receiverMat);
      mrHood.position.set(0, topRailY + 0.013, slideRearZ + 0.046);
      const mrGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.021, 0.015)), opticGlassMat);
      mrGlass.position.set(0, topRailY + 0.014, slideRearZ + 0.046);
      const mrDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0016, 6, 6)), redDotMat);
      mrDot.position.set(0, topRailY + 0.014, slideRearZ + 0.045);
      opticGroup.add(mrBase, mrHood, mrGlass, mrDot);
    }
    if (ubAtt && (ubAtt.visualStyle === 'light' || ubAtt.visualStyle === 'laser')) {
      const x300 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.024, 0.068)), steelMat);
      x300.position.set(0, -0.015, slideFrontZ - 0.028);
      const bezel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 12)).rotateX(Math.PI / 2), steelMat);
      bezel.position.set(0, -0.015, slideFrontZ + 0.012);
      const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.01, 10)), opticGlassMat);
      lens.position.set(0, -0.015, slideFrontZ + 0.0205);
      ubGroup.add(x300, bezel, lens);
    }

    // 6. Muzzle device (Suppressor / Compensator)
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
      const comp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(slideW * 0.92, slideH * 0.9, compLen)), steelMat);
      comp.position.set(0, boreY - 0.002, barrelEndZ + compLen * 0.5);
      const topPort = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.005, 0.014)), darkRecessMat);
      topPort.position.set(0, boreY + 0.011, barrelEndZ + compLen * 0.55);
      muzzleGroup.add(comp, topPort);
      muzzleEndZ = barrelEndZ + compLen;
    }
  } else {
    // =========================================================================
    // CATEGORY B: HERO LONG ARMS (SMGs, Rifles, Shotguns, Precision Rifles)
    // =========================================================================
    const recLen = spec.receiverLengthM;
    const recW = spec.receiverWidthM;
    const recH = spec.receiverHeightM;
    const recRearZ = -recLen * 0.48;
    const recFrontZ = recRearZ + recLen;
    const hgLen = spec.handguardLengthM;
    const hgStartZ = recFrontZ + 0.004;
    const hgEndZ = hgStartZ + hgLen;
    const barrelLen = spec.barrelLengthM + (barrelAtt?.lengthDelta ?? 0);
    barrelEndZ = recFrontZ + Math.max(hgLen + 0.035, barrelLen * 0.78);
    boreY = def.category === 'shotgun' || def.id === 'm40a5' ? 0.040 : 0.045;
    topRailY = def.id === 'hk416a5' || def.id === 'm27_iar' || def.id === 'fn_scar_h' ? 0.078 : 0.070;

    // -----------------------------------------------------------------------
    // 1. VARIANT-SPECIFIC RECEIVER, CONTROLS & ACTION CYCLE GROUP
    // -----------------------------------------------------------------------
    if (def.id === 'hk_mp5a3') {
      // Iconic MP5 stamped receiver + upper cylindrical cocking tube + diopter drum sight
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

      // Left-side HK slap charging handle knob (moves with boltGroup!)
      const chKnob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006, 0.007, 0.032, 10)).rotateZ(Math.PI / 2), polymerMat);
      chKnob.position.set(0.024, 0.063, hgEndZ - 0.025);
      boltGroup.add(chKnob);

      // Rotating Diopter Drum Rear Sight & Hooded Front Sight
      const drum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 12)), steelMat);
      drum.position.set(0, 0.076, recRearZ + 0.045);
      const frontHood = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.011, 0.0026, 8, 16)), steelMat);
      frontHood.position.set(0, 0.075, hgEndZ + 0.008);
      receiverGroup.add(drum, frontHood);

      // Contoured dark matte SEF Polymer Trigger Housing flush with stamped receiver
      const sefSh = new THREE.Shape();
      sefSh.moveTo(recRearZ + 0.015, 0.004);
      sefSh.lineTo(recRearZ + 0.128, 0.004);
      sefSh.lineTo(recRearZ + 0.120, -0.022);
      sefSh.lineTo(recRearZ + 0.022, -0.022);
      sefSh.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sefSh, recW * 0.80, 0.0018, 0.0016, 2)), rubberMat));
    } else if (def.id === 'hk_mp7a2') {
      // Compact monolithic boxy PDW receiver with full top Picatinny rail
      const pdwShape = new THREE.Shape();
      pdwShape.moveTo(recRearZ, -0.005);
      pdwShape.lineTo(hgEndZ, -0.005);
      pdwShape.lineTo(hgEndZ - 0.006, 0.066);
      pdwShape.lineTo(recRearZ + 0.006, 0.066);
      pdwShape.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(pdwShape, recW, 0.003, 0.0025, 2)), polymerMat));
      const chRear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.012, 0.018)), steelMat);
      chRear.position.set(0, 0.052, recRearZ - 0.008);
      boltGroup.add(chRear);
    } else if (def.id === 'ump45') {
      // UMP45 angular stepped polymer receiver + side ejection port
      const umpShape = new THREE.Shape();
      umpShape.moveTo(recRearZ, -0.012);
      umpShape.lineTo(hgEndZ, -0.004);
      umpShape.lineTo(hgEndZ, 0.065);
      umpShape.lineTo(recRearZ + 0.005, 0.065);
      umpShape.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(umpShape, recW, 0.0025, 0.002, 2)), polymerMat));
      const boltPort = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.018, 0.056)), brightSteelMat);
      boltPort.position.set(-recW * 0.47, 0.044, 0.03);
      boltGroup.add(boltPort);
    } else if (def.id === 'ak12') {
      // AK-12 Stamped receiver + ribbed top-rail dust cover + right-side selector + angled gas block
      const akLower = new THREE.Shape();
      akLower.moveTo(recRearZ, -0.006);
      akLower.lineTo(recFrontZ, -0.006);
      akLower.lineTo(recFrontZ, 0.036);
      akLower.lineTo(recRearZ, 0.036);
      akLower.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(akLower, recW, 0.0018, 0.0014, 2)), receiverMat));

      // Tapered AK-12 railed top dust cover
      const dustCover = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(recW * 0.9, 0.032, recLen * 0.96)), steelMat);
      dustCover.position.set(0, 0.051, (recRearZ + recFrontZ) * 0.5);
      receiverGroup.add(dustCover);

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

      // Elevated 90° AK-12 gas block + hooded front sight post
      const gasBlock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.056, 0.044)), steelMat);
      gasBlock.position.set(0, boreY + 0.024, hgEndZ + 0.042);
      const akHood = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0095, 0.0022, 6, 14, Math.PI * 1.15)), steelMat);
      akHood.position.set(0, boreY + 0.052, hgEndZ + 0.046);
      akHood.rotation.z = -0.22;
      const akPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0014, 0.0014, 0.012, 6)), steelMat);
      akPost.position.set(0, boreY + 0.049, hgEndZ + 0.046);
      receiverGroup.add(gasBlock, akHood, akPost);
    } else if (def.id === 'fn_scar_h') {
      // FN SCAR-H Monolithic Extruded Aluminum Upper Chassis + Polymer Lower
      const upperSh = new THREE.Shape();
      upperSh.moveTo(recRearZ, 0.016);
      upperSh.lineTo(hgEndZ, 0.016);
      upperSh.lineTo(hgEndZ - 0.008, 0.072);
      upperSh.lineTo(recRearZ + 0.008, 0.072);
      upperSh.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(upperSh, recW, 0.0024, 0.002, 2)), receiverMat));

      // Lower polymer receiver + flared 7.62 magwell
      const lowerSh = new THREE.Shape();
      lowerSh.moveTo(recRearZ + 0.015, 0.018);
      lowerSh.lineTo(0.115, 0.018);
      lowerSh.lineTo(0.105, -0.032);
      lowerSh.lineTo(0.020, -0.032);
      lowerSh.lineTo(0.012, -0.010);
      lowerSh.lineTo(-0.056, -0.010);
      lowerSh.lineTo(recRearZ + 0.015, 0.002);
      lowerSh.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(lowerSh, recW * 0.9, 0.002, 0.0016, 2)), smoothPolymerMat));

      // Side charging handle (moves with boltGroup) + folding gas-block front sight
      const scarCh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0055, 0.0065, 0.034, 10)).rotateZ(Math.PI / 2), steelMat);
      scarCh.position.set(recW * 0.5 + 0.015, 0.048, 0.085);
      boltGroup.add(scarCh);
    } else if (def.category === 'shotgun') {
      // Mossberg 500 & Benelli M4: Rounded forged shotgun receiver + side ejection port
      const sgShape = new THREE.Shape();
      sgShape.moveTo(recRearZ, -0.006);
      sgShape.lineTo(recFrontZ, -0.006);
      sgShape.lineTo(recFrontZ, 0.058);
      sgShape.quadraticCurveTo(recRearZ + 0.02, 0.062, recRearZ, 0.042);
      sgShape.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sgShape, recW, 0.005, 0.004, 3)), def.id === 'benelli_m4' ? steelMat : receiverMat));

      // Bright steel bolt face inside right ejection port
      const boltFace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.018, 0.072)), brightSteelMat);
      boltFace.position.set(-recW * 0.46, 0.034, 0.02);
      boltGroup.add(boltFace);

      if (def.id === 'benelli_m4') {
        const benHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.006, 0.024, 10)).rotateZ(Math.PI / 2), steelMat);
        benHandle.position.set(-recW * 0.5 - 0.011, 0.034, 0.01);
        boltGroup.add(benHandle);
        // Ghost-ring rear sight ears
        const grRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.007, 0.0022, 8, 14)), steelMat);
        grRing.position.set(0, 0.076, recRearZ + 0.035);
        receiverGroup.add(grRing);
      } else {
        // Mossberg 500 signature top tang slide safety button
        const tangSafety = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.006, 0.02)), steelMat);
        tangSafety.position.set(0, 0.056, recRearZ + 0.018);
        receiverGroup.add(tangSafety);
      }

      // Full-length tubular magazine beneath barrel + barrel clamp + knurled mag cap & brass bead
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
      // USMC M40A5: Contoured McMillan A4 Fiberglass Chassis + Cylindrical Rem700 Action + Tactical Bolt Handle!
      const chassisShape = new THREE.Shape();
      chassisShape.moveTo(recRearZ - 0.055, -0.024);
      chassisShape.lineTo(hgEndZ, -0.012); // wide flat beaver-tail sniper forend
      chassisShape.lineTo(hgEndZ - 0.01, 0.022);
      chassisShape.lineTo(recFrontZ, 0.026);
      chassisShape.lineTo(recRearZ, 0.026);
      chassisShape.lineTo(recRearZ - 0.055, 0.014);
      chassisShape.closePath();
      receiverGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(chassisShape, recW, 0.0055, 0.0045, 3)), smoothPolymerMat));

      // Cylindrical Remington 700 Steel Action Receiver
      const actionCyl = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0175, 0.0175, recLen * 0.94, 18)).rotateX(Math.PI / 2),
        steelMat
      );
      actionCyl.position.set(0, boreY, (recRearZ + recFrontZ) * 0.5);
      receiverGroup.add(actionCyl);

      // Rotating & pulling tactical bolt + oversized knurled knob (rotates & retracts on setBoltCycle!)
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

      // Forward Night-Vision Bridge Rail over forend
      const nvBridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.014, 0.095)), steelMat);
      nvBridge.position.set(0, topRailY - 0.002, hgStartZ + 0.085);
      receiverGroup.add(nvBridge);
    } else {
      // HK416A5 / M27 IAR / M110 SR-25: Raised Monolithic-Height Forged AR Upper + Angled Beveled Lower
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

      // Ejection port + exposed bolt carrier + T-handle charging handle
      const ejBolt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.068, 10)).rotateX(Math.PI / 2), brightSteelMat);
      ejBolt.position.set(-recW * 0.42, 0.046, 0.025);
      const chBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.009, 0.014)), steelMat);
      chBar.position.set(0, topRailY - 0.011, recRearZ - 0.016);
      boltGroup.add(ejBolt, chBar);
    }

    // Closed 3-piece contoured trigger guard bow + curved trigger for all long arms
    const tgBottom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.0045, 0.056)), steelMat);
    tgBottom.position.set(0, -0.038, -0.018);
    const tgFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.032, 0.005)), steelMat);
    tgFront.position.set(0, -0.022, 0.008);
    tgFront.rotation.x = 0.22;
    const tgRear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.028, 0.005)), steelMat);
    tgRear.position.set(0, -0.024, -0.044);
    tgRear.rotation.x = -0.18;
    const trig = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.022, 0.007)), steelMat);
    trig.position.set(0, -0.020, -0.018);
    trig.rotation.x = 0.2;
    receiverGroup.add(tgBottom, tgFront, tgRear, trig);

    // Top Picatinny Rail Spine + Machined Teeth (all non-Mossberg long arms)
    if (def.id !== 'mossberg_500') {
      const railStart = recRearZ + 0.012;
      const railEnd =
        def.id === 'm40a5' || def.id === 'benelli_m4' || def.id === 'hk_mp5a3'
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
    // 2. STEPPED / FLUTED LATHE BARREL & MUZZLE DEVICE
    // -----------------------------------------------------------------------
    const bR = def.silhouette.barrelRadius * (barrelAtt?.visualStyle === 'heavy_barrel' ? 1.16 : 1.0);
    const bProfile: Array<[number, number]> =
      def.id === 'm40a5'
        ? [
            [bR * 1.48, recFrontZ - 0.022],
            [bR * 1.32, recFrontZ + 0.075],
            [bR * 1.08, barrelEndZ - 0.02],
            [bR * 0.96, barrelEndZ],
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
      const brake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.022, brakeLen)), steelMat);
      brake.position.set(0, boreY, barrelEndZ + brakeLen * 0.5);
      muzzleGroup.add(brake);
      for (const pz of [0.018, 0.038]) {
        const port = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0255, 0.011, 0.01)), darkRecessMat);
        port.position.set(0, boreY, barrelEndZ + pz);
        muzzleGroup.add(port);
      }
      muzzleEndZ = barrelEndZ + brakeLen;
    } else if (mzStyle === 'flash_hider' || def.category === 'rifle' || def.id === 'm110') {
      const fhLen = 0.044;
      const fh = new THREE.Mesh(
        trackGeo(latheAlongZ([[bR, 0], [0.0115, 0.008], [0.0115, fhLen - 0.004], [0.010, fhLen]], 14)),
        steelMat
      );
      fh.position.set(0, boreY, barrelEndZ);
      muzzleGroup.add(fh);
      muzzleEndZ = barrelEndZ + fhLen;
    }

    // -----------------------------------------------------------------------
    // 3. VARIANT-SPECIFIC HANDGUARD / PUMP FOREND
    // -----------------------------------------------------------------------
    const hgCenterZ = (hgStartZ + hgEndZ) * 0.5;
    if (def.id === 'mossberg_500') {
      // Deeply ribbed sliding pump corncob forend (slides rearward with boltGroup when cycling!)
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
      // Contoured twin-piston ARGO polymer forend
      const argo = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.024, 0.026, hgLen, 16)).rotateX(Math.PI / 2),
        polymerMat
      );
      argo.scale.set(0.96, 1.15, 1);
      argo.position.set(0, boreY - 0.012, hgCenterZ);
      hgGroup.add(argo);
    } else if (def.id === 'hk_mp5a3') {
      // Tapered iconic HK MP5 tropical / railed forearm
      const mp5Hg = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.021, 0.025, hgLen, 14)).rotateX(Math.PI / 2),
        polymerMat
      );
      mp5Hg.scale.set(0.88, 1.12, 1);
      mp5Hg.position.set(0, boreY - 0.006, hgCenterZ);
      hgGroup.add(mp5Hg);
    } else if (def.id !== 'm40a5' && def.id !== 'hk_mp7a2' && def.id !== 'ump45') {
      // Free-float quad-rail / M-LOK / AK-12 tactical handguard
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
    // 4. VARIANT-SPECIFIC MAGAZINES
    // -----------------------------------------------------------------------
    const magStyle = def.silhouette.magStyle;
    const isExtMag = magAtt?.visualStyle === 'extended';
    if (magStyle !== 'tube') {
      const magH = (isExtMag ? 1.28 : 1.0) * (magStyle === 'curved_smg' || magStyle === 'straight_smg' ? 0.195 : magStyle === 'ak_curved' ? 0.215 : magStyle === 'dmr_box' ? 0.145 : magStyle === 'box_762' ? 0.155 : 0.182);
      const magD = magStyle === 'curved_smg' || magStyle === 'straight_smg' ? 0.034 : magStyle === 'box_762' || magStyle === 'dmr_box' ? 0.072 : 0.060;
      const magW = magStyle === 'curved_smg' || magStyle === 'straight_smg' ? 0.023 : 0.026;
      const magZ = def.id === 'hk_mp7a2' ? -0.022 : 0.064;
      const curveZ = magStyle === 'ak_curved' ? 0.068 : magStyle === 'curved_smg' ? 0.044 : magStyle === 'stanag' ? 0.028 : 0.004;

      const mSh = new THREE.Shape();
      mSh.moveTo(magZ - magD * 0.5, 0.006);
      mSh.lineTo(magZ + magD * 0.5, 0.006);
      mSh.quadraticCurveTo(magZ + magD * 0.5 + curveZ * 0.45, -magH * 0.55, magZ + magD * 0.5 + curveZ, -magH);
      mSh.lineTo(magZ - magD * 0.5 + curveZ * 1.05, -magH + 0.01);
      mSh.quadraticCurveTo(magZ - magD * 0.5 + curveZ * 0.45, -magH * 0.55, magZ - magD * 0.5, 0.006);
      mSh.closePath();

      const mMat = magStyle === 'ak_curved' || magStyle === 'straight_smg' ? polymerMat : steelMat;
      magGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(mSh, magW, 0.0014, 0.0012, 2)), mMat));
    }

    // -----------------------------------------------------------------------
    // 5. CONTOURED PISTOL GRIP (for all non-sporter long arms)
    // -----------------------------------------------------------------------
    if (def.id !== 'mossberg_500' && def.id !== 'm40a5') {
      const gx = spec.gripAnchor[2];
      const gSh = new THREE.Shape();
      gSh.moveTo(gx + 0.026, -0.006);
      gSh.lineTo(gx - 0.006, -0.106);
      gSh.lineTo(gx - 0.042, -0.095);
      gSh.quadraticCurveTo(gx - 0.022, -0.045, gx - 0.006, 0.002);
      gSh.closePath();
      gripGroup.add(
        new THREE.Mesh(
          trackGeo(extrudeSideProfile(gSh, 0.030, 0.004, 0.0035, 2)),
          gripAtt?.visualStyle === 'rubber' ? rubberMat : polymerMat
        )
      );
    }

    // -----------------------------------------------------------------------
    // 6. VARIANT-SPECIFIC BUTTSTOCKS
    // -----------------------------------------------------------------------
    const stockLen = spec.stockLengthM * (stockAtt?.visualStyle === 'collapsed' ? 0.62 : 1.0);
    const buttZ = recRearZ - stockLen;

    if (def.id === 'fn_scar_h') {
      // Iconic FN SCAR-H "Ugg-boot" adjustable folding stock + raised cheek riser
      const sSh = new THREE.Shape();
      sSh.moveTo(recRearZ, 0.062);
      sSh.lineTo(buttZ + 0.006, 0.068);
      sSh.lineTo(buttZ, -0.062);
      sSh.lineTo(buttZ + 0.055, -0.056);
      sSh.lineTo(buttZ + 0.088, 0.006);
      sSh.lineTo(recRearZ, 0.012);
      sSh.closePath();
      stockGroup.add(new THREE.Mesh(trackGeo(extrudeSideProfile(sSh, 0.036, 0.0035, 0.003, 2)), smoothPolymerMat));
      const cheekRiser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.018, 0.115)), polymerMat);
      cheekRiser.position.set(0, 0.072, buttZ + 0.095);
      stockGroup.add(cheekRiser);
    } else if (def.id === 'hk_mp5a3' || def.id === 'hk_mp7a2') {
      // Retractable A3 / MP7 twin steel guide rods terminated cleanly inside curved rubber buttcap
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
      // Iconic Benelli M4 / M1014 tubular recoil tube + contoured collapsible polymer buttstock sleeve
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
      // Connected side-folding polymer skeleton stock (zero floating gaps)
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
      // McMillan A4 Sniper Buttstock with vertical pistol grip & twin-knob adjustable cheek saddle!
      const sSh = new THREE.Shape();
      sSh.moveTo(recRearZ, 0.024);
      sSh.lineTo(buttZ + 0.002, 0.038);
      sSh.lineTo(buttZ + 0.002, -0.088);
      sSh.lineTo(buttZ + 0.032, -0.088);
      sSh.lineTo(recRearZ - 0.075, -0.022);
      sSh.lineTo(recRearZ - 0.055, -0.095); // vertical tactical sniper grip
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
      // Fixed A2 Sniper / Classic Shotgun Buttstock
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
      // Modern Telescoping HK Slimline / AK-12 Folding Buffer Stock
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

    // Rubber recoil buttpad on all stocks
    const buttPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.040, 0.118, 0.015)), rubberMat);
    buttPad.position.set(0, boreY - 0.036, buttZ - 0.004);
    stockGroup.add(buttPad);

    // Restrained exterior receiver fasteners & QD sling socket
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
    // 7. OPTICS & UNDERBARREL ACCESSORIES
    // -----------------------------------------------------------------------
    const opStyle = opticAtt?.visualStyle ?? 'irons';
    const mountY = topRailY + 0.006;
    const openTubeMat = trackMat(receiverMat.clone());
    openTubeMat.side = THREE.DoubleSide;

    if (opStyle === 'tube_red_dot' || opStyle === 'micro_dot') {
      const optZ = 0.02;
      const riser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.020, 0.056)), steelMat);
      riser.position.set(0, mountY + 0.01, optZ);
      // Open-ended optical housing so 1P ADS views cleanly through translucent lens
      const tube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.088, 16, 1, true)).rotateX(Math.PI / 2),
        openTubeMat
      );
      tube.position.set(0, mountY + 0.032, optZ);
      const frontRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0172, 0.0024, 6, 16)), steelMat);
      frontRing.position.set(0, mountY + 0.032, optZ + 0.044);
      const rearRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0172, 0.0024, 6, 16)), steelMat);
      rearRing.position.set(0, mountY + 0.032, optZ - 0.044);
      const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0155, 14)), opticGlassMat);
      lens.position.set(0, mountY + 0.032, optZ + 0.042);
      const dot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0018, 6, 6)), redDotMat);
      dot.position.set(0, mountY + 0.032, optZ);
      opticGroup.add(riser, tube, frontRing, rearRing, lens, dot);
    } else if (opStyle === 'holo') {
      const optZ = 0.024;
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.016, 0.082)), steelMat);
      base.position.set(0, mountY + 0.008, optZ);
      // Hollow open-window holographic hood (left wall, right wall, top bridge)
      const wallL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0045, 0.034, 0.050)), receiverMat);
      wallL.position.set(0.0185, mountY + 0.032, optZ - 0.006);
      const wallR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0045, 0.034, 0.050)), receiverMat);
      wallR.position.set(-0.0185, mountY + 0.032, optZ - 0.006);
      const topBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0415, 0.0045, 0.050)), receiverMat);
      topBar.position.set(0, mountY + 0.049, optZ - 0.006);
      const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.030, 0.025)), opticGlassMat);
      pane.position.set(0, mountY + 0.031, optZ + 0.012);
      const reticleRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.0042, 0.005, 16)), redDotMat);
      reticleRing.position.set(0, mountY + 0.031, optZ + 0.011);
      reticleRing.rotation.y = Math.PI;
      const dot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0012, 6, 6)), redDotMat);
      dot.position.set(0, mountY + 0.031, optZ + 0.011);
      opticGroup.add(base, wallL, wallR, topBar, pane, reticleRing, dot);
    } else if (opStyle !== 'irons') {
      // Tactical Prism / LPVO / Long-Range Precision Scope (M110 / M40A5)
      const isLong = opStyle === 'sniper_scope' || opStyle === 'lpvo';
      const scLen = opStyle === 'sniper_scope' ? 0.345 : isLong ? 0.255 : 0.155;
      const objR = opStyle === 'sniper_scope' ? 0.027 : 0.021;
      const optZ = 0.025;
      const tube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.016, 0.016, scLen, 16, 1, true)).rotateX(Math.PI / 2),
        openTubeMat
      );
      tube.position.set(0, mountY + 0.038, optZ);
      const bell = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(objR, 0.0165, 0.072, 18, 1, true)).rotateX(Math.PI / 2),
        openTubeMat
      );
      bell.position.set(0, mountY + 0.038, optZ + scLen * 0.44);
      const eyeBell = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0165, 0.021, 0.052, 16, 1, true)).rotateX(Math.PI / 2),
        openTubeMat
      );
      eyeBell.position.set(0, mountY + 0.038, optZ - scLen * 0.44);
      const elev = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.022, 12)), steelMat);
      elev.position.set(0, mountY + 0.058, optZ);
      const wind = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.018, 12)).rotateZ(Math.PI / 2), steelMat);
      wind.position.set(-0.021, mountY + 0.038, optZ);
      const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(objR * 0.88, 16)), opticGlassMat);
      lens.position.set(0, mountY + 0.038, optZ + scLen * 0.54);
      const eyeLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.019, 16)), opticGlassMat);
      eyeLens.position.set(0, mountY + 0.038, optZ - scLen * 0.50);
      for (const rz of [-0.042, 0.042]) {
        const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0185, 0.0045, 8, 16)), steelMat);
        ring.position.set(0, mountY + 0.038, optZ + rz);
        const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.024, 0.016)), steelMat);
        leg.position.set(0, mountY + 0.018, optZ + rz);
        opticGroup.add(ring, leg);
      }
      opticGroup.add(tube, bell, eyeBell, elev, wind, lens, eyeLens);
    }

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
      const bpMount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.018, 0.044)), steelMat);
      bpMount.position.set(0, boreY - 0.032, hgEndZ - 0.028);
      ubGroup.add(bpMount);
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0055, 0.005, 0.19, 10)), steelMat);
        leg.position.set(side * 0.036, boreY - 0.115, hgEndZ - 0.012);
        leg.rotation.z = side * 0.24;
        ubGroup.add(leg);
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

  // Hand IK sockets calibrated from verified exterior weapon specs
  const gripAnchor = new THREE.Object3D();
  gripAnchor.name = 'Socket_RightGrip';
  gripAnchor.position.set(spec.gripAnchor[0], spec.gripAnchor[1], spec.gripAnchor[2]);
  receiverGroup.add(gripAnchor);

  const foregripAnchor = new THREE.Object3D();
  foregripAnchor.name = 'Socket_LeftForegrip';
  foregripAnchor.position.set(spec.foregripAnchor[0], spec.foregripAnchor[1], spec.foregripAnchor[2]);
  receiverGroup.add(foregripAnchor);

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return {
    root,
    muzzleTip,
    gripAnchor,
    foregripAnchor,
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
        // Bolt-action handle rotates upward during initial lift then retracts cleanly
        boltGroup.rotation.z = Math.min(1, a * 2.5) * boltRotOnCycle;
      }
    },
    setMagDrop(amount: number) {
      if (parts.magazine && def.silhouette.magStyle !== 'tube') {
        parts.magazine.group.position.y =
          parts.magazine.basePos.y - Math.max(0, Math.min(1, amount)) * 0.14;
      }
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
