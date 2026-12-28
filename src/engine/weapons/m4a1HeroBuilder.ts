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
import { computeM4A1LayoutAnchors, M4A1_EXTERIOR_SPEC } from './m4a1Spec';
import { buildActiveSightMeta } from './sightAlignment';
import {
  buildCurvedMagazineShape,
  computeCurvedMagazineFloorplate,
  computeSafeMagazineRib,
  CurvedMagazineParams,
  evaluateCurvedMagazineProfile,
} from './curvedMagazineProfile';
import type { BuiltWeaponRig } from './weaponBuilder';

/**
 * Helper: Extrudes a 2D shape defined in the (Z, Y) side-profile plane into 3D
 * centered along the X axis (weapon local frame: +Z forward, +Y up, +X left, -X right).
 *
 * Input shape coordinates: x = Z (forward), y = Y (up).
 */
function extrudeSideProfile(
  shape: THREE.Shape,
  widthX: number,
  bevelThickness = 0.0018,
  bevelSize = 0.0015,
  bevelSegments = 2
): THREE.BufferGeometry {
  const depth = Math.max(0.001, widthX - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 10,
  });
  // ExtrudeGeometry extrudes along +Z with shape in (X, Y).
  // Center Z depth to [-widthX/2, +widthX/2], then rotateY(-PI/2) so:
  // shape.x -> +Z (forward), shape.y -> +Y (up), extrusion depth -> -X..+X (centered on X=0).
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: Builds a LatheGeometry aligned along the weapon +Z axis (from zStart to zEnd).
 * Profile points are [radius, zCoordinate].
 */
