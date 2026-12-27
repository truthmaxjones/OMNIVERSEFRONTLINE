import * as THREE from 'three';
import { PbrMaterialLibrary } from '../materials/pbrMaterialLibrary';
import { SurfaceMaterialType } from '../../types/game';
import {
  groundHeightAt,
  streamCenterXAtZ,
  surfaceTypeAt,
  WATER_POND_CENTER,
} from './terrainMath';

export interface ShootableTarget {
  id: string;
  mesh: THREE.Object3D;
  material: SurfaceMaterialType;
  isRangeTarget: boolean;
  isMaterialLabPanel: boolean;
  hitAnim: number;
  baseRotX: number;
  hitCount: number;
}

export interface StreamedInterior {
  id: string;
  center: THREE.Vector3;
  group: THREE.Group;
  streamRadius: number;
}

export interface ProvingGroundsWorld {
  root: THREE.Group;
  shootables: THREE.Object3D[];
  targetsByUuid: Map<string, ShootableTarget>;
  rangeTargets: ShootableTarget[];
  streamedInteriors: StreamedInterior[];
  waterStreamMesh: THREE.Mesh;
  waterPondMesh: THREE.Mesh;
  perimeterLights: THREE.PointLight[];
  overlookBeacon: THREE.Mesh;
  sunriseDisc: THREE.Mesh;
  vegetationMeshes: THREE.InstancedMesh[];
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3, interiorStreaming: boolean, viewDistance: number) => number;
  dispose: () => void;
}

function createSignTexture(title: string, subtitle: string, accentHex = '#d9a441'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#191e21';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#eef1f2';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 76);
  ctx.fillStyle = accentHex;
  ctx.font = '600 24px monospace';
  ctx.fillText(subtitle, 256, 120);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCommandCrestBannerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  // Dark slate-navy tactical pennant banner matching menu reference tower crest
  ctx.fillStyle = '#18212c';
  ctx.fillRect(0, 0, 256, 384);
  ctx.strokeStyle = '#9aa8b8';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 236, 364);

  // Stylized military winged eagle & shield emblem
  ctx.fillStyle = '#cfd7df';
  ctx.beginPath();
  ctx.moveTo(128, 72);
  ctx.lineTo(148, 96);
  ctx.lineTo(222, 82);
  ctx.lineTo(202, 134);
  ctx.lineTo(182, 152);
  ctx.lineTo(154, 168);
  ctx.lineTo(128, 238);
  ctx.lineTo(102, 168);
  ctx.lineTo(74, 152);
  ctx.lineTo(54, 134);
  ctx.lineTo(34, 82);
  ctx.lineTo(108, 96);
  ctx.closePath();
  ctx.fill();

  // Inner dark shield chevron
  ctx.fillStyle = '#1b2634';
  ctx.beginPath();
  ctx.moveTo(108, 128);
  ctx.lineTo(148, 128);
  ctx.lineTo(144, 180);
  ctx.lineTo(128, 204);
  ctx.lineTo(112, 180);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#d4a84f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(114, 150);
  ctx.lineTo(128, 164);
  ctx.lineTo(142, 150);
  ctx.stroke();

  ctx.fillStyle = '#d4a84f';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FRONTLINE', 128, 300);
  ctx.fillStyle = '#a8b6c4';
  ctx.font = '600 15px monospace';
  ctx.fillText('SECTOR 04 · OPS', 128, 330);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFullUsFlagTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 272;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const stripeH = h / 13;
  for (let i = 0; i < 13; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#9c2224' : '#e5dfd2';
    ctx.fillRect(0, i * stripeH, w, stripeH + 1);
  }
  const cw = w * 0.4;
  const ch = stripeH * 7;
  ctx.fillStyle = '#1a2d4e';
  ctx.fillRect(0, 0, cw, ch);

  ctx.fillStyle = '#efeae0';
  for (let row = 0; row < 9; row++) {
    const cols = row % 2 === 0 ? 6 : 5;
    const xOff = row % 2 === 0 ? 16 : 32;
    for (let col = 0; col < cols; col++) {
      const sx = xOff + col * ((cw - 32) / 5);
      const sy = 12 + row * ((ch - 24) / 8);
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Subtle fabric weave shading
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let x = 0; x < w; x += 6) {
    ctx.fillRect(x, 0, 2, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildProvingGroundsWorld(
  matLib: PbrMaterialLibrary,
  vegetationDensity: 'low' | 'medium' | 'high'
): ProvingGroundsWorld {
  const root = new THREE.Group();
  root.name = 'ProvingGroundsWorld';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const shootables: THREE.Object3D[] = [];
  const targetsByUuid = new Map<string, ShootableTarget>();
  const rangeTargets: ShootableTarget[] = [];
  const streamedInteriors: StreamedInterior[] = [];
  const perimeterLights: THREE.PointLight[] = [];
  const vegetationMeshes: THREE.InstancedMesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const registerShootable = (
    mesh: THREE.Object3D,
    material: SurfaceMaterialType,
    opts?: { id?: string; isRangeTarget?: boolean; isMaterialLabPanel?: boolean }
  ): ShootableTarget => {
    const t: ShootableTarget = {
      id: opts?.id ?? mesh.uuid,
      mesh,
      material,
      isRangeTarget: Boolean(opts?.isRangeTarget),
      isMaterialLabPanel: Boolean(opts?.isMaterialLabPanel),
      hitAnim: 0,
      baseRotX: mesh.rotation.x,
      hitCount: 0,
    };
    shootables.push(mesh);
    mesh.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        targetsByUuid.set(o.uuid, t);
      }
    });
    if (t.isRangeTarget) rangeTargets.push(t);
    return t;
  };

  // --- 1. CONTINUOUS APPALACHIAN TERRAIN HEIGHTFIELD (280m x 280m) ---
  const terrainSize = 280;
  const segs = 112;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const surf = surfaceTypeAt(x, z);
    if (surf === 'asphalt') cTmp.setHex(0x3a3f42);
    else if (surf === 'concrete') cTmp.setHex(0x8c8f8b);
    else if (surf === 'gravel') cTmp.setHex(0x78746a);
    else if (surf === 'mud' || surf === 'water') cTmp.setHex(0x463628);
    else if (surf === 'soil') cTmp.setHex(0x6c523c);
    else if (surf === 'rock') cTmp.setHex(0x696d70);
    else {
      // Natural southeastern grass/forest floor variation
      const shade = 0.88 + Math.sin(x * 0.17 + z * 0.13) * 0.12;
      cTmp.setRGB(0.28 * shade, 0.37 * shade, 0.2 * shade);
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      bumpMap: matLib.getSpec('grass').material.bumpMap,
      bumpScale: 0.04,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);
  registerShootable(terrainMesh, 'soil', { id: 'terrain_ground' });

  // --- 2. PAVED ROADS & CENTRAL COMPOUND PLAZA (Cleanly abutted, zero coplanar overlap) ---
  const baseAsphaltMat = matLib.getMaterial('asphalt') as THREE.MeshStandardMaterial;
  const makeRoadMat = (repX: number, repY: number) => {
    const m = baseAsphaltMat.clone();
    if (m.map) {
      const clonedMap = m.map.clone();
      clonedMap.repeat.set(repX, repY);
      clonedMap.needsUpdate = true;
      m.map = clonedMap;
      texs.push(clonedMap);
    }
    if (m.bumpMap) {
      const clonedBump = m.bumpMap.clone();
      clonedBump.repeat.set(repX, repY);
      clonedBump.needsUpdate = true;
      m.bumpMap = clonedBump;
      texs.push(clonedBump);
    }
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -1;
    return trackMat(m);
  };

  // Entrance road abutting south edge of concrete plaza (z = 15..73)
  const mainRoadMat = makeRoadMat(2, 16);
  const mainRoad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(7.2, 58)), mainRoadMat);
  mainRoad.rotation.x = -Math.PI / 2;
  mainRoad.position.set(0, 0.032, 44);
  mainRoad.receiveShadow = true;
  root.add(mainRoad);

  // West & East facility approach wings cleanly abutting plaza edges (x = -24..-13 and x = 13..24)
  const wingRoadMat = makeRoadMat(3, 2);
  const westRoadWing = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11, 6.4)), wingRoadMat);
  westRoadWing.rotation.x = -Math.PI / 2;
  westRoadWing.position.set(-18.5, 0.032, 2);
  westRoadWing.receiveShadow = true;
  root.add(westRoadWing);

  const eastRoadWing = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11, 6.4)), wingRoadMat);
  eastRoadWing.rotation.x = -Math.PI / 2;
  eastRoadWing.position.set(18.5, 0.032, 2);
  eastRoadWing.receiveShadow = true;
  root.add(eastRoadWing);

  // Subtle painted yellow center dashes strictly along entrance road (z = 19..67)
  const stripeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc8a94b, roughness: 0.8 }));
  for (let z = 19; z <= 67; z += 6) {
    const dash = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.18, 2.6)), stripeMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.044, z);
    root.add(dash);
  }

  // Central compound concrete apron (x = -13..13, z = -11..15, top at y = 0.04)
  const concreteMat = matLib.getMaterial('concrete');
  const plazaPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(26, 0.06, 26)), concreteMat);
  plazaPad.position.set(0, 0.01, 2);
  plazaPad.receiveShadow = true;
  root.add(plazaPad);

  // Helipad / Tactical Assembly markings in center plaza
  const ringMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4b252, roughness: 0.78 }));
  const plazaRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.2, 4.55, 32)), ringMat);
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.set(0, 0.058, 2);
  root.add(plazaRing);

  // --- 3. COMMAND & OPS TOWER (Tall focal landmark directly ahead of spawn!) ---
  const towerGroup = new THREE.Group();
  towerGroup.position.set(0, 0, -15);
  const metalMat = matLib.getMaterial('metal');
  const glassMat = matLib.getMaterial('glass');
  const woodMat = matLib.getMaterial('wood');
  const brickMat = matLib.getMaterial('brick');
  const drywallMat = matLib.getMaterial('drywall');

  // Concrete foundation plinth
  const towerBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.2, 1.2, 8.2)), concreteMat);
  towerBase.position.y = 0.6;
  towerBase.castShadow = true;
  towerBase.receiveShadow = true;
  towerGroup.add(towerBase);

  // 4 Structural steel corner columns + cross-bracing up to observation deck
  for (const sx of [-3.2, 3.2]) {
    for (const sz of [-3.2, 3.2]) {
      const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 10.5, 0.45)), metalMat);
      col.position.set(sx, 6.2, sz);
      col.castShadow = true;
      towerGroup.add(col);
    }
  }
  // Core operations stair shaft
  const coreShaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 10.2, 3.8)), concreteMat);
  coreShaft.position.y = 6.1;
  coreShaft.castShadow = true;
  coreShaft.receiveShadow = true;
  towerGroup.add(coreShaft);

  // Observation deck platform, wrap-around glass cab & pitched overhang roof
  const deckFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.4, 0.4, 9.4)), metalMat);
  deckFloor.position.y = 11.4;
  deckFloor.castShadow = true;
  towerGroup.add(deckFloor);

  const deckCab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 2.7, 7.2)), glassMat);
  deckCab.position.y = 12.95;
  towerGroup.add(deckCab);

  const deckRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.0, 0.45, 10.0)), metalMat);
  deckRoof.position.y = 14.5;
  deckRoof.castShadow = true;
  towerGroup.add(deckRoof);

  // Communications antenna mast + radar dish on roof
  const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.14, 5.2, 8)), metalMat);
  mast.position.set(1.8, 17.2, -1.2);
  towerGroup.add(mast);

  const dish = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.95, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42)), drywallMat);
  dish.rotation.x = Math.PI * 0.35;
  dish.position.set(-1.6, 15.8, 1.4);
  towerGroup.add(dish);

  // Installation Banner Sign + Winged Eagle Crest Pennant on Command Tower front
  const cmdSignTex = createSignTexture('FRONTLINE COMMAND', 'OPERATION: RIDGE LINE BRIEFING');
  texs.push(cmdSignTex);
  const cmdSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(5.6, 1.75)),
    trackMat(new THREE.MeshStandardMaterial({ map: cmdSignTex, roughness: 0.5 }))
  );
  cmdSign.position.set(0, 3.6, 4.15);
  towerGroup.add(cmdSign);

  const crestTex = createCommandCrestBannerTexture();
  texs.push(crestTex);
  const crestBanner = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.7, 4.0)),
    trackMat(new THREE.MeshStandardMaterial({ map: crestTex, roughness: 0.65, side: THREE.DoubleSide }))
  );
  crestBanner.position.set(0, 8.2, 2.02);
  towerGroup.add(crestBanner);

  // Briefing console kiosk at base of tower
  const kiosk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 1.25, 0.8)), metalMat);
  kiosk.position.set(0, 1.2, 4.5);
  const screenMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38b69a }));
  const kioskScreen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.0, 0.55)), screenMat);
  kioskScreen.position.set(0, 1.45, 4.92);
  towerGroup.add(kiosk, kioskScreen);

  root.add(towerGroup);
  registerShootable(coreShaft, 'concrete', { id: 'cmd_tower_core' });
  registerShootable(deckRoof, 'metal', { id: 'cmd_tower_roof' });

  // --- 4. ACCESSIBLE FACILITY BUILDINGS WITH HYBRID INTERIOR STREAMING ---
  const buildFacilityBuilding = (opts: {
    id: string;
    cx: number;
    cz: number;
    w: number;
    d: number;
    h: number;
    doorSide: 'east' | 'west' | 'south';
    wallMat: THREE.Material;
    wallSurface: SurfaceMaterialType;
    signTitle: string;
    signSub: string;
    signAccent: string;
    populateInterior: (interiorGroup: THREE.Group) => void;
  }) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(opts.cx, 0, opts.cz);

    // Floor slab
    const floor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(opts.w, 0.14, opts.d)), concreteMat);
    floor.position.y = 0.07;
    floor.receiveShadow = true;
    bGroup.add(floor);

    // Pitched industrial roof + fascia trim
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(opts.w + 0.8, 0.36, opts.d + 0.8)), metalMat);
    roof.position.y = opts.h + 0.18;
    roof.castShadow = true;
    roof.receiveShadow = true;
    bGroup.add(roof);

    const hw = opts.w / 2;
    const hd = opts.d / 2;
    const t = 0.36;
    const doorW = 3.6;

    const addSolidWall = (x: number, z: number, lenX: number, lenZ: number, height = opts.h, yBase = 0) => {
      const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(lenX, height, lenZ)), opts.wallMat);
      m.position.set(x, yBase + height / 2, z);
      m.castShadow = true;
      m.receiveShadow = true;
      bGroup.add(m);
      registerShootable(m, opts.wallSurface);
    };

    // North wall
    addSolidWall(0, -hd, opts.w, t);
    // South wall
    if (opts.doorSide === 'south') {
      const seg = (opts.w - doorW) / 2;
      addSolidWall(-hw + seg / 2, hd, seg, t);
      addSolidWall(hw - seg / 2, hd, seg, t);
      addSolidWall(0, hd, doorW, t, opts.h - 3.0, 3.0); // header jamb above doorway
    } else {
      addSolidWall(0, hd, opts.w, t);
    }
    // West wall
    if (opts.doorSide === 'west') {
      const seg = (opts.d - doorW) / 2;
      addSolidWall(-hw, -hd + seg / 2, t, seg);
      addSolidWall(-hw, hd - seg / 2, t, seg);
      addSolidWall(-hw, 0, t, doorW, opts.h - 3.0, 3.0);
    } else {
      addSolidWall(-hw, 0, t, opts.d);
    }
    // East wall
    if (opts.doorSide === 'east') {
      const seg = (opts.d - doorW) / 2;
      addSolidWall(hw, -hd + seg / 2, t, seg);
      addSolidWall(hw, hd - seg / 2, t, seg);
      addSolidWall(hw, 0, t, doorW, opts.h - 3.0, 3.0);
    } else {
      addSolidWall(hw, 0, t, opts.d);
    }

    // Exterior sign mounted above doorway
    const sTex = createSignTexture(opts.signTitle, opts.signSub, opts.signAccent);
    texs.push(sTex);
    const signMesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(4.4, 1.3)),
      trackMat(new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.45 }))
    );
    if (opts.doorSide === 'east') {
      signMesh.rotation.y = Math.PI / 2;
      signMesh.position.set(hw + 0.24, 3.85, 0);
    } else if (opts.doorSide === 'west') {
      signMesh.rotation.y = -Math.PI / 2;
      signMesh.position.set(-hw - 0.24, 3.85, 0);
    } else {
      signMesh.position.set(0, 3.85, hd + 0.24);
    }
    bGroup.add(signMesh);

    // Streamed interior details group
    const interiorGroup = new THREE.Group();
    interiorGroup.name = `Interior_${opts.id}`;
    opts.populateInterior(interiorGroup);
    bGroup.add(interiorGroup);

    streamedInteriors.push({
      id: opts.id,
      center: new THREE.Vector3(opts.cx, 1.5, opts.cz),
      group: interiorGroup,
      streamRadius: 46,
    });

    root.add(bGroup);
  };

  // 4A. CHARACTER INSPECTION STUDIO HANGAR (-24, 2)
  buildFacilityBuilding({
    id: 'character_studio',
    cx: -24,
    cz: 2,
    w: 12,
    d: 12,
    h: 4.8,
    doorSide: 'east',
    wallMat: concreteMat,
    wallSurface: 'concrete',
    signTitle: 'CHARACTER STUDIO',
    signSub: 'CAM JONES · GEAR & RIG INSPECTION',
    signAccent: '#58b89b',
    populateInterior: (ig) => {
      // Elevated circular inspection turntable dais
      const dais = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.3, 2.5, 0.28, 24)), metalMat);
      dais.position.set(-1.2, 0.28, 0);
      ig.add(dais);
      // Studio light softboxes (emissive panels)
      const lightPanelMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf4f8fc }));
      for (const z of [-3.4, 3.4]) {
        const panel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 2.2, 1.4)), lightPanelMat);
        panel.position.set(-4.2, 2.2, z);
        panel.rotation.y = z < 0 ? 0.5 : -0.5;
        ig.add(panel);
      }
      // Gear lockers against north wall
      for (let i = -2; i <= 2; i++) {
        const locker = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 2.2, 0.7)), metalMat);
        locker.position.set(i * 1.4, 1.24, -5.2);
        ig.add(locker);
      }
      // Interactive workshop terminal
      const desk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 1.0, 0.85)), woodMat);
      desk.position.set(2.4, 0.64, 3.8);
      const mon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 0.55, 0.08)), trackMat(new THREE.MeshBasicMaterial({ color: 0x4bc5a3 })));
      mon.position.set(2.4, 1.42, 3.8);
      ig.add(desk, mon);
    },
  });

  // 4B. GUNSMITH WORKSHOP BUILDING (24, 2)
  buildFacilityBuilding({
    id: 'gunsmith_workshop',
    cx: 24,
    cz: 2,
    w: 12,
    d: 12,
    h: 4.8,
    doorSide: 'west',
    wallMat: brickMat,
    wallSurface: 'brick',
    signTitle: 'GUNSMITH STUDIO',
    signSub: '15 MODULAR PLATFORMS · ARMORY',
    signAccent: '#e0a548',
    populateInterior: (ig) => {
      // Heavy timber & steel gunsmith workbench
      const bench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.96, 5.4)), woodMat);
      bench.position.set(2.8, 0.62, 0);
      ig.add(bench);
      // Pegboard tool wall behind bench
      const pegboard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 2.2, 5.6)), metalMat);
      pegboard.position.set(5.45, 2.2, 0);
      ig.add(pegboard);
      // Weapon display racks along south wall
      for (let i = -2; i <= 2; i++) {
        const rack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 2.1, 0.55)), metalMat);
        rack.position.set(i * 1.6, 1.18, 5.2);
        ig.add(rack);
      }
      // Overhead industrial light bars
      const lampMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff0d4 }));
      const lamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.35, 0.1, 4.8)), lampMat);
      lamp.position.set(2.4, 4.4, 0);
      ig.add(lamp);
    },
  });

  // 4C. INDOOR MATERIAL TESTING LABORATORY (-22, -24) WITH ALL 13 MATERIAL TEST PANELS!
  buildFacilityBuilding({
    id: 'material_lab',
    cx: -22,
    cz: -24,
    w: 16,
    d: 12,
    h: 4.6,
    doorSide: 'south',
    wallMat: concreteMat,
    wallSurface: 'concrete',
    signTitle: 'MATERIAL TESTING LAB',
    signSub: '13 PBR SURFACES · IMPACT & DAMAGE BAY',
    signAccent: '#6fb3d2',
    populateInterior: (ig) => {
      const allMats = matLib.getAllSpecs();
      // Arrange all 13 physical material specimens along North (7) and West/East (6) testing stands
      allMats.forEach((spec, idx) => {
        const stand = new THREE.Group();
        if (idx < 7) {
          stand.position.set(-6.0 + idx * 2.0, 0.14, -4.6);
        } else {
          const j = idx - 7;
          const side = j < 3 ? -1 : 1;
          const row = j % 3;
          stand.position.set(side * 6.5, 0.14, -2.4 + row * 2.4);
          stand.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        }

        const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 2.15, 0.24)), metalMat);
        frame.position.y = 1.075;
        stand.add(frame);

        const panel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.22, 1.48, 0.28)), spec.material);
        panel.position.y = 1.15;
        stand.add(panel);

        // Label header placard
        const labelTex = createSignTexture(spec.type.toUpperCase(), 'TEST SPECIMEN', '#7ec4db');
        texs.push(labelTex);
        const placard = new THREE.Mesh(
          trackGeo(new THREE.PlaneGeometry(1.25, 0.36)),
          trackMat(new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.4 }))
        );
        placard.position.set(0, 2.12, 0.14);
        stand.add(placard);

        ig.add(stand);
        registerShootable(panel, spec.type, {
          id: `mat_panel_${spec.type}`,
          isMaterialLabPanel: true,
        });
      });

      // Drywall partition divider inside lab
      const divider = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 2.4, 0.22)), drywallMat);
      divider.position.set(0, 1.34, 1.4);
      ig.add(divider);
      registerShootable(divider, 'drywall', { id: 'lab_drywall_partition', isMaterialLabPanel: true });
    },
  });

  // --- 5. MAIN ENTRANCE GATE & GUARDHOUSE (0, 46) ---
  const gateGroup = new THREE.Group();
  gateGroup.position.set(0, 0, 46);
  const guardHouse = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 3.4, 5.4)), concreteMat);
  guardHouse.position.set(-7.5, 1.7, 0);
  guardHouse.castShadow = true;
  guardHouse.receiveShadow = true;
  gateGroup.add(guardHouse);

  const guardWindow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 1.2, 0.2)), glassMat);
  guardWindow.position.set(-7.5, 2.1, 2.75);
  gateGroup.add(guardWindow);

  // Overhead installation arch gantry
  for (const sx of [-4.6, 4.6]) {
    const pillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 5.8, 0.65)), metalMat);
    pillar.position.set(sx, 2.9, 0);
    pillar.castShadow = true;
    gateGroup.add(pillar);
  }
  const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.2, 0.75, 0.75)), metalMat);
  beam.position.set(0, 5.6, 0);
  gateGroup.add(beam);

  const gateSignTex = createSignTexture('OMNIVERSE: FRONTLINE', 'APPALACHIAN PROVING GROUNDS');
  texs.push(gateSignTex);
  const gateSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(7.4, 1.6)),
    trackMat(new THREE.MeshStandardMaterial({ map: gateSignTex, roughness: 0.45 }))
  );
  gateSign.position.set(0, 5.7, 0.42);
  gateGroup.add(gateSign);
  root.add(gateGroup);

  // --- 6. OUTDOOR BALLISTICS & TACTICAL TESTING GROUNDS (28, -24..-58) ---
  const rangeGroup = new THREE.Group();
  // Firing canopy shelter at (28, -18)
  const canopyRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 0.26, 4.2)), metalMat);
  canopyRoof.position.set(28, 3.1, -18);
  canopyRoof.castShadow = true;
  rangeGroup.add(canopyRoof);
  for (const x of [22, 28, 34]) {
    const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 3.1, 0.22)), metalMat);
    post.position.set(x, 1.55, -19.8);
    rangeGroup.add(post);
    const bench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.9, 1.0)), woodMat);
    bench.position.set(x, 0.45, -18.5);
    rangeGroup.add(bench);
    registerShootable(bench, 'wood');
  }

  // 6 Reactive AR500 Steel & Tactical Silhouette Targets at 25m / 40m / 55m
  const targetCoords: Array<{ id: string; x: number; z: number; label: string; mat: SurfaceMaterialType }> = [
    { id: 'range_t1', x: 21, z: -31, label: 'T1 · 25m', mat: 'metal' },
    { id: 'range_t2', x: 28, z: -31, label: 'T2 · 25m', mat: 'metal' },
    { id: 'range_t3', x: 35, z: -31, label: 'T3 · 25m', mat: 'metal' },
    { id: 'range_t4', x: 23, z: -44, label: 'T4 · 40m', mat: 'metal' },
    { id: 'range_t5', x: 33, z: -44, label: 'T5 · 40m', mat: 'metal' },
    { id: 'range_t6', x: 28, z: -56, label: 'T6 · 55m', mat: 'metal' },
  ];

  const targetPlateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe3b84f, metalness: 0.65, roughness: 0.35 })
  );
  for (const tc of targetCoords) {
    const tBase = new THREE.Group();
    const gy = groundHeightAt(tc.x, tc.z);
    tBase.position.set(tc.x, gy, tc.z);

    // Timber base sled
    const sled = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.14, 0.8)), woodMat);
    sled.position.y = 0.07;
    tBase.add(sled);

    // Pivoting steel silhouette torso + head
    const pivot = new THREE.Group();
    pivot.position.y = 0.14;
    const stem = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.8, 0.08)), metalMat);
    stem.position.y = 0.4;
    const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.72, 0.06)), targetPlateMat.clone());
    torso.position.y = 1.1;
    const head = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12)).rotateX(Math.PI / 2), targetPlateMat.clone());
    head.position.y = 1.62;
    pivot.add(stem, torso, head);
    tBase.add(pivot);

    rangeGroup.add(tBase);
    registerShootable(pivot, tc.mat, { id: tc.id, isRangeTarget: true });
  }

  // Ballistic glass & timber barricade outdoor props on range
  const outdoorGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 1.8, 0.12)), glassMat);
  outdoorGlass.position.set(19, 0.95, -26);
  rangeGroup.add(outdoorGlass);
  registerShootable(outdoorGlass, 'glass', { id: 'outdoor_glass_panel' });

  const concreteBarrier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 1.1, 0.65)), concreteMat);
  concreteBarrier.position.set(37, 0.55, -26);
  concreteBarrier.castShadow = true;
  rangeGroup.add(concreteBarrier);
  registerShootable(concreteBarrier, 'concrete', { id: 'outdoor_jersey_barrier' });

  root.add(rangeGroup);

  // --- 7. FLOWING APPALACHIAN STREAM & RETENTION POND ---
  // Pond surface
  const waterMat = (matLib.getMaterial('water') as THREE.MeshStandardMaterial).clone();
  waterMat.transparent = true;
  waterMat.opacity = 0.78;
  waterMat.roughness = 0.1;
  waterMat.metalness = 0.22;
  trackMat(waterMat);

  const waterPondMesh = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(WATER_POND_CENTER.radius + 1.4, 36)).rotateX(-Math.PI / 2),
    waterMat
  );
  waterPondMesh.position.set(WATER_POND_CENTER.x, WATER_POND_CENTER.surfaceY, WATER_POND_CENTER.z);
  root.add(waterPondMesh);
  registerShootable(waterPondMesh, 'water', { id: 'pond_water' });

  // Wooden shoreline dock extending into the pond
  const dock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.18, 6.2)), woodMat);
  dock.position.set(WATER_POND_CENTER.x + 11.5, WATER_POND_CENTER.surfaceY + 0.26, WATER_POND_CENTER.z - 2);
  dock.rotation.y = Math.PI / 2;
  root.add(dock);

  // Flowing stream ribbon following streamCenterXAtZ(z)
  const streamSteps = 44;
  const streamGeo = trackGeo(new THREE.PlaneGeometry(5.6, 94, 4, streamSteps));
  streamGeo.rotateX(-Math.PI / 2);
  const sPos = streamGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const localX = sPos.getX(i);
    const z = sPos.getZ(i) - 18; // spans z = -65..+29
    const cx = streamCenterXAtZ(z);
    const wy = -0.35 + Math.max(0, (-z - 15) * 0.012);
    sPos.setXYZ(i, cx + localX, wy, z);
  }
  streamGeo.computeVertexNormals();

  const streamWaterMat = waterMat.clone();
  streamWaterMat.color.setHex(0xcbe8f0);
  trackMat(streamWaterMat);

  const waterStreamMesh = new THREE.Mesh(streamGeo, streamWaterMat);
  root.add(waterStreamMesh);
  registerShootable(waterStreamMesh, 'water', { id: 'stream_water' });

  // --- 8. RIDGE OVERLOOK OBSERVATION DECK & EXTRACTION BEACON (48, 36) ---
  const ridgeY = groundHeightAt(48, 36);
  const deckGroup = new THREE.Group();
  deckGroup.position.set(48, ridgeY, 36);
  const deckPlat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 0.28, 6.2)), woodMat);
  deckPlat.position.y = 0.2;
  deckPlat.receiveShadow = true;
  deckGroup.add(deckPlat);

  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6a83a,
      emissive: 0xd48d24,
      emissiveIntensity: 0.7,
      roughness: 0.3,
    })
  );
  const overlookBeacon = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 2.4, 10)), beaconMat);
  overlookBeacon.position.set(0, 1.5, 0);
  deckGroup.add(overlookBeacon);
  root.add(deckGroup);

  // --- 9. INSTANCED APPALACHIAN PINE FOREST & GRANITE ROCK OUTCROPS ---
  const treeTargetCount = vegetationDensity === 'low' ? 75 : vegetationDensity === 'medium' ? 130 : 210;
  const rockCount = vegetationDensity === 'low' ? 35 : 65;

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.28, 3.6, 7));
  trunkGeo.translate(0, 1.8, 0);
  const foliageLowGeo = trackGeo(new THREE.ConeGeometry(2.1, 4.6, 7));
  foliageLowGeo.translate(0, 4.4, 0);
  const foliageTopGeo = trackGeo(new THREE.ConeGeometry(1.45, 3.8, 7));
  foliageTopGeo.translate(0, 6.9, 0);

  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4e3927, roughness: 0.92 }));
  const foliageMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f4929, roughness: 0.85 }));

  const validTreePositions: Array<{ x: number; y: number; z: number; scale: number; rot: number; tint: number }> = [];
  let seed = 4201;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let attempt = 0; attempt < treeTargetCount * 5 && validTreePositions.length < treeTargetCount; attempt++) {
    const angle = nextRand() * Math.PI * 2;
    const dist = 28 + nextRand() * 88;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const surf = surfaceTypeAt(x, z);
    // Only plant trees on grass/soil/rock, never inside compound, roads, range, or water
    if (surf !== 'grass' && surf !== 'rock') continue;
    if (Math.abs(x) < 35 && z > -36 && z < 20) continue;
    if (x > 14 && x < 42 && z > -62 && z < -14) continue;
    if (Math.hypot(x - 48, z - 36) < 6.5) continue; // Keep overlook clear
    if (Math.abs(x) < 8 && z > 10 && z < 65) continue; // Keep main road clear

    const y = groundHeightAt(x, z);
    validTreePositions.push({
      x,
      y: y - 0.12, // slightly seated into slope so never floating
      z,
      scale: 0.82 + nextRand() * 0.44,
      rot: nextRand() * Math.PI * 2,
      tint: 0.84 + nextRand() * 0.3,
    });
  }

  const count = validTreePositions.length;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const folLowInst = new THREE.InstancedMesh(foliageLowGeo, foliageMat, count);
  const folTopInst = new THREE.InstancedMesh(foliageTopGeo, foliageMat, count);
  trunkInst.castShadow = true;
  folLowInst.castShadow = true;
  folTopInst.castShadow = true;
  trunkInst.receiveShadow = true;
  folLowInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  validTreePositions.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    folLowInst.setMatrixAt(i, dummy.matrix);
    folTopInst.setMatrixAt(i, dummy.matrix);

    col.setRGB(0.24 * p.tint, 0.39 * p.tint, 0.21 * p.tint);
    folLowInst.setColorAt(i, col);
    col.setRGB(0.28 * p.tint, 0.44 * p.tint, 0.24 * p.tint);
    folTopInst.setColorAt(i, col);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  folLowInst.instanceMatrix.needsUpdate = true;
  folTopInst.instanceMatrix.needsUpdate = true;
  if (folLowInst.instanceColor) folLowInst.instanceColor.needsUpdate = true;
  if (folTopInst.instanceColor) folTopInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  folLowInst.computeBoundingSphere();
  folTopInst.computeBoundingSphere();
  root.add(trunkInst, folLowInst, folTopInst);
  vegetationMeshes.push(trunkInst, folLowInst, folTopInst);

  // Instanced Appalachian granite rocks along ridge, shoreline & trails
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.95, 1));
  const rockInst = new THREE.InstancedMesh(rockGeo, matLib.getMaterial('rock'), rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  for (let i = 0; i < rockCount; i++) {
    const ang = nextRand() * Math.PI * 2;
    const r = i < 20 ? WATER_POND_CENTER.radius + 1.2 + nextRand() * 3.5 : 22 + nextRand() * 68;
    const x = i < 20 ? WATER_POND_CENTER.x + Math.cos(ang) * r : Math.cos(ang) * r;
    const z = i < 20 ? WATER_POND_CENTER.z + Math.sin(ang) * r : Math.sin(ang) * r;
    const y = groundHeightAt(x, z);
    dummy.position.set(x, y + 0.15, z);
    dummy.rotation.set(nextRand() * 3, nextRand() * 3, nextRand() * 3);
    dummy.scale.set(0.65 + nextRand() * 1.4, 0.45 + nextRand() * 0.85, 0.65 + nextRand() * 1.3);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  root.add(rockInst);
  vegetationMeshes.push(rockInst);

  // --- 10. FACILITY PERIMETER FLOODLIGHTS (for Dusk/Night visibility, capped <= 4 PointLights!) ---
  const lightPositions: Array<[number, number, number]> = [
    [0, 6.5, -10], // Command tower front
    [-16, 4.4, 2], // Character studio entrance
    [16, 4.4, 2], // Gunsmith entrance
    [-22, 4.2, -17], // Material lab entrance
  ];
  for (const [lx, ly, lz] of lightPositions) {
    const pl = new THREE.PointLight(0xffdfb0, 0, 26, 1.8);
    pl.position.set(lx, ly, lz);
    root.add(pl);
    perimeterLights.push(pl);
  }

  // --- 11. TALL MILITARY FLAGPOLE WITH ANIMATED WAVING AMERICAN FLAG ---
  const flagGroup = new THREE.Group();
  const flagBaseX = 9.2;
  const flagBaseZ = -7.5;
  const flagBaseY = groundHeightAt(flagBaseX, flagBaseZ);
  flagGroup.position.set(flagBaseX, flagBaseY, flagBaseZ);

  const flagPedestal = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.62, 0.78, 0.55, 12)),
    concreteMat
  );
  flagPedestal.position.y = 0.275;
  const flagPole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.11, 9.6, 10)),
    metalMat
  );
  flagPole.position.y = 5.0;
  flagPole.castShadow = true;
  const flagFinial = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.14, 10, 10)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xd8b25c, metalness: 0.85, roughness: 0.25 }))
  );
  flagFinial.position.y = 9.88;
  flagGroup.add(flagPedestal, flagPole, flagFinial);

  const usFlagTex = createFullUsFlagTexture();
  texs.push(usFlagTex);
  const flagClothGeo = trackGeo(new THREE.PlaneGeometry(4.1, 2.2, 18, 8));
  // Shift geometry so left hoist edge sits at x = 0 attached to flagpole
  flagClothGeo.translate(2.05, 0, 0);
  const flagClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: usFlagTex,
      roughness: 0.76,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const flagClothMesh = new THREE.Mesh(flagClothGeo, flagClothMat);
  flagClothMesh.position.set(0.08, 8.4, 0);
  flagClothMesh.rotation.y = -0.35;
  flagClothMesh.castShadow = true;
  flagGroup.add(flagClothMesh);
  root.add(flagGroup);

  const flagPosAttr = flagClothGeo.attributes.position as THREE.BufferAttribute;
  const flagBaseXArr = new Float32Array(flagPosAttr.count);
  const flagBaseYArr = new Float32Array(flagPosAttr.count);
  for (let i = 0; i < flagPosAttr.count; i++) {
    flagBaseXArr[i] = flagPosAttr.getX(i);
    flagBaseYArr[i] = flagPosAttr.getY(i);
  }

  // --- 12. ORBITING UH-60 BLACK HAWK TACTICAL HELICOPTER (Matches Intro Video & Menu References!) ---
  const heliGroup = new THREE.Group();
  heliGroup.name = 'UH60_BlackHawk';
  const heliMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262b26, metalness: 0.42, roughness: 0.56 }));
  const heliDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x141718, metalness: 0.65, roughness: 0.42 }));
  const heliGlassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c3242, metalness: 0.75, roughness: 0.14 }));

  // Sculpted main fuselage cabin + sloped nose radome
  const heliBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 1.85, 6.4)), heliMat);
  const heliNose = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.18, 2.5, 8)).rotateX(Math.PI / 2), heliMat);
  heliNose.scale.set(0.96, 0.78, 1);
  heliNose.position.set(0, -0.22, 4.3);
  const heliCockpit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.05, 0.92, 1.9)), heliGlassMat);
  heliCockpit.position.set(0, 0.25, 3.0);
  heliCockpit.rotation.x = 0.24;

  // Twin turbine engine nacelles flanking rotor mast
  for (const sx of [-1.05, 1.05]) {
    const nacelle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 3.2, 10)).rotateX(Math.PI / 2), heliDarkMat);
    nacelle.position.set(sx, 1.08, 0.4);
    const wheelStrut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6)), heliDarkMat);
    wheelStrut.position.set(sx * 1.15, -1.15, 1.8);
    wheelStrut.rotation.z = sx * 0.25;
    const wheel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10)).rotateZ(Math.PI / 2), heliDarkMat);
    wheel.position.set(sx * 1.32, -1.55, 1.8);
    heliGroup.add(nacelle, wheelStrut, wheel);
  }

  // Tapered tail boom + angled vertical fin + horizontal stabilator
  const tailBoom = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.34, 0.72, 7.6, 10)).rotateX(Math.PI / 2), heliMat);
  tailBoom.position.set(0, 0.22, -6.5);
  const tailFin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 2.4, 1.35)), heliMat);
  tailFin.position.set(0, 1.15, -10.1);
  tailFin.rotation.x = -0.32;
  const tailStab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.16, 0.85)), heliMat);
  tailStab.position.set(0, -0.05, -9.8);

  // Rotor mast + 4-blade main rotor + 4-blade tail rotor
  const rotorMast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.32, 0.85, 10)), heliDarkMat);
  rotorMast.position.set(0, 1.35, 0.5);
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.78, 0.5);
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.05, 12.6)), heliDarkMat);
    blade.rotation.y = (b * Math.PI) / 2;
    mainRotor.add(blade);
  }
  // Subtle spinning rotor blur disc
  const rotorDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(6.3, 24)).rotateX(-Math.PI / 2),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x1d2022, transparent: true, opacity: 0.22, side: THREE.DoubleSide }))
  );
  mainRotor.add(rotorDisc);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.34, 1.9, -10.35);
  for (let b = 0; b < 4; b++) {
    const tBlade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.16, 2.3)), heliDarkMat);
    tBlade.rotation.x = (b * Math.PI) / 2;
    tailRotor.add(tBlade);
  }

  // Subtle navigation anti-collision beacons
  const navRed = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 6, 6)), trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b2f })));
  navRed.position.set(-1.35, -0.4, 2.2);
  const navGreen = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 6, 6)), trackMat(new THREE.MeshBasicMaterial({ color: 0x4be37a })));
  navGreen.position.set(1.35, -0.4, 2.2);

  heliGroup.add(heliBody, heliNose, heliCockpit, tailBoom, tailFin, tailStab, rotorMast, mainRotor, tailRotor, navRed, navGreen);
  heliGroup.scale.setScalar(0.88);
  root.add(heliGroup);

  // --- 13. GOLDEN SUNRISE HORIZON GLOW DISC (For Menu & Dawn Atmosphere) ---
  const sunGlowC = document.createElement('canvas');
  sunGlowC.width = 256;
  sunGlowC.height = 256;
  const sgCtx = sunGlowC.getContext('2d')!;
  const sg = sgCtx.createRadialGradient(128, 128, 6, 128, 128, 128);
  sg.addColorStop(0.0, 'rgba(255, 250, 232, 1.0)');
  sg.addColorStop(0.16, 'rgba(255, 212, 132, 0.92)');
  sg.addColorStop(0.45, 'rgba(244, 146, 64, 0.42)');
  sg.addColorStop(1.0, 'rgba(244, 146, 64, 0.0)');
  sgCtx.fillStyle = sg;
  sgCtx.fillRect(0, 0, 256, 256);
  const sunGlowTex = new THREE.CanvasTexture(sunGlowC);
  sunGlowTex.colorSpace = THREE.SRGBColorSpace;
  texs.push(sunGlowTex);

  const sunriseDisc = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(42, 42)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: sunGlowTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    )
  );
  sunriseDisc.position.set(16, 18, -96);
  sunriseDisc.visible = false;
  root.add(sunriseDisc);

  return {
    root,
    shootables,
    targetsByUuid,
    rangeTargets,
    streamedInteriors,
    waterStreamMesh,
    waterPondMesh,
    perimeterLights,
    overlookBeacon,
    sunriseDisc,
    vegetationMeshes,
    update(dt, elapsed, playerPos, interiorStreaming, viewDistance) {
      // Animate stream flow UV & pond subtle shimmer
      const sMap = (waterStreamMesh.material as THREE.MeshStandardMaterial).map;
      if (sMap) {
        sMap.offset.y = -(elapsed * 0.42) % 1;
      }
      const pMap = (waterPondMesh.material as THREE.MeshStandardMaterial).map;
      if (pMap) {
        pMap.offset.x = Math.sin(elapsed * 0.35) * 0.06;
        pMap.offset.y = Math.cos(elapsed * 0.28) * 0.06;
      }

      // Animate waving US Flag cloth
      for (let i = 0; i < flagPosAttr.count; i++) {
        const bx = flagBaseXArr[i];
        const by = flagBaseYArr[i];
        const pinFactor = Math.min(1, bx / 3.8);
        const wave =
          Math.sin(bx * 2.1 - elapsed * 4.4) * 0.24 * pinFactor +
          Math.cos(bx * 3.6 + by * 1.4 - elapsed * 6.2) * 0.09 * pinFactor;
        flagPosAttr.setZ(i, wave);
      }
      flagPosAttr.needsUpdate = true;
      flagClothGeo.computeVertexNormals();

      // Animate orbiting UH-60 Black Hawk helicopter visibly over Command Tower & ridge
      const heliAngle = elapsed * 0.14 + 0.15;
      const orbitCenterX = 5.5;
      const orbitCenterZ = -26;
      const rx = 8.5;
      const rz = 4.5;
      const hx = orbitCenterX + Math.cos(heliAngle) * rx;
      const hz = orbitCenterZ + Math.sin(heliAngle) * rz;
      const hy = 15.8 + Math.sin(elapsed * 0.7) * 0.65;
      const nextAngle = heliAngle + 0.28;
      const nx = orbitCenterX + Math.cos(nextAngle) * rx;
      const nz = orbitCenterZ + Math.sin(nextAngle) * rz;
      heliGroup.position.set(hx, hy, hz);
      heliGroup.lookAt(nx, hy, nz);
      heliGroup.rotateX(0.07); // Slight natural forward cruise pitch
      heliGroup.rotateZ(-0.11); // Realistic slight inward bank during patrol orbit
      mainRotor.rotation.y += dt * 26;
      tailRotor.rotation.x += dt * 38;

      // Reactive target hit-rocking animation
      for (const rt of rangeTargets) {
        if (rt.hitAnim > 0.001) {
          rt.hitAnim = Math.max(0, rt.hitAnim - dt * 2.8);
          rt.mesh.rotation.x = rt.baseRotX - Math.sin(rt.hitAnim * Math.PI) * 0.52;
        } else {
          rt.mesh.rotation.x = rt.baseRotX;
        }
      }

      // Hybrid interior streaming based on distance to player
      let activeInteriors = 0;
      const effectiveRadius = Math.min(54, viewDistance * 0.45);
      for (const si of streamedInteriors) {
        const visible = !interiorStreaming || playerPos.distanceTo(si.center) <= Math.max(si.streamRadius, effectiveRadius);
        si.group.visible = visible;
        if (visible) activeInteriors++;
      }

      // Overlook beacon slow rotation
      overlookBeacon.rotation.y = elapsed * 1.2;

      return activeInteriors;
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