function latheAlongZ(points: Array<[number, number]>, segments = 20): THREE.BufferGeometry {
  const vecs = points.map(([r, z]) => new THREE.Vector2(Math.max(0.0005, r), z));
  const geo = new THREE.LatheGeometry(vecs, segments);
  // Lathe revolves around +Y; rotateX(+PI/2) maps +Y -> +Z.
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an InstancedMesh of MIL-STD-1913 Picatinny rail lugs along a Z span
 * on any of the four cardinal clock positions (12, 3, 6, 9 o'clock).
 */
function buildPicatinnyTeethInstances(
  spans: Array<{
    zStart: number;
    zEnd: number;
    offsetX: number;
    offsetY: number;
    clock: 12 | 3 | 6 | 9;
  }>,
  material: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.InstancedMesh {
  const pitch = M4A1_EXTERIOR_SPEC.picatinnySlotPitchM; // 10.0 mm
  const lugLenZ = pitch - M4A1_EXTERIOR_SPEC.picatinnySlotWidthM; // ~4.77 mm
  const lugW = M4A1_EXTERIOR_SPEC.picatinnyRailWidthM; // 21.2 mm
  const lugH = 0.0042;

  const transforms: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const s of spans) {
    const count = Math.max(1, Math.floor((s.zEnd - s.zStart) / pitch));
    for (let i = 0; i < count; i++) {
      const z = s.zStart + (i + 0.5) * pitch;
      dummy.position.set(s.offsetX, s.offsetY, z);
      dummy.rotation.set(0, 0, 0);
      if (s.clock === 3) dummy.rotation.z = -Math.PI / 2;
      else if (s.clock === 9) dummy.rotation.z = Math.PI / 2;
      else if (s.clock === 6) dummy.rotation.z = Math.PI;
      dummy.updateMatrix();
      transforms.push(dummy.matrix.clone());
    }
  }

  const lugGeo = trackGeo(new THREE.BoxGeometry(lugW, lugH, lugLenZ));
  const inst = new THREE.InstancedMesh(lugGeo, material, transforms.length);
  transforms.forEach((m, idx) => inst.setMatrixAt(idx, m));
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

/**
 * Hero-Quality Exterior 3D M4A1 Carbine Builder
 *
 * Strictly exterior visual model faithful to verified Colt M4A1 / KAC M4 RAS proportions
 * (US Army TM 9-1005-319-10, Colt Defense, KAC M4 RAS, MIL-STD-1913) and the uploaded
 * Colt M4A1 reference photography. Preserves full Gunsmith Studio modularity,
 * explode view, bolt/charging-handle animation, magazine drop, and weathering/finishes.
 */
export function buildHeroM4A1(
  rawConfig: WeaponConfiguration,
  qualityTier: TextureQualityTier = 'medium'
): BuiltWeaponRig {
  const { sanitized: config } = validateWeaponConfiguration(rawConfig);
  const def = getWeaponById(config.weaponId);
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
  const trackTexBundle = (b: { albedoMap: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }) => {
    texs.push(b.albedoMap, b.normalMap, b.roughnessMap);
    return b;
  };

  const w = config.weathering;

  // --- PBR Materials (Type-III Hard-Coat Anodized Aluminum, Parkerized Steel, Stippled Polymer, Dry-Film STANAG Grey) ---
  const anodizedBundle = trackTexBundle(
    createWeaponPbrTextures(finish.primaryHex, 'anodized_metal', w, qualityTier)
  );
  const steelBundle = trackTexBundle(
    createWeaponPbrTextures(0x23272c, 'parkerized_steel', w, qualityTier)
  );
  const polymerBundle = trackTexBundle(
    createWeaponPbrTextures(finish.secondaryHex, 'polymer_stipple', w, qualityTier)
  );
  const rubberBundle = trackTexBundle(
    createWeaponPbrTextures(0x1e2022, 'rubber_ribbed', w * 0.7, qualityTier)
  );
  // Classic dry-film grey aluminum STANAG mag finish (matches Colt M4A1 reference photo)
  const stanagGreyHex =
    config.finish === 'flat_dark_earth' || config.finish === 'coyote_tan' ? 0x8f826a : 0x6c7278;
  const stanagBundle = trackTexBundle(
    createWeaponPbrTextures(stanagGreyHex, 'anodized_metal', Math.max(0.22, w), qualityTier)
  );

  const receiverMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: anodizedBundle.albedoMap,
      normalMap: anodizedBundle.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: anodizedBundle.roughnessMap,
      metalness: Math.max(0.45, finish.metalness - w * 0.12),
      roughness: Math.min(0.68, finish.roughness + 0.08 + w * 0.16),
    })
  );

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: steelBundle.albedoMap,
      normalMap: steelBundle.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: steelBundle.roughnessMap,
      metalness: 0.84,
      roughness: Math.min(0.62, 0.36 + w * 0.16),
    })
  );

  const brightSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8d9399,
      metalness: 0.9,
      roughness: 0.28,
    })
  );

  const polymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: polymerBundle.albedoMap,
      normalMap: polymerBundle.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: polymerBundle.roughnessMap,
      metalness: 0.08,
      roughness: 0.72,
    })
  );

  const smoothPolymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: finish.secondaryHex,
      roughnessMap: polymerBundle.roughnessMap,
      metalness: 0.1,
      roughness: 0.64,
    })
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rubberBundle.albedoMap,
      normalMap: rubberBundle.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: rubberBundle.roughnessMap,
      metalness: 0.04,
      roughness: 0.84,
    })
  );

  const stanagMagMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: stanagBundle.albedoMap,
      normalMap: stanagBundle.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: stanagBundle.roughnessMap,
      metalness: 0.72,
      roughness: 0.46,
    })
  );

  const darkRecessMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0d0f11,
      metalness: 0.35,
      roughness: 0.85,
    })
  );

  const opticGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b7492,
      emissive: 0x061b26,
      emissiveIntensity: 0.16,
      metalness: 0.08,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const opticHousingMat = receiverMat.clone();
  opticHousingMat.side = THREE.DoubleSide;
  trackMat(opticHousingMat);

  const redDotMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xff3b28 })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb99442,
      metalness: 0.88,
      roughness: 0.28,
    })
  );

  // --- Resolve Attachments & Exact Layout Anchors ---
  const barrelAtt = config.attachments.barrel ? ATTACHMENTS[config.attachments.barrel] : undefined;
  const muzzleAtt = config.attachments.muzzle ? ATTACHMENTS[config.attachments.muzzle] : undefined;
  const hgAtt = config.attachments.handguard ? ATTACHMENTS[config.attachments.handguard] : undefined;
  const opticAtt = config.attachments.optic ? ATTACHMENTS[config.attachments.optic] : undefined;
  const ubAtt = config.attachments.underbarrel ? ATTACHMENTS[config.attachments.underbarrel] : undefined;
  const gripAtt = config.attachments.grip ? ATTACHMENTS[config.attachments.grip] : undefined;
  const magAtt = config.attachments.magazine ? ATTACHMENTS[config.attachments.magazine] : undefined;
  const stockAtt = config.attachments.stock ? ATTACHMENTS[config.attachments.stock] : undefined;

  const stockCollapsed = stockAtt?.visualStyle === 'collapsed';
  const muzzleLenM =
    !muzzleAtt || muzzleAtt.visualStyle === 'none'
      ? 0.012
      : muzzleAtt.visualStyle === 'flash_hider'
        ? M4A1_EXTERIOR_SPEC.a2FlashHiderLengthM
        : Math.max(0.045, muzzleAtt.lengthDelta ?? 0.0445);

  const anchors = computeM4A1LayoutAnchors(
    barrelAtt?.lengthDelta ?? 0,
    stockCollapsed,
    muzzleLenM
  );

  const boreY = 0.044;
  const topRailBaseY = 0.073;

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

  // =========================================================================
  // 1. FORGED UPPER & LOWER RECEIVER + CONTROLS
  // =========================================================================
  const receiverGroup = registerPart('receiver', new THREE.Vector3(0, 0, 0));
  const boltGroup = new THREE.Group();
  boltGroup.name = 'ChargingHandleAndBoltCarrier';
  receiverGroup.add(boltGroup);

  // 1A. Sculpted Upper Receiver (extruded forged profile)
  const upperShape = new THREE.Shape();
  upperShape.moveTo(anchors.receiverRearZ, 0.024);
  upperShape.lineTo(anchors.receiverFrontZ, 0.024);
  upperShape.lineTo(anchors.receiverFrontZ + 0.005, 0.036);
  upperShape.lineTo(anchors.receiverFrontZ + 0.005, 0.056);
  upperShape.lineTo(anchors.receiverFrontZ - 0.004, 0.068);
  upperShape.lineTo(anchors.receiverRearZ + 0.006, 0.068);
  upperShape.lineTo(anchors.receiverRearZ - 0.003, 0.056);
  upperShape.lineTo(anchors.receiverRearZ - 0.003, 0.032);
  upperShape.closePath();

  const upperMesh = new THREE.Mesh(
    trackGeo(extrudeSideProfile(upperShape, M4A1_EXTERIOR_SPEC.receiverWidthM, 0.0022, 0.0018, 2)),
    receiverMat
  );
  receiverGroup.add(upperMesh);

  // Upper receiver top Picatinny rail spine + individual MIL-STD-1913 teeth
  const upperRailBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.0216, 0.007, M4A1_EXTERIOR_SPEC.receiverLengthM - 0.008)),
    steelMat
  );
  upperRailBase.position.set(0, 0.0705, (anchors.receiverRearZ + anchors.receiverFrontZ) * 0.5);
  receiverGroup.add(upperRailBase);

  const upperRailTeeth = buildPicatinnyTeethInstances(
    [
      {
        zStart: anchors.receiverRearZ + 0.008,
        zEnd: anchors.receiverFrontZ - 0.006,
        offsetX: 0,
        offsetY: topRailBaseY + 0.0024,
        clock: 12,
      },
    ],
    steelMat,
    trackGeo
  );
  receiverGroup.add(upperRailTeeth);

  // Right-side (-X) forged brass deflector wedge
  const deflectorShape = new THREE.Shape();
  deflectorShape.moveTo(-0.044, 0.036);
  deflectorShape.lineTo(-0.022, 0.036);
  deflectorShape.lineTo(-0.017, 0.056);
  deflectorShape.lineTo(-0.038, 0.059);
  deflectorShape.closePath();
  const brassDeflector = new THREE.Mesh(
    trackGeo(extrudeSideProfile(deflectorShape, 0.014, 0.0014, 0.0012, 2)),
    receiverMat
  );
  brassDeflector.position.set(-0.022, 0, 0);
  receiverGroup.add(brassDeflector);

  // Right-side (-X) cylindrical Forward Assist housing + plunger
  const faHousing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0085, 0.0095, 0.042, 12)).rotateX(Math.PI / 2),
    receiverMat
  );
  faHousing.position.set(-0.022, 0.041, -0.058);
  faHousing.rotation.y = 0.24;
  const faPlunger = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0095, 0.0075, 0.014, 12)).rotateX(Math.PI / 2),
    steelMat
  );
  faPlunger.position.set(-0.027, 0.041, -0.08);
  faPlunger.rotation.y = 0.24;
  receiverGroup.add(faHousing, faPlunger);

  // Right-side (-X) recessed Ejection Port + exposed Bolt Carrier + Hinged Dust Cover
  const ejectionPortRecess = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.004, 0.017, 0.068)),
    darkRecessMat
  );
  ejectionPortRecess.position.set(-0.0175, 0.046, 0.026);
  receiverGroup.add(ejectionPortRecess);

  const exposedBoltCarrier = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.062, 10)).rotateX(Math.PI / 2),
    brightSteelMat
  );
  exposedBoltCarrier.position.set(-0.013, 0.046, 0.026);
  boltGroup.add(exposedBoltCarrier);

  const dustCoverPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.0025, 0.016, 0.072)),
    steelMat
  );
  // Slightly hinged open downward for iconic tactical detail
  dustCoverPlate.position.set(-0.021, 0.029, 0.026);
  dustCoverPlate.rotation.z = 0.28;
  const dustCoverPin = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.002, 0.002, 0.076, 8)).rotateX(Math.PI / 2),
    steelMat
  );
  dustCoverPin.position.set(-0.019, 0.036, 0.026);
  receiverGroup.add(dustCoverPlate, dustCoverPin);

  // T-Shaped Charging Handle (slides back with boltGroup on setBoltCycle)
  const chStem = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.014, 0.008, 0.026)),
    steelMat
  );
  chStem.position.set(0, 0.061, anchors.receiverRearZ - 0.009);
  const chCrossbar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.046, 0.009, 0.011)),
    steelMat
  );
  chCrossbar.position.set(0, 0.061, anchors.receiverRearZ - 0.02);
  const chLatch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.012, 0.011, 0.014)),
    steelMat
  );
  chLatch.position.set(0.024, 0.061, anchors.receiverRearZ - 0.018);
  boltGroup.add(chStem, chCrossbar, chLatch);

  // 1B. Sculpted Forged Lower Receiver (magwell, buffer tower, trigger bay)
  const lowerShape = new THREE.Shape();
  // Rear buffer tower
  lowerShape.moveTo(anchors.receiverRearZ - 0.004, 0.026);
  lowerShape.lineTo(anchors.receiverRearZ - 0.004, 0.056);
  lowerShape.lineTo(anchors.receiverRearZ + 0.014, 0.056);
  lowerShape.lineTo(anchors.receiverRearZ + 0.022, 0.026);
  // Top mating edge along receiver seam
  lowerShape.lineTo(anchors.receiverFrontZ - 0.002, 0.026);
  // Front pivot lug + angled magwell nose
  lowerShape.lineTo(anchors.receiverFrontZ + 0.003, 0.012);
  lowerShape.lineTo(anchors.receiverFrontZ - 0.006, -0.028);
  // Flared magwell bottom lip
  lowerShape.lineTo(0.028, -0.032);
  lowerShape.lineTo(0.024, -0.014);
  // Trigger bay recess roof
  lowerShape.lineTo(-0.044, -0.014);
  // Rear grip tang
  lowerShape.lineTo(-0.062, -0.024);
  lowerShape.lineTo(anchors.receiverRearZ + 0.004, 0.004);
  lowerShape.closePath();

  const lowerMesh = new THREE.Mesh(
    trackGeo(extrudeSideProfile(lowerShape, M4A1_EXTERIOR_SPEC.receiverWidthM * 0.94, 0.002, 0.0016, 2)),
    receiverMat
  );
  receiverGroup.add(lowerMesh);

  // Magwell subtle flare rim & side reinforcement fence ribs
  const magwellRim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(M4A1_EXTERIOR_SPEC.receiverWidthM * 1.04, 0.008, 0.072)),
    receiverMat
  );
  magwellRim.position.set(0, -0.027, 0.062);
  receiverGroup.add(magwellRim);

  // Trigger guard bow + curved trigger
  const guardBottom = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.014, 0.0045, 0.062)),
    steelMat
  );
  guardBottom.position.set(0, -0.042, -0.01);
  const guardFront = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.014, 0.024, 0.006)),
    steelMat
  );
  guardFront.position.set(0, -0.032, 0.021);
  guardFront.rotation.x = 0.2;
  const guardRear = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.014, 0.022, 0.006)),
    steelMat
  );
  guardRear.position.set(0, -0.032, -0.041);
  guardRear.rotation.x = -0.25;

  const triggerShape = new THREE.Shape();
  triggerShape.moveTo(0.002, 0.0);
  triggerShape.quadraticCurveTo(-0.006, -0.014, 0.004, -0.025);
  triggerShape.lineTo(-0.001, -0.026);
  triggerShape.quadraticCurveTo(-0.012, -0.014, -0.004, 0.0);
  triggerShape.closePath();
  const triggerMesh = new THREE.Mesh(
    trackGeo(extrudeSideProfile(triggerShape, 0.0065, 0.0007, 0.0006, 1)),
    steelMat
  );
  triggerMesh.position.set(0, -0.012, -0.011);
  receiverGroup.add(guardBottom, guardFront, guardRear, triggerMesh);

  // Left-side (+X) Bolt Catch ("ping-pong" paddle) & Fire Selector Lever
  const boltCatchPaddle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.0055, 0.022, 0.011)),
    steelMat
  );
  boltCatchPaddle.position.set(0.0195, 0.016, 0.022);
  receiverGroup.add(boltCatchPaddle);

  const selectorDrum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0065, 0.0065, 0.038, 10)).rotateZ(Math.PI / 2),
    steelMat
  );
  selectorDrum.position.set(0.001, 0.003, -0.044);
  const selectorLever = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.005, 0.0065, 0.022)),
    steelMat
  );
  selectorLever.position.set(0.021, 0.003, -0.036);
  receiverGroup.add(selectorDrum, selectorLever);

  // Right-side (-X) Magazine Release Button + Fence
  const magReleaseBtn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.005, 10)).rotateZ(Math.PI / 2),
    steelMat
  );
  magReleaseBtn.scale.set(1, 0.72, 1.35);
  magReleaseBtn.position.set(-0.0195, 0.004, 0.026);
  const magCatchFence = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.003, 0.012, 0.038)),
    receiverMat
  );
  magCatchFence.position.set(-0.0185, 0.004, 0.026);
  receiverGroup.add(magReleaseBtn, magCatchFence);

  // Pivot pin & takedown pin heads (both sides)
  for (const pinZ of [anchors.receiverFrontZ - 0.009, anchors.receiverRearZ + 0.016]) {
    const pin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0042, 0.0042, M4A1_EXTERIOR_SPEC.receiverWidthM + 0.004, 10)).rotateZ(Math.PI / 2),
      steelMat
    );
    pin.position.set(0, 0.022, pinZ);
    receiverGroup.add(pin);
  }

  // =========================================================================
  // 2. 14.5" M4 STEPPED BARREL & TRIANGULAR A2 FRONT SIGHT POST (FSP)
  // =========================================================================
  const barrelGroup = registerPart('barrel', new THREE.Vector3(0, 0, 0.14));
  const isHeavyBarrel = barrelAtt?.visualStyle === 'heavy_barrel';
  const rBase = isHeavyBarrel ? 0.0112 : 0.0096;
  const b0 = anchors.barrelStartZ;
  const bFsp = anchors.fspZ;
  const bEnd = anchors.barrelMuzzleZ;
  const stepZ1 = bFsp + (bEnd - bFsp) * 0.42;
  const stepZ2 = stepZ1 + 0.026;

  // Authentic M4 stepped exterior profile with M203 notch forward of FSP
  const barrelProfile: Array<[number, number]> = [
    [rBase * 1.38, b0],
    [rBase * 1.25, b0 + 0.055],
    [rBase * 0.92, b0 + 0.068],
    [rBase * 0.92, bFsp - 0.018],
    [rBase * 1.06, bFsp - 0.012],
    [rBase * 1.06, bFsp + 0.028],
    [rBase * 0.96, bFsp + 0.032],
    [rBase * 0.96, stepZ1],
    [rBase * 0.78, stepZ1 + 0.003], // M203 notch step-down
    [rBase * 0.78, stepZ2],
    [rBase * 0.96, stepZ2 + 0.003], // M203 notch step-up
    [rBase * 0.96, bEnd - 0.008],
    [rBase * 0.82, bEnd],
  ];
  const barrelMesh = new THREE.Mesh(trackGeo(latheAlongZ(barrelProfile, 18)), steelMat);
  barrelMesh.position.set(0, boreY, 0);
  barrelGroup.add(barrelMesh);

  // Dark muzzle bore cavity
  const boreHole = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.0032, 10)),
    darkRecessMat
  );
  boreHole.position.set(0, boreY, bEnd + 0.0008);
  barrelGroup.add(boreHole);

  // Stainless exterior gas tube running from FSP back into upper receiver
  const gasTubeLen = Math.max(0.12, bFsp - anchors.receiverFrontZ);
  const gasTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0024, 0.0024, gasTubeLen, 8)).rotateX(Math.PI / 2),
    brightSteelMat
  );
  gasTube.position.set(0, boreY + 0.0185, anchors.receiverFrontZ + gasTubeLen * 0.5);
  barrelGroup.add(gasTube);

  // Triangular A2 Front Sight Post (FSP) Tower (iconic Colt M4A1 silhouette!)
  const isMlok = hgAtt?.visualStyle === 'mlok';
  if (!isMlok) {
    const fspGroup = new THREE.Group();
    fspGroup.position.set(0, boreY, bFsp);

    // Lower collar wrapping barrel with twin taper-pin bosses
    const fspCollar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0135, 0.0135, 0.044, 14)).rotateX(Math.PI / 2),
      steelMat
    );
    fspCollar.position.set(0, 0, 0.008);
    fspGroup.add(fspCollar);

    // Sculpted A-frame triangle tower with authentic triangular lightening window!
    const fspShape = new THREE.Shape();
    fspShape.moveTo(-0.012, 0.01);
    fspShape.lineTo(0.032, 0.01);
    fspShape.lineTo(0.015, 0.064);
    fspShape.lineTo(-0.002, 0.064);
    fspShape.closePath();

    const fspHole = new THREE.Path();
    fspHole.moveTo(-0.002, 0.02);
    fspHole.lineTo(0.02, 0.02);
    fspHole.lineTo(0.008, 0.05);
    fspHole.closePath();
    fspShape.holes.push(fspHole);

    const fspTower = new THREE.Mesh(
      trackGeo(extrudeSideProfile(fspShape, 0.014, 0.0012, 0.001, 1)),
      steelMat
    );
    fspGroup.add(fspTower);

    // Twin protective front sight ears + center vertical front sight post
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0032, 0.017, 0.015)),
        steelMat
      );
      ear.position.set(side * 0.0072, 0.071, 0.0065);
      fspGroup.add(ear);
    }
    const sightPostPin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0014, 0.0016, 0.013, 8)),
      steelMat
    );
    sightPostPin.position.set(0, 0.069, 0.0065);
    fspGroup.add(sightPostPin);

    // Underside Bayonet Lug + Hanging Front Sling Swivel (visible in Colt photo!)
    const bayonetLug = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.011, 0.014, 0.018)),
      steelMat
    );
    bayonetLug.position.set(0, -0.017, 0.02);
    const slingSwivel = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.011, 0.0022, 8, 16)),
      steelMat
    );
    slingSwivel.rotation.y = Math.PI / 2;
    slingSwivel.position.set(0, -0.025, 0.002);
    fspGroup.add(bayonetLug, slingSwivel);

    barrelGroup.add(fspGroup);
  } else {
    // Low-profile gas block under M-LOK free-float handguard
    const lowGasBlock = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.02, 0.028, 0.028)),
      steelMat
    );
    lowGasBlock.position.set(0, boreY + 0.004, bFsp);
    barrelGroup.add(lowGasBlock);
  }

  // =========================================================================
  // 3. MUZZLE DEVICE (A2 Birdcage Flash Hider / Brake / Suppressor)
  // =========================================================================
  const muzzleGroup = registerPart('muzzle', new THREE.Vector3(0, 0, 0.24));
  const mzStyle = muzzleAtt?.visualStyle ?? 'flash_hider';

  if (mzStyle === 'flash_hider') {
    // Authentic stepped A2 birdcage flash hider + crush washer + 5 vent ports
    const a2Pts: Array<[number, number]> = [
      [0.0098, 0.0],
      [0.0114, 0.004], // crush washer
      [0.0108, 0.006],
      [0.0108, 0.015], // wrench flats collar
      [0.0096, 0.017], // grenade ring groove
      [0.0112, 0.020],
      [0.0112, muzzleLenM - 0.003],
      [0.0098, muzzleLenM],
    ];
    const a2Mesh = new THREE.Mesh(trackGeo(latheAlongZ(a2Pts, 16)), steelMat);
    a2Mesh.position.set(0, boreY, bEnd);
    muzzleGroup.add(a2Mesh);

    // 5 dark machined flash-suppressor slots around upper hemisphere
    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI * 0.42 + (i / 4) * Math.PI * 0.84;
      const slot = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0034, 0.0045, 0.017)),
        darkRecessMat
      );
      slot.position.set(
        Math.sin(ang) * 0.0102,
        boreY + Math.cos(ang) * 0.0102,
        bEnd + 0.031
      );
      slot.rotation.z = -ang;
      muzzleGroup.add(slot);
    }
    const tipBore = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0045, 10)), darkRecessMat);
    tipBore.position.set(0, boreY, bEnd + muzzleLenM + 0.0006);
    muzzleGroup.add(tipBore);
  } else if (mzStyle.startsWith('suppressor')) {
    const supPts: Array<[number, number]> = [
      [0.013, 0.0],
      [0.0195, 0.012],
      [0.0215, 0.016],
      [0.0215, 0.034], // QD locking collar
      [0.0195, 0.037],
      [0.0195, muzzleLenM - 0.008],
      [0.0175, muzzleLenM],
    ];
    const supBody = new THREE.Mesh(trackGeo(latheAlongZ(supPts, 22)), steelMat);
    supBody.position.set(0, boreY, bEnd);
    muzzleGroup.add(supBody);

    // Subtle circumferential weld/baffle ribs
    for (let k = 0; k < 4; k++) {
      const ring = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.0198, 0.0011, 6, 20)),
        receiverMat
      );
      ring.position.set(0, boreY, bEnd + 0.055 + k * ((muzzleLenM - 0.075) / 3));
      muzzleGroup.add(ring);
    }
    const supBore = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0048, 12)), darkRecessMat);
    supBore.position.set(0, boreY, bEnd + muzzleLenM + 0.0008);
    muzzleGroup.add(supBore);
  } else if (mzStyle === 'brake') {
    const brakeBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.024, 0.022, muzzleLenM)),
      steelMat
    );
    brakeBody.position.set(0, boreY, bEnd + muzzleLenM * 0.5);
    muzzleGroup.add(brakeBody);
    for (const cz of [0.018, 0.036]) {
      const port = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0252, 0.011, 0.01)),
        darkRecessMat
      );
      port.position.set(0, boreY, bEnd + cz);
      muzzleGroup.add(port);
    }
  }

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, boreY, anchors.muzzleEndZ + 0.015);
  muzzleGroup.add(muzzleTip);

  // =========================================================================
  // 4. DELTA RING & KAC M4 RAS 6.25" QUAD-RAIL / M-LOK / POLYMER HANDGUARD
  // =========================================================================
  const hgGroup = registerPart('handguard', new THREE.Vector3(0, 0.08, 0.1));
  const hgStyle = hgAtt?.visualStyle ?? 'quad_rail';

  if (hgStyle === 'mlok') {
    // Free-float slim octagonal M-LOK rail extending past gas block
    const mlokLen = M4A1_EXTERIOR_SPEC.handguardLengthM + 0.095;
    const mlokStartZ = anchors.receiverFrontZ + 0.004;
    const mlokTube = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.023, 0.023, mlokLen, 8)).rotateX(Math.PI / 2),
      receiverMat
    );
    mlokTube.rotation.z = Math.PI / 8;
    mlokTube.position.set(0, boreY, mlokStartZ + mlokLen * 0.5);
    hgGroup.add(mlokTube);

    const mlokTopBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0216, 0.007, mlokLen)),
      steelMat
    );
    mlokTopBase.position.set(0, 0.0705, mlokStartZ + mlokLen * 0.5);
    hgGroup.add(mlokTopBase);

    const mlokTeeth = buildPicatinnyTeethInstances(
      [
        {
          zStart: mlokStartZ + 0.004,
          zEnd: mlokStartZ + mlokLen - 0.004,
          offsetX: 0,
          offsetY: topRailBaseY + 0.0024,
          clock: 12,
        },
      ],
      steelMat,
      trackGeo
    );
    hgGroup.add(mlokTeeth);

    // M-LOK oblong vent slots along left/right sides
    for (let i = 0; i < 5; i++) {
      const sz = mlokStartZ + 0.028 + i * 0.044;
      for (const side of [-1, 1]) {
        const slot = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.004, 0.0085, 0.028)),
          darkRecessMat
        );
        slot.position.set(side * 0.0215, boreY, sz);
        hgGroup.add(slot);
      }
    }
  } else {
    // Tapered M4 Delta Ring + front handguard retaining cap
    const deltaPts: Array<[number, number]> = [
      [0.0255, anchors.receiverFrontZ + 0.001],
      [0.0255, anchors.receiverFrontZ + 0.006],
      [0.0228, anchors.handguardStartZ],
    ];
    const deltaRing = new THREE.Mesh(trackGeo(latheAlongZ(deltaPts, 20)), steelMat);
    deltaRing.position.set(0, boreY, 0);
    const frontCap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0245, 0.0245, 0.006, 20)).rotateX(Math.PI / 2),
      steelMat
    );
    frontCap.position.set(0, boreY, anchors.handguardEndZ + 0.003);
    hgGroup.add(deltaRing, frontCap);

    const hgLen = M4A1_EXTERIOR_SPEC.handguardLengthM; // 158.8 mm (6.25 in)
    const hgCenterZ = (anchors.handguardStartZ + anchors.handguardEndZ) * 0.5;

    if (hgStyle === 'quad_rail') {
      // KAC M4 RAS Ventilated Inner Aluminum Body
      const innerTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0215, 0.0215, hgLen, 16)).rotateX(Math.PI / 2),
        receiverMat
      );
      innerTube.position.set(0, boreY, hgCenterZ);
      hgGroup.add(innerTube);

      // Four-sided Picatinny rail spines (12, 3, 6, 9 o'clock)
      const topRail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0214, 0.008, hgLen)),
        steelMat
      );
      topRail.position.set(0, 0.0695, hgCenterZ);
      const botRail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0214, 0.008, hgLen)),
        steelMat
      );
      botRail.position.set(0, boreY - 0.0255, hgCenterZ);
      hgGroup.add(topRail, botRail);

      // Batched Picatinny teeth on top & bottom rails (plus exposed ends of 3 & 9 o'clock)
      const quadTeeth = buildPicatinnyTeethInstances(
        [
          {
            zStart: anchors.handguardStartZ + 0.003,
            zEnd: anchors.handguardEndZ - 0.003,
            offsetX: 0,
            offsetY: topRailBaseY + 0.0024,
            clock: 12,
          },
          {
            zStart: anchors.handguardStartZ + 0.004,
            zEnd: anchors.handguardEndZ - 0.004,
            offsetX: 0,
            offsetY: boreY - 0.0298,
            clock: 6,
          },
          {
            zStart: anchors.handguardStartZ + 0.004,
            zEnd: anchors.handguardEndZ - 0.004,
            offsetX: 0.025,
            offsetY: boreY,
            clock: 3,
          },
          {
            zStart: anchors.handguardStartZ + 0.004,
            zEnd: anchors.handguardEndZ - 0.004,
            offsetX: -0.025,
            offsetY: boreY,
            clock: 9,
          },
        ],
        steelMat,
        trackGeo
      );
      hgGroup.add(quadTeeth);

      // Iconic Ribbed KAC Polymer Rail Panel Covers on Left (+X) & Right (-X) sides!
      // Matches the ribbed dark-polymer side profile of the Colt M4A1 photo!
      const panelLen = hgLen * 0.84;
      for (const side of [-1, 1]) {
        const panelCore = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.0085, 0.029, panelLen)),
          smoothPolymerMat
        );
        panelCore.position.set(side * 0.0245, boreY, hgCenterZ);
        hgGroup.add(panelCore);

        // 11 vertical molded traction ribs along each KAC rail panel
        const ribCount = 11;
        for (let r = 0; r < ribCount; r++) {
          const rz = hgCenterZ - panelLen * 0.44 + (r / (ribCount - 1)) * (panelLen * 0.88);
          const rib = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.0042, 0.0315, 0.0062)),
            polymerMat
          );
          rib.position.set(side * 0.0278, boreY, rz);
          hgGroup.add(rib);
        }
      }
    } else {
      // Classic M4 Ribbed Oval Polymer Clamshell Handguard
      const shell = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0245, 0.027, hgLen, 18)).rotateX(Math.PI / 2),
        smoothPolymerMat
      );
      shell.scale.set(0.94, 1.08, 1);
      shell.position.set(0, boreY, hgCenterZ);
      hgGroup.add(shell);

      for (let r = 0; r < 10; r++) {
        const rz = anchors.handguardStartZ + 0.014 + r * ((hgLen - 0.028) / 9);
        const rib = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.0256, 0.0022, 6, 18)),
          polymerMat
        );
        rib.scale.set(0.94, 1.08, 1);
        rib.position.set(0, boreY, rz);
        hgGroup.add(rib);
      }
    }
  }

  // =========================================================================
  // 5. UNDERBARREL ACCESSORY (KAC Vertical Broomhandle Grip / AFG / PEQ / Light)
  // =========================================================================
  const ubGroup = registerPart('underbarrel', new THREE.Vector3(0, -0.12, 0.08));
  const ubStyle = ubAtt?.visualStyle ?? 'none';
  const ubMountZ = anchors.handguardStartZ + M4A1_EXTERIOR_SPEC.handguardLengthM * 0.56;
  const ubRailBottomY = boreY - 0.0305;

  if (ubStyle === 'vertical_grip') {
    // Authentic KAC Ribbed Vertical Broomhandle Foregrip (matches Colt photo!)
    const clamp = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.027, 0.013, 0.044)),
      smoothPolymerMat
    );
    clamp.position.set(0, ubRailBottomY - 0.005, ubMountZ);
    const clampBolt = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0038, 0.0038, 0.032, 8)).rotateZ(Math.PI / 2),
      steelMat
    );
    clampBolt.position.set(0, ubRailBottomY - 0.005, ubMountZ + 0.008);

    const gripH = M4A1_EXTERIOR_SPEC.kacVerticalGripLengthM; // 112 mm
    const gripProfile: Array<[number, number]> = [
      [0.0155, 0.0],
      [0.016, -0.012],
      [0.0145, -0.016],
      [0.0145, -gripH * 0.54],
      // Concentric bottom grip grooves
      [0.0158, -gripH * 0.57],
      [0.0136, -gripH * 0.62],
      [0.0158, -gripH * 0.67],
      [0.0136, -gripH * 0.72],
      [0.0158, -gripH * 0.77],
      [0.0136, -gripH * 0.82],
      [0.0158, -gripH * 0.87],
      // Locking knob cap at base
      [0.0122, -gripH * 0.90],
      [0.0135, -gripH * 0.96],
      [0.0115, -gripH],
    ];
    const gripVecs = gripProfile.map(([r, y]) => new THREE.Vector2(r, y));
    const gripGeo = trackGeo(new THREE.LatheGeometry(gripVecs, 18));
    const gripMesh = new THREE.Mesh(gripGeo, polymerMat);
    gripMesh.position.set(0, ubRailBottomY - 0.01, ubMountZ);
    ubGroup.add(clamp, clampBolt, gripMesh);
  } else if (ubStyle === 'angled_grip') {
    const afgShape = new THREE.Shape();
    afgShape.moveTo(-0.056, 0.0);
    afgShape.lineTo(0.056, 0.0);
    afgShape.lineTo(0.048, -0.014);
    afgShape.lineTo(0.016, -0.04);
    afgShape.lineTo(-0.042, -0.022);
    afgShape.closePath();
    const afgMesh = new THREE.Mesh(
      trackGeo(extrudeSideProfile(afgShape, 0.032, 0.0022, 0.002, 2)),
      polymerMat
    );
    afgMesh.position.set(0, ubRailBottomY, ubMountZ);
    ubGroup.add(afgMesh);
  } else if (ubStyle === 'laser') {
    // Top-rail mounted PEQ-15 dual laser module
    const peqBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.058, 0.026, 0.092)),
      smoothPolymerMat
    );
    peqBody.position.set(0, topRailBaseY + 0.017, anchors.handguardEndZ - 0.048);
    const emitterL = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.016, 10)).rotateX(Math.PI / 2),
      steelMat
    );
    emitterL.position.set(0.015, topRailBaseY + 0.016, anchors.handguardEndZ);
    const emitterR = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0075, 0.0075, 0.016, 10)).rotateX(Math.PI / 2),
      steelMat
    );
    emitterR.position.set(-0.014, topRailBaseY + 0.016, anchors.handguardEndZ);
    ubGroup.add(peqBody, emitterL, emitterR);
  } else if (ubStyle === 'light') {
    // Right-side (-X) offset Scout tactical weapon light
    const lightBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.012, 0.011, 0.095, 14)).rotateX(Math.PI / 2),
      steelMat
    );
    lightBody.position.set(-0.038, boreY + 0.008, anchors.handguardEndZ - 0.032);
    const bezel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0155, 0.013, 0.024, 14)).rotateX(Math.PI / 2),
      steelMat
    );
    bezel.position.set(-0.038, boreY + 0.008, anchors.handguardEndZ + 0.022);
    const lens = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.0125, 12)),
      opticGlassMat
    );
    lens.position.set(-0.038, boreY + 0.008, anchors.handguardEndZ + 0.0345);
    ubGroup.add(lightBody, bezel, lens);
  } else if (ubStyle === 'bipod') {
    const mount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.018, 0.044)), steelMat);
    mount.position.set(0, ubRailBottomY - 0.008, anchors.handguardEndZ - 0.028);
    ubGroup.add(mount);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006, 0.005, 0.19, 10)), steelMat);
      leg.position.set(side * 0.036, ubRailBottomY - 0.088, anchors.handguardEndZ - 0.01);
      leg.rotation.z = side * 0.24;
      leg.rotation.x = 0.14;
      const foot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0085, 0.0095, 0.018, 10)), rubberMat);
      foot.position.set(side * 0.058, ubRailBottomY - 0.175, anchors.handguardEndZ + 0.004);
      ubGroup.add(leg, foot);
    }
  }

  // =========================================================================
  // 6. CURVED 30-ROUND STANAG ALUMINUM MAGAZINE (or PMAG / Extended)
  // =========================================================================
  const magGroup = registerPart('magazine', new THREE.Vector3(0, -0.18, 0.04));
  const magStyle = magAtt?.visualStyle ?? 'standard';
  const isExt = magStyle === 'extended';
  const isPmag = magStyle === 'polymer';
  const magH = M4A1_EXTERIOR_SPEC.stanagMagLengthM * (isExt ? 1.32 : 1.0);
  const magDepth = M4A1_EXTERIOR_SPEC.stanagMagDepthM;
  const magWidth = M4A1_EXTERIOR_SPEC.stanagMagWidthM;

  // Authentic straight-upper -> gently curved lower STANAG side profile (Z, Y)
  const magTopY = 0.012;
  const magFrontTopZ = 0.091;
  const magBackTopZ = magFrontTopZ - magDepth;
  const magStraightDrop = 0.054;
  const curveForwardZ = isExt ? 0.046 : 0.028;

  const magParams: CurvedMagazineParams = {
    topY: magTopY,
    magH,
    magD: magDepth,
    magW: magWidth,
    mz: (magFrontTopZ + magBackTopZ) * 0.5,
    curveZ: curveForwardZ,
    straightDrop: magStraightDrop,
  };
  const magShape = buildCurvedMagazineShape(magParams);

  const magBodyMesh = new THREE.Mesh(
    trackGeo(extrudeSideProfile(magShape, magWidth, 0.0014, 0.0012, 2)),
    isPmag ? smoothPolymerMat : stanagMagMat
  );
  magBodyMesh.name = 'magazine_body';
  magGroup.add(magBodyMesh);

  // Stamped vertical stiffening ribs on both sides of STANAG mag (derived from curve profile)
  if (!isPmag) {
    const midSample = evaluateCurvedMagazineProfile(magParams, 0.58);
    for (const side of [-1, 1]) {
      const ribBack = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0022, magH * 0.54, 0.010)),
        stanagMagMat
      );
      ribBack.name = `magazine_rib_stanag_back_${side > 0 ? 'l' : 'r'}`;
      ribBack.position.set(side * (magWidth * 0.5), midSample.y, midSample.rearZ + 0.015);
      ribBack.rotation.x = midSample.ribRotationX;
      const ribFront = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0022, magH * 0.54, 0.009)),
        stanagMagMat
      );
      ribFront.name = `magazine_rib_stanag_front_${side > 0 ? 'l' : 'r'}`;
      ribFront.position.set(side * (magWidth * 0.5), midSample.y, midSample.frontZ - 0.013);
      ribFront.rotation.x = midSample.ribRotationX;
      magGroup.add(ribBack, ribFront);
    }
  } else {
    // PMAG polymer waffle ribs strictly constrained inside the curved magazine envelope
    for (let i = 0; i < 4; i++) {
      const frac = 0.36 + i * 0.145;
      const ribSpec = computeSafeMagazineRib(magParams, frac, 0.0052, 0.0045);
      const rib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(magWidth + 0.0028, ribSpec.heightY, ribSpec.depthZ)),
        polymerMat
      );
      rib.name = `magazine_rib_${i + 1}`;
      rib.position.set(0, ribSpec.y, ribSpec.z);
      rib.rotation.x = ribSpec.rotationX;
      magGroup.add(rib);
    }
    const winSample = evaluateCurvedMagazineProfile(magParams, 0.58);
    for (const side of [-1, 1]) {
      const win = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.002, 0.044, 0.010)),
        brassMat
      );
      win.position.set(side * (magWidth * 0.5 + 0.0008), winSample.y, winSample.centerZ + 0.003);
      win.rotation.x = winSample.ribRotationX;
      magGroup.add(win);
    }
  }

  // Angled floorplate / basepad seated cleanly on bottom curve edge
  const fpSpec = computeCurvedMagazineFloorplate(magParams);
  const basePlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(magWidth + 0.0038, isPmag ? 0.0105 : 0.0055, fpSpec.depthZ)),
    isPmag ? polymerMat : steelMat
  );
  basePlate.name = 'magazine_floorplate';
  basePlate.position.set(0, fpSpec.y, fpSpec.z);
  basePlate.rotation.x = fpSpec.rotationX;
  magGroup.add(basePlate);

  // =========================================================================
  // 7. CONTOURED A2 PISTOL GRIP (with signature finger swell)
  // =========================================================================
  const gripGroup = registerPart('grip', new THREE.Vector3(0, -0.09, -0.05));
  const isRubberGrip = gripAtt?.visualStyle === 'rubber';

  const gripShape = new THREE.Shape();
  gripShape.moveTo(-0.043, -0.012);
  gripShape.lineTo(-0.048, -0.036);
  // Signature A2 finger groove swell
  gripShape.lineTo(-0.055, -0.045);
  gripShape.lineTo(-0.049, -0.054);
  gripShape.lineTo(-0.078, -0.109);
  // Bottom angled floor cap
  gripShape.lineTo(-0.114, -0.096);
  // Ergonomic curved backstrap meeting receiver tang
  gripShape.quadraticCurveTo(-0.092, -0.048, -0.077, -0.014);
  gripShape.lineTo(-0.068, 0.002);
  gripShape.closePath();

  const pistolGripMesh = new THREE.Mesh(
    trackGeo(extrudeSideProfile(gripShape, isRubberGrip ? 0.032 : 0.029, 0.0045, 0.004, 3)),
    isRubberGrip ? rubberMat : polymerMat
  );
  gripGroup.add(pistolGripMesh);

  // =========================================================================
  // 8. 6-POSITION M4 WAFFLE / SOPMOD CRANE BUTTSTOCK + BUFFER TUBE
  // =========================================================================
  const stockGroup = registerPart('stock', new THREE.Vector3(0, 0, -0.18));
  const stockStyle = stockAtt?.visualStyle ?? 'standard';
  const isCrane = stockStyle === 'crane';

  // Steel receiver endplate + notched castle nut
  const endPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.033, 0.042, 0.0055)),
    steelMat
  );
  endPlate.position.set(0, 0.039, anchors.receiverRearZ - 0.0045);
  const castleNut = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0178, 0.0178, 0.012, 16)).rotateX(Math.PI / 2),
    steelMat
  );
  castleNut.position.set(0, 0.044, anchors.receiverRearZ - 0.013);
  stockGroup.add(endPlate, castleNut);

  // MIL-SPEC Cylindrical Buffer Tube + underside 6-position rail
  const bufferLen = 0.184;
  const bufferTube = new THREE.Mesh(
    trackGeo(
      new THREE.CylinderGeometry(
        M4A1_EXTERIOR_SPEC.bufferTubeOuterRadiusM,
        M4A1_EXTERIOR_SPEC.bufferTubeOuterRadiusM,
        bufferLen,
        18
      )
    ).rotateX(Math.PI / 2),
    receiverMat
  );
  bufferTube.position.set(0, boreY, anchors.stockEndplateZ - bufferLen * 0.5);
  const bufferKeyway = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.011, 0.009, bufferLen * 0.94)),
    receiverMat
  );
  bufferKeyway.position.set(0, boreY - 0.015, anchors.stockEndplateZ - bufferLen * 0.5);
  stockGroup.add(bufferTube, bufferKeyway);

  // Collapsible Stock Body (slides cleanly along buffer tube based on collapsed/extended)
  const stockBodyFrontZ = anchors.stockButtZ + 0.172;
  const stockBodyBackZ = anchors.stockButtZ;

  // Main contoured M4 waffle / SOPMOD stock silhouette in (Z, Y)
  const stockShape = new THREE.Shape();
  stockShape.moveTo(stockBodyFrontZ, boreY + 0.019);
  stockShape.lineTo(stockBodyBackZ + 0.008, boreY + 0.022);
  // Slight rear butt toe cant (authentic M4 stock angle)
  stockShape.lineTo(stockBodyBackZ, boreY - 0.098);
  stockShape.lineTo(stockBodyBackZ + 0.016, boreY - 0.098);
  // Sloped underside toe up to latch guard
  stockShape.lineTo(stockBodyFrontZ - 0.042, boreY - 0.046);
  stockShape.lineTo(stockBodyFrontZ - 0.036, boreY - 0.023);
  stockShape.lineTo(stockBodyFrontZ, boreY - 0.022);
  stockShape.closePath();

  const stockBodyWidth = isCrane ? 0.036 : 0.034;
  const stockBodyMesh = new THREE.Mesh(
    trackGeo(extrudeSideProfile(stockShape, stockBodyWidth, 0.0038, 0.0032, 3)),
    smoothPolymerMat
  );
  stockGroup.add(stockBodyMesh);

  if (isCrane) {
    // SOPMOD Crane flared twin battery cheek-weld tubes on left & right sides
    for (const side of [-1, 1]) {
      const cheekPod = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.013, 0.014, 0.148, 14)).rotateX(Math.PI / 2),
        smoothPolymerMat
      );
      cheekPod.position.set(side * 0.018, boreY + 0.002, stockBodyBackZ + 0.086);
      stockGroup.add(cheekPod);
    }
  } else {
    // Authentic M4 Waffle Stock diagonal reinforcement rib lattice on both sides (matches Colt photo!)
    for (const side of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          const ribRecess = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.0035, 0.0085, 0.024)),
            darkRecessMat
          );
          ribRecess.position.set(
            side * (stockBodyWidth * 0.5 - 0.001),
            boreY + 0.003 - row * 0.014,
            stockBodyBackZ + 0.026 + col * 0.033
          );
          stockGroup.add(ribRecess);
        }
      }
    }
  }

  // Adjustment paddle latch + rear steel sling loop + textured ribbed rubber buttpad
  const adjLatch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.012, 0.024, 0.056)),
    polymerMat
  );
  adjLatch.position.set(0, boreY - 0.036, stockBodyFrontZ - 0.072);
  adjLatch.rotation.x = -0.32;

  const rearSlingLoop = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.011, 0.0022, 8, 14)),
    steelMat
  );
  rearSlingLoop.rotation.y = Math.PI / 2;
  rearSlingLoop.position.set(0, boreY - 0.088, stockBodyBackZ + 0.024);

  const buttPad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(isCrane ? 0.044 : 0.038, 0.122, 0.014)),
    rubberMat
  );
  buttPad.position.set(0, boreY - 0.038, stockBodyBackZ - 0.002);
  buttPad.rotation.x = 0.06;

  stockGroup.add(adjLatch, rearSlingLoop, buttPad);

  // =========================================================================
  // 9. OPTICS & FLIP-UP REAR BUIS (matches Colt photo & Cam's combat optics!)
  // =========================================================================
  const opticGroup = registerPart('optic', new THREE.Vector3(0, 0.14, 0));
  const opStyle = opticAtt?.visualStyle ?? 'irons';
  const railMountY = topRailBaseY + 0.005;

  // Always mount a sleek low-profile/flipped BUIS rear sight when irons are selected (or folded backup behind optic!)
  const rearBuisZ = anchors.receiverRearZ + 0.028;
  const buisBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.028, 0.011, 0.034)),
    steelMat
  );
  buisBase.position.set(0, railMountY + 0.004, rearBuisZ);
  opticGroup.add(buisBase);

  if (opStyle === 'irons') {
    // Upright Flip-Up Rear BUIS Aperture Sight (matches Colt M4A1 photo!)
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0038, 0.026, 0.012)),
        steelMat
      );
      ear.position.set(side * 0.0105, railMountY + 0.021, rearBuisZ - 0.002);
      opticGroup.add(ear);
    }
    const apertureRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.0062, 0.0022, 8, 16)),
      steelMat
    );
    apertureRing.position.set(0, railMountY + 0.024, rearBuisZ - 0.002);
    const windageKnob = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.008, 12)).rotateZ(Math.PI / 2),
      steelMat
    );
    windageKnob.position.set(-0.017, railMountY + 0.009, rearBuisZ - 0.002);
    opticGroup.add(apertureRing, windageKnob);
  } else if (opStyle === 'tube_red_dot') {
    // Aimpoint CompM4-style Combat Red Dot Sight (matches Menu Reference 1!)
    const opticZ = 0.016;
    const mount = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.022, 0.068)),
      steelMat
    );
    mount.position.set(0, railMountY + 0.011, opticZ);
    const bodyPts: Array<[number, number]> = [
      [0.0195, -0.056],
      [0.0195, -0.032],
      [0.0168, -0.026],
      [0.0168, 0.026],
      [0.0205, 0.032],
      [0.0205, 0.058],
    ];
    const bodyTube = new THREE.Mesh(trackGeo(latheAlongZ(bodyPts, 20)), opticHousingMat);
    bodyTube.position.set(0, railMountY + 0.036, opticZ);

    // Battery compartment & brightness turret on upper-right
    const battPod = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0095, 0.0095, 0.052, 12)).rotateX(Math.PI / 2),
      receiverMat
    );
    battPod.position.set(-0.017, railMountY + 0.048, opticZ - 0.004);
    const topTurret = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0075, 0.0075, 0.012, 12)),
      steelMat
    );
    topTurret.position.set(0, railMountY + 0.056, opticZ);

    const frontLens = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.016, 16)),
      opticGlassMat
    );
    frontLens.position.set(0, railMountY + 0.036, opticZ + 0.046);
    const rearLens = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.015, 16)),
      opticGlassMat
    );
    rearLens.rotation.y = Math.PI;
    rearLens.position.set(0, railMountY + 0.036, opticZ - 0.044);
    const subtleEmitterMat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.22 })
    );
    const dot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0014, 8, 8)), subtleEmitterMat);
    dot.position.set(0, railMountY + 0.036, opticZ);

    opticGroup.add(mount, bodyTube, battPod, topTurret, frontLens, rearLens, dot);
  } else if (opStyle === 'holo') {
    // EOTech EXPS-style Holographic Weapon Sight
    const opticZ = 0.024;
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.018, 0.088)), steelMat);
    base.position.set(0, railMountY + 0.009, opticZ);
    const batteryBox = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.042, 12)).rotateZ(Math.PI / 2),
      receiverMat
    );
    batteryBox.position.set(0, railMountY + 0.022, opticZ + 0.032);
    // Protective outer aluminum hood
    const hoodTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.005, 0.056)), receiverMat);
    hoodTop.position.set(0, railMountY + 0.052, opticZ - 0.008);
    for (const side of [-1, 1]) {
      const hoodWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.036, 0.056)), receiverMat);
      hoodWall.position.set(side * 0.02, railMountY + 0.035, opticZ - 0.008);
      opticGroup.add(hoodWall);
    }
    const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.032, 0.026)), opticGlassMat);
    pane.position.set(0, railMountY + 0.035, opticZ + 0.004);
    const holoInnerMat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.16 })
    );
    const reticleRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0042, 0.0006, 6, 16)), holoInnerMat);
    reticleRing.position.set(0, railMountY + 0.035, opticZ - 0.006);
    opticGroup.add(base, batteryBox, hoodTop, pane, reticleRing);
  } else {
    // 4x Tactical Prism (ACOG) or 1-6x LPVO
    const isLpvo = opStyle === 'lpvo';
    const opticZ = 0.022;
    const scopeLen = isLpvo ? 0.248 : 0.148;
    const objR = isLpvo ? 0.021 : 0.0225;

    const tube = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0155, 0.0155, scopeLen * 0.56, 18, 1, true)).rotateX(Math.PI / 2),
      opticHousingMat
    );
    tube.position.set(0, railMountY + 0.038, opticZ);
    const objBell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(objR, 0.0155, 0.056, 18, 1, true)).rotateX(Math.PI / 2),
      opticHousingMat
    );
    objBell.position.set(0, railMountY + 0.038, opticZ + scopeLen * 0.28 + 0.028);
    const occBell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0155, 0.0195, 0.044, 18, 1, true)).rotateX(Math.PI / 2),
      opticHousingMat
    );
    occBell.position.set(0, railMountY + 0.038, opticZ - scopeLen * 0.28 - 0.022);

    const mountBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.028, 0.012, 0.098)),
      receiverMat
    );
    mountBar.position.set(0, railMountY + 0.006, opticZ);
    for (const rz of [-0.034, 0.036]) {
      const ring = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.0175, 0.0038, 8, 18)),
        receiverMat
      );
      ring.position.set(0, railMountY + 0.038, opticZ + rz);
      const pillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.015, 0.014)), receiverMat);
      pillar.position.set(0, railMountY + 0.012, opticZ + rz);
      opticGroup.add(ring, pillar);
    }

    const elevTurret = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 12)),
      receiverMat
    );
    elevTurret.position.set(0, railMountY + 0.060, opticZ);
    const windTurret = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 12)).rotateZ(Math.PI / 2),
      receiverMat
    );
    windTurret.position.set(-0.022, railMountY + 0.038, opticZ);

    if (!isLpvo) {
      // Iconic glowing red fiber-optic collector spine on ACOG prism
      const fiberTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.068, 8)).rotateX(Math.PI / 2),
        redDotMat
      );
      fiberTube.position.set(0, railMountY + 0.056, opticZ + 0.035);
      opticGroup.add(fiberTube);
    }

    const frontLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(objR * 0.86, 16)), opticGlassMat);
    frontLens.position.set(0, railMountY + 0.038, opticZ + scopeLen * 0.56);
    const rearLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.017, 16)), opticGlassMat);
    rearLens.rotation.y = Math.PI;
    rearLens.position.set(0, railMountY + 0.038, opticZ - scopeLen * 0.48);

    // Crisp 3D optical reticle centered on exact scope bore centerline
    const reticleZ = opticZ + 0.012;
    const reticleY = railMountY + 0.038;
    const hHair = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.0007, 0.0005)), darkRecessMat);
    hHair.position.set(0, reticleY, reticleZ);
    const vHair = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0007, 0.022, 0.0005)), darkRecessMat);
    vHair.position.set(0, reticleY, reticleZ);
    const centerDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0013, 6, 6)), redDotMat);
    centerDot.position.set(0, reticleY, reticleZ);
    opticGroup.add(tube, objBell, occBell, mountBar, elevTurret, windTurret, frontLens, rearLens, hHair, vHair, centerDot);
  }

  // Exact optical sightline anchor for mathematically aligned 1P ADS across every M4A1 optic
  const sightMeta = buildActiveSightMeta(config.attachments.optic, opStyle, def.category);
  const sightAnchor = new THREE.Object3D();
  sightAnchor.name = 'Socket_SightAlign';
  if (opStyle === 'irons') {
    sightAnchor.position.set(0, railMountY + 0.024, rearBuisZ - 0.002);
  } else if (opStyle === 'tube_red_dot') {
    sightAnchor.position.set(0, railMountY + 0.036, 0.016);
  } else if (opStyle === 'holo') {
    sightAnchor.position.set(0, railMountY + 0.035, 0.018);
  } else {
    sightAnchor.position.set(0, railMountY + 0.038, 0.022);
  }
  opticGroup.add(sightAnchor);

  // Documented magazine well seating anchor
  const magAnchor = new THREE.Object3D();
  magAnchor.name = 'Socket_MagazineWell';
  magAnchor.position.set(0, -0.028, 0.062);
  receiverGroup.add(magAnchor);

  // Enable clean shadow casting across all weapon meshes
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  // Hand IK anchor sockets (used by CamJonesCharacter 2-bone arm IK)
  const gripAnchor = new THREE.Object3D();
  gripAnchor.name = 'Socket_RightGrip';
  gripAnchor.position.set(0, -0.056, -0.072);
  receiverGroup.add(gripAnchor);

  const foregripAnchor = new THREE.Object3D();
  foregripAnchor.name = 'Socket_LeftForegrip';
  foregripAnchor.position.set(
    0,
    ubStyle === 'vertical_grip' ? ubRailBottomY - 0.055 : boreY - 0.028,
    ubStyle === 'vertical_grip' ? ubMountZ : (anchors.handguardStartZ + anchors.handguardEndZ) * 0.5
  );
  receiverGroup.add(foregripAnchor);

  return {
    root,
    muzzleTip,
    gripAnchor,
    foregripAnchor,
    sightAnchor,
    sightMeta,
    magAnchor,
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
      boltGroup.position.z = -Math.max(0, Math.min(1, amount)) * 0.058;
    },
    setMagDrop(amount: number) {
      if (parts.magazine) {
        parts.magazine.group.position.y =
          parts.magazine.basePos.y - Math.max(0, Math.min(1, amount)) * 0.145;
      }
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
