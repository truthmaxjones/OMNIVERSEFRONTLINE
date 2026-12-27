import * as THREE from 'three';
import {
  CamAppearance,
  CharacterAnimPreset,
  FacialExpression,
} from '../../types/game';

function createSkinTexture(baseHex: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  // Subtle skin micro-variation, warm undertones, shaved-scalp stubble hint
  for (let i = 0; i < 1600; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    const warm = i % 3 === 0 ? 'rgba(180,95,75,0.045)' : 'rgba(60,38,28,0.035)';
    ctx.fillStyle = warm;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBeardTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6c2f17';
  ctx.fillRect(0, 0, size, size);
  const shades = ['#8c3f1d', '#7a3518', '#54220f', '#a15027', '#612a14'];
  for (let i = 0; i < 1400; i++) {
    const x = ((i * 59) % size);
    const y = ((i * 97) % size);
    ctx.strokeStyle = shades[i % shades.length];
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 5) - 2) * 1.4, y + 10 + (i % 8));
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFabricTexture(baseHex: string, camo: boolean): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (camo) {
    const patches = ['#5e5842', '#3f4734', '#7a6f54', '#2e3328', '#8d8064'];
    for (let i = 0; i < 55; i++) {
      ctx.fillStyle = patches[i % patches.length];
      ctx.globalAlpha = 0.72;
      const x = (i * 83) % size;
      const y = (i * 47) % size;
      ctx.beginPath();
      ctx.ellipse(x, y, 16 + (i % 24), 10 + (i % 16), (i % 7) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Ripstop weave grid
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 1;
  for (let p = 0; p < size; p += 8) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export interface CamRigAnimationInput {
  preset?: CharacterAnimPreset;
  moveSpeed: number; // m/s
  strafeSpeed: number;
  isGrounded: boolean;
  isAiming: boolean;
  waterDepth: number;
  recoilKick: number;
  interactTimer: number;
  weatherRain: boolean;
  gazeYaw?: number;
  gazePitch?: number;
}

export class CamJonesCharacter {
  public readonly root = new THREE.Group();
  public readonly weaponMount = new THREE.Group();
  public readonly skeletonGroup = new THREE.Group();

  // Articulated bone pivots
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly chest = new THREE.Group();
  private readonly neck = new THREE.Group();
  private readonly head = new THREE.Group();

  private readonly shoulderL = new THREE.Group();
  private readonly elbowL = new THREE.Group();
  private readonly handL = new THREE.Group();

  private readonly shoulderR = new THREE.Group();
  private readonly elbowR = new THREE.Group();
  private readonly handR = new THREE.Group();

  private readonly hipL = new THREE.Group();
  private readonly kneeL = new THREE.Group();
  private readonly ankleL = new THREE.Group();

  private readonly hipR = new THREE.Group();
  private readonly kneeR = new THREE.Group();
  private readonly ankleR = new THREE.Group();

  // Facial parts for expression, eye movement & blinking
  private readonly eyeL = new THREE.Group();
  private readonly eyeR = new THREE.Group();
  private readonly eyelidL = new THREE.Mesh();
  private readonly eyelidR = new THREE.Mesh();
  private readonly browL = new THREE.Mesh();
  private readonly browR = new THREE.Mesh();
  private readonly mouthUpper = new THREE.Mesh();
  private readonly mouthLower = new THREE.Mesh();

  // Customizable visual groups & materials
  private readonly glassesGroup = new THREE.Group();
  private readonly beardFullGroup = new THREE.Group();
  private readonly beardTrimExtra = new THREE.Group();
  private readonly vestGroup = new THREE.Group();
  private readonly commsHeadsetGroup = new THREE.Group();
  private readonly capGroup = new THREE.Group();
  private readonly watchMesh: THREE.Mesh;

  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly beardMat: THREE.MeshStandardMaterial;
  private readonly glassesFrameMat: THREE.MeshStandardMaterial;
  private readonly shirtMat: THREE.MeshStandardMaterial;
  private readonly vestMat: THREE.MeshStandardMaterial;
  private readonly pantsMat: THREE.MeshStandardMaterial;
  private readonly glovesMat: THREE.MeshStandardMaterial;
  private readonly bootsMat: THREE.MeshStandardMaterial;

  private readonly disposableTextures: THREE.Texture[] = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  private appearance: CamAppearance;
  private gaitPhase = 0;
  private elapsed = 0;
  private blinkTimer = 2.6;
  private blinkAmount = 0;

  // Smoothed pose parameters to guarantee zero snapping
  private posePelvisY = 0.96;
  private posePelvisPitch = 0;
  private poseSpinePitch = 0;
  private poseSpineYaw = 0;
  private poseHeadPitch = 0;
  private poseHeadYaw = 0;

  constructor(initialAppearance: CamAppearance, isSoftwareGl: boolean) {
    this.appearance = { ...initialAppearance };
    this.root.name = 'CamJonesRoot';

    // Materials
    const skinTex = createSkinTexture('#d9ab90');
    const beardTex = createBeardTexture();
    const shirtTex = createFabricTexture('#4a5442', false);
    const pantsTex = createFabricTexture('#7d715c', false);
    this.disposableTextures.push(skinTex, beardTex, shirtTex, pantsTex);

    this.skinMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: skinTex,
        color: 0xffffff,
        roughness: 0.62,
        metalness: 0.02,
      })
    );
    this.beardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: beardTex,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.02,
      })
    );
    this.glassesFrameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x16181a,
        roughness: 0.28,
        metalness: 0.35,
      })
    );
    this.shirtMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: shirtTex,
        color: 0xffffff,
        roughness: 0.82,
        metalness: 0.04,
      })
    );
    this.vestMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8f7c5e,
        roughness: 0.84,
        metalness: 0.05,
      })
    );
    this.pantsMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: pantsTex,
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.02,
      })
    );
    this.glovesMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1f2225,
        roughness: 0.72,
        metalness: 0.08,
      })
    );
    this.bootsMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8d7557,
        roughness: 0.86,
        metalness: 0.05,
      })
    );

    const darkGearMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.6, metalness: 0.28 })
    );
    const soleMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.9, metalness: 0.04 })
    );
    const lensMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xdbeeff,
        roughness: 0.06,
        metalness: 0.05,
        transparent: true,
        opacity: isSoftwareGl ? 0.28 : 0.24,
        depthWrite: false,
      })
    );

    // Hierarchy wiring (bottom-center pivot at y=0, total height ~1.82m)
    this.pelvis.position.set(0, 0.96, 0);
    this.root.add(this.pelvis);

    this.spine.position.set(0, 0.08, 0);
    this.pelvis.add(this.spine);

    this.chest.position.set(0, 0.22, 0);
    this.spine.add(this.chest);

    this.neck.position.set(0, 0.25, 0.01);
    this.chest.add(this.neck);

    this.head.position.set(0, 0.1, 0.01);
    this.neck.add(this.head);

    // --- PELVIS & BELT ---
    const pelvisGeo = this.trackGeo(new THREE.BoxGeometry(0.34, 0.17, 0.22));
    const pelvisMesh = new THREE.Mesh(pelvisGeo, this.pantsMat);
    this.pelvis.add(pelvisMesh);

    const beltMesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.36, 0.05, 0.24)), darkGearMat);
    beltMesh.position.y = 0.065;
    this.pelvis.add(beltMesh);

    const buckleMesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.075, 0.055, 0.03)), darkGearMat);
    buckleMesh.position.set(0, 0.065, 0.125);
    this.pelvis.add(buckleMesh);

    // Sidearm holster on right hip
    const holster = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.055, 0.16, 0.09)), darkGearMat);
    holster.position.set(-0.2, -0.05, 0.02);
    this.pelvis.add(holster);

    // --- TORSO / ATHLETIC CHEST ---
    const waistMesh = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.155, 0.165, 0.22, 14)), this.shirtMat);
    waistMesh.scale.set(1.08, 1, 0.72);
    waistMesh.position.y = 0.11;
    this.spine.add(waistMesh);

    const chestMesh = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.195, 0.16, 0.28, 16)), this.shirtMat);
    chestMesh.scale.set(1.14, 1, 0.72);
    chestMesh.position.y = 0.12;
    this.chest.add(chestMesh);

    // Sculpted trapezius / collar transition
    const trapsMesh = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.09, 0.185, 0.08, 14)), this.shirtMat);
    trapsMesh.scale.set(1.15, 1, 0.7);
    trapsMesh.position.y = 0.26;
    this.chest.add(trapsMesh);

    // --- TACTICAL PLATE CARRIER / VEST ---
    const plateFront = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.31, 0.34, 0.06)), this.vestMat);
    plateFront.position.set(0, 0.11, 0.13);
    this.vestGroup.add(plateFront);

    const plateBack = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.31, 0.35, 0.065)), this.vestMat);
    plateBack.position.set(0, 0.11, -0.13);
    this.vestGroup.add(plateBack);

    // Cummerbund sides
    for (const side of [-1, 1]) {
      const sideStrap = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.16, 0.26)), this.vestMat);
      sideStrap.position.set(side * 0.185, 0.02, 0);
      this.vestGroup.add(sideStrap);

      const shoulderPad = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.08, 0.045, 0.22)), this.vestMat);
      shoulderPad.position.set(side * 0.145, 0.275, 0);
      this.vestGroup.add(shoulderPad);
    }

    // Triple magazine pouches on front plate
    for (let i = -1; i <= 1; i++) {
      const pouch = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.072, 0.135, 0.045)), this.vestMat);
      pouch.position.set(i * 0.088, 0.02, 0.17);
      this.vestGroup.add(pouch);

      const flap = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.076, 0.032, 0.05)), darkGearMat);
      flap.position.set(i * 0.088, 0.075, 0.172);
      this.vestGroup.add(flap);
    }

    // Admin chest patch + tactical radio & whip antenna
    const patch = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.11, 0.055, 0.012)), darkGearMat);
    patch.position.set(0, 0.19, 0.164);
    this.vestGroup.add(patch);

    const radio = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.055, 0.13, 0.04)), darkGearMat);
    radio.position.set(0.165, 0.13, -0.07);
    this.vestGroup.add(radio);

    const antenna = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.004, 0.005, 0.28, 6)), darkGearMat);
    antenna.position.set(0.175, 0.31, -0.08);
    antenna.rotation.z = -0.12;
    this.vestGroup.add(antenna);

    this.chest.add(this.vestGroup);

    // --- NECK & CAM JONES SCULPTED HEAD ---
    const neckMesh = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.058, 0.068, 0.12, 12)), this.skinMat);
    neckMesh.position.y = 0.04;
    this.neck.add(neckMesh);

    // Cranium (bald/shaved athletic skull proportions)
    const craniumGeo = this.trackGeo(new THREE.SphereGeometry(0.112, 22, 18));
    const cranium = new THREE.Mesh(craniumGeo, this.skinMat);
    cranium.scale.set(0.93, 1.08, 1.02);
    cranium.position.set(0, 0.1, -0.006);
    this.head.add(cranium);

    // Strong jaw & chin foundation
    const jawMesh = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.088, 0.068, 0.095, 14)), this.skinMat);
    jawMesh.scale.set(0.96, 1, 0.94);
    jawMesh.position.set(0, 0.025, 0.018);
    this.head.add(jawMesh);

    // Brow ridge & cheekbones
    const browRidge = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.145, 0.026, 0.045)), this.skinMat);
    browRidge.position.set(0, 0.118, 0.088);
    this.head.add(browRidge);

    // Nose bridge & tip
    const noseBridge = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.024, 0.046, 0.032)), this.skinMat);
    noseBridge.position.set(0, 0.082, 0.108);
    noseBridge.rotation.x = -0.22;
    this.head.add(noseBridge);

    const noseTip = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.015, 10, 8)), this.skinMat);
    noseTip.scale.set(1.1, 0.85, 0.95);
    noseTip.position.set(0, 0.062, 0.118);
    this.head.add(noseTip);

    // Ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.024, 10, 8)), this.skinMat);
      ear.scale.set(0.45, 1.25, 0.82);
      ear.position.set(side * 0.104, 0.084, -0.006);
      this.head.add(ear);
    }

    // Detailed Eyes (Sclera, Iris, Pupil, Animated Eyelids)
    const scleraMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf2eee9, roughness: 0.25 }));
    const irisMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x4f3d2b, roughness: 0.15 }));
    const pupilMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.05 }));

    const buildEye = (group: THREE.Group, xPos: number) => {
      group.position.set(xPos, 0.098, 0.096);
      const ball = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.0135, 12, 10)), scleraMat);
      group.add(ball);
      const iris = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(0.0072, 12)), irisMat);
      iris.position.z = 0.0132;
      group.add(iris);
      const pupil = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(0.0038, 10)), pupilMat);
      pupil.position.z = 0.0137;
      group.add(pupil);
      this.head.add(group);
    };
    buildEye(this.eyeL, 0.036);
    buildEye(this.eyeR, -0.036);

    // Animated Eyelids
    this.eyelidL.geometry = this.trackGeo(new THREE.BoxGeometry(0.032, 0.016, 0.018));
    this.eyelidL.material = this.skinMat;
    this.eyelidL.position.set(0.036, 0.111, 0.102);
    this.head.add(this.eyelidL);

    this.eyelidR.geometry = this.trackGeo(new THREE.BoxGeometry(0.032, 0.016, 0.018));
    this.eyelidR.material = this.skinMat;
    this.eyelidR.position.set(-0.036, 0.111, 0.102);
    this.head.add(this.eyelidR);

    // Expressive Auburn Eyebrows
    const browGeo = this.trackGeo(new THREE.BoxGeometry(0.038, 0.0085, 0.014));
    this.browL.geometry = browGeo;
    this.browL.material = this.beardMat;
    this.browL.position.set(0.037, 0.121, 0.106);
    this.head.add(this.browL);

    this.browR.geometry = browGeo;
    this.browR.material = this.beardMat;
    this.browR.position.set(-0.037, 0.121, 0.106);
    this.head.add(this.browR);

    // Mouth, Lips & Subtle Teeth
    const lipMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xa96d5e, roughness: 0.55 }));
    const teethMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe9e4d9, roughness: 0.3 }));
    const teeth = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.034, 0.007, 0.01)), teethMat);
    teeth.position.set(0, 0.035, 0.098);
    this.head.add(teeth);

    this.mouthUpper.geometry = this.trackGeo(new THREE.BoxGeometry(0.044, 0.008, 0.014));
    this.mouthUpper.material = lipMat;
    this.mouthUpper.position.set(0, 0.039, 0.101);
    this.head.add(this.mouthUpper);

    this.mouthLower.geometry = this.trackGeo(new THREE.BoxGeometry(0.04, 0.009, 0.014));
    this.mouthLower.material = lipMat;
    this.mouthLower.position.set(0, 0.029, 0.101);
    this.head.add(this.mouthLower);

    // --- LAYERED REDDISH-BROWN / AUBURN BEARD & CONNECTED MUSTACHE ---
    // Mustache (connected left & right wings curving into beard)
    for (const side of [-1, 1]) {
      const stacheWing = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.038, 0.015, 0.022)), this.beardMat);
      stacheWing.position.set(side * 0.022, 0.047, 0.104);
      stacheWing.rotation.z = side * -0.22;
      stacheWing.rotation.y = side * -0.24;
      this.beardFullGroup.add(stacheWing);

      // Cheekbeard side layers tapering cleanly along jawline
      const cheekUpper = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.032, 0.068, 0.078)), this.beardMat);
      cheekUpper.position.set(side * 0.088, 0.036, 0.038);
      cheekUpper.rotation.y = side * 0.25;
      this.beardFullGroup.add(cheekUpper);

      const jawLayer = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.044, 12, 10)), this.beardMat);
      jawLayer.scale.set(0.85, 1.05, 1.15);
      jawLayer.position.set(side * 0.062, -0.006, 0.064);
      this.beardFullGroup.add(jawLayer);
    }

    // Core sculpted chin beard mass (layered organic profile)
    const chinCore = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.062, 14, 12)), this.beardMat);
    chinCore.scale.set(1.12, 1.05, 0.88);
    chinCore.position.set(0, -0.015, 0.072);
    this.beardFullGroup.add(chinCore);

    const soulPatch = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.024, 0.018, 0.018)), this.beardMat);
    soulPatch.position.set(0, 0.017, 0.105);
    this.beardFullGroup.add(soulPatch);

    // Extra lower volume for full / heavy rugged beard styles
    const lowerBeardTaper = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.064, 0.078, 12)), this.beardMat);
    lowerBeardTaper.rotation.x = Math.PI;
    lowerBeardTaper.scale.set(1.1, 1, 0.78);
    lowerBeardTaper.position.set(0, -0.062, 0.068);
    this.beardTrimExtra.add(lowerBeardTaper);

    for (const side of [-1, 1]) {
      const tuft = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.032, 10, 8)), this.beardMat);
      tuft.scale.set(0.95, 1.25, 0.85);
      tuft.position.set(side * 0.038, -0.046, 0.072);
      this.beardTrimExtra.add(tuft);
    }
    this.beardFullGroup.add(this.beardTrimExtra);
    this.head.add(this.beardFullGroup);

    // --- OPTIONAL BLACK RECTANGULAR GLASSES ---
    const buildRim = (xPos: number) => {
      const rimGroup = new THREE.Group();
      rimGroup.position.set(xPos, 0.098, 0.116);
      const topBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.048, 0.005, 0.005)), this.glassesFrameMat);
      topBar.position.y = 0.015;
      const botBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.046, 0.0045, 0.005)), this.glassesFrameMat);
      botBar.position.y = -0.015;
      const leftBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.0045, 0.032, 0.005)), this.glassesFrameMat);
      leftBar.position.x = -0.023;
      const rightBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.0045, 0.032, 0.005)), this.glassesFrameMat);
      rightBar.position.x = 0.023;
      const lens = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.042, 0.027)), lensMat);
      lens.renderOrder = 3;
      rimGroup.add(topBar, botBar, leftBar, rightBar, lens);
      return rimGroup;
    };
    this.glassesGroup.add(buildRim(0.037), buildRim(-0.037));

    const bridge = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.028, 0.0045, 0.005)), this.glassesFrameMat);
    bridge.position.set(0, 0.104, 0.116);
    this.glassesGroup.add(bridge);

    for (const side of [-1, 1]) {
      const temple = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.0045, 0.005, 0.125)), this.glassesFrameMat);
      temple.position.set(side * 0.064 + side * 0.022, 0.103, 0.056);
      temple.rotation.y = side * -0.18;
      this.glassesGroup.add(temple);
    }
    this.head.add(this.glassesGroup);

    // --- OPTIONAL HEADGEAR (Comms Headset / Tactical Cap) ---
    const band = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.114, 0.011, 8, 18, Math.PI)), darkGearMat);
    band.position.set(0, 0.105, -0.004);
    this.commsHeadsetGroup.add(band);
    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.028, 12)), darkGearMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.116, 0.088, -0.006);
      this.commsHeadsetGroup.add(cup);
    }
    const boomMic = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.003, 0.003, 0.11, 6)), darkGearMat);
    boomMic.rotation.x = Math.PI / 2;
    boomMic.rotation.z = 0.35;
    boomMic.position.set(0.08, 0.045, 0.075);
    this.commsHeadsetGroup.add(boomMic);
    this.head.add(this.commsHeadsetGroup);

    const capDome = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.116, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)), this.vestMat);
    capDome.scale.set(0.95, 0.92, 1.05);
    capDome.position.set(0, 0.125, -0.004);
    const capBrim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.008, 0.11)), this.vestMat);
    capBrim.position.set(0, 0.145, 0.115);
    capBrim.rotation.x = 0.12;
    this.capGroup.add(capDome, capBrim);
    this.head.add(this.capGroup);

    // --- ARMS (Athletic biceps, forearms, fitted tactical gloves & wrist watch) ---
    const buildArm = (
      side: 1 | -1,
      shoulder: THREE.Group,
      elbow: THREE.Group,
      hand: THREE.Group
    ) => {
      shoulder.position.set(side * 0.245, 0.21, 0);
      this.chest.add(shoulder);

      const deltoid = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.068, 12, 10)), this.shirtMat);
      shoulder.add(deltoid);

      const upperArm = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.056, 0.048, 0.27, 12)), this.shirtMat);
      upperArm.position.y = -0.14;
      shoulder.add(upperArm);

      elbow.position.set(0, -0.28, 0);
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.046, 0.036, 0.25, 12)), this.shirtMat);
      forearm.position.y = -0.125;
      elbow.add(forearm);

      hand.position.set(0, -0.26, 0);
      elbow.add(hand);

      const palm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.046, 0.085, 0.076)), this.glovesMat);
      palm.position.y = -0.035;
      hand.add(palm);

      const knuckleGuard = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.022, 0.072)), darkGearMat);
      knuckleGuard.position.set(side * 0.006, -0.045, 0.01);
      hand.add(knuckleGuard);
    };

    buildArm(1, this.shoulderL, this.elbowL, this.handL);
    buildArm(-1, this.shoulderR, this.elbowR, this.handR);

    // Tactical watch on left wrist
    this.watchMesh = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.041, 0.041, 0.024, 12)), darkGearMat);
    this.watchMesh.position.set(0, -0.225, 0);
    this.elbowL.add(this.watchMesh);

    // Weapon mount attached to right hand
    this.weaponMount.position.set(0, -0.05, 0.04);
    this.handR.add(this.weaponMount);

    // --- LEGS & COMBAT BOOTS (Bottom-center foot sole touches y = 0.0!) ---
    const buildLeg = (
      side: 1 | -1,
      hip: THREE.Group,
      knee: THREE.Group,
      ankle: THREE.Group
    ) => {
      hip.position.set(side * 0.105, -0.06, 0);
      this.pelvis.add(hip);

      const thigh = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.086, 0.068, 0.42, 12)), this.pantsMat);
      thigh.position.y = -0.21;
      hip.add(thigh);

      const cargoPocket = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.032, 0.14, 0.11)), this.pantsMat);
      cargoPocket.position.set(side * 0.072, -0.22, 0);
      hip.add(cargoPocket);

      knee.position.set(0, -0.43, 0);
      hip.add(knee);

      const kneePad = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.095, 0.105, 0.042)), darkGearMat);
      kneePad.position.set(0, -0.01, 0.062);
      knee.add(kneePad);

      const shin = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.062, 0.048, 0.37, 12)), this.pantsMat);
      shin.position.y = -0.19;
      knee.add(shin);

      ankle.position.set(0, -0.38, 0);
      knee.add(ankle);

      // Boot upper shaft
      const bootShaft = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.052, 0.054, 0.11, 10)), this.bootsMat);
      bootShaft.position.set(0, -0.02, 0);
      ankle.add(bootShaft);

      // Boot vamp & toe box
      const bootFoot = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 0.072, 0.24)), this.bootsMat);
      bootFoot.position.set(0, -0.046, 0.058);
      ankle.add(bootFoot);

      // Rugged rubber sole bottom sitting precisely at y = -0.09 relative to ankle (0.96 - 0.06 - 0.43 - 0.38 - 0.09 = 0.00!)
      const bootSole = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.106, 0.026, 0.252)), soleMat);
      bootSole.position.set(0, -0.077, 0.058);
      ankle.add(bootSole);
    };

    buildLeg(1, this.hipL, this.kneeL, this.ankleL);
    buildLeg(-1, this.hipR, this.kneeR, this.ankleR);

    // Enable shadow casting/receiving on body meshes
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    // Build skeleton visualization overlay for Character Workshop
    this.buildSkeletonOverlay();
    this.skeletonGroup.visible = false;
    this.pelvis.add(this.skeletonGroup);

    // Apply initial appearance
    this.applyAppearance(initialAppearance);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposableMaterials.push(m);
    return m;
  }

  private buildSkeletonOverlay(): void {
    const jointMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xe8b24c, depthTest: false, transparent: true, opacity: 0.92 })
    );
    const boneMat = this.trackMat(
      new THREE.LineBasicMaterial({ color: 0x58d4b4, depthTest: false, transparent: true, opacity: 0.9 })
    );
    const jointGeo = this.trackGeo(new THREE.SphereGeometry(0.024, 8, 8));

    const points: Array<[number, number, number]> = [
      [0, 0, 0], // pelvis
      [0, 0.28, 0], // spine
      [0, 0.56, 0], // chest/neck
      [0, 0.72, 0], // head
      [0.24, 0.5, 0], // shoulder L
      [0.24, 0.22, 0], // elbow L
      [0.24, -0.04, 0], // hand L
      [-0.24, 0.5, 0], // shoulder R
      [-0.24, 0.22, 0], // elbow R
      [-0.24, -0.04, 0], // hand R
      [0.11, -0.06, 0], // hip L
      [0.11, -0.49, 0], // knee L
      [0.11, -0.87, 0], // ankle L
      [-0.11, -0.06, 0], // hip R
      [-0.11, -0.49, 0], // knee R
      [-0.11, -0.87, 0], // ankle R
    ];

    for (const [x, y, z] of points) {
      const m = new THREE.Mesh(jointGeo, jointMat);
      m.position.set(x, y, z);
      m.renderOrder = 20;
      this.skeletonGroup.add(m);
    }

    const edges: Array<[number, number]> = [
      [0, 1], [1, 2], [2, 3],
      [2, 4], [4, 5], [5, 6],
      [2, 7], [7, 8], [8, 9],
      [0, 10], [10, 11], [11, 12],
      [0, 13], [13, 14], [14, 15],
    ];
    const lineCoords: number[] = [];
    for (const [a, b] of edges) {
      lineCoords.push(...points[a], ...points[b]);
    }
    const lineGeo = this.trackGeo(new THREE.BufferGeometry());
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineCoords, 3));
    const lines = new THREE.LineSegments(lineGeo, boneMat);
    lines.renderOrder = 19;
    this.skeletonGroup.add(lines);
  }

  public setSkeletonVisible(visible: boolean): void {
    this.skeletonGroup.visible = visible;
  }

  public setThirdPersonVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public applyAppearance(appearance: CamAppearance): void {
    this.appearance = { ...appearance };

    // Skin tone
    const skinMap = {
      fair_warm: 0xf4d8c8,
      weathered_tan: 0xdfb89c,
      olive_field: 0xd0ac8c,
    };
    this.skinMat.color.setHex(skinMap[appearance.skinTone]);

    // Beard fullness & auburn shade
    this.beardTrimExtra.visible = appearance.beardStyle !== 'trimmed_auburn';
    this.beardFullGroup.scale.setScalar(appearance.beardStyle === 'heavy_rugged' ? 1.08 : 1.0);

    // Glasses toggle & frame finish
    this.glassesGroup.visible = appearance.glassesEnabled;
    const frameColors = {
      matte_black: 0x16181a,
      gunmetal: 0x454b52,
      tortoise: 0x4b2f1d,
    };
    this.glassesFrameMat.color.setHex(frameColors[appearance.glassesFrame]);

    // Headgear
    this.commsHeadsetGroup.visible = appearance.headgear === 'comms_headset';
    this.capGroup.visible = appearance.headgear === 'tactical_cap';

    // Shirt
    const shirtColors: Record<CamAppearance['shirtStyle'], { hex: string; camo: boolean }> = {
      combat_od: { hex: '#4a5540', camo: false },
      combat_multicam: { hex: '#6c664d', camo: true },
      henley_charcoal: { hex: '#2e3338', camo: false },
      field_tan: { hex: '#948369', camo: false },
    };
    const sc = shirtColors[appearance.shirtStyle];
    const newShirtTex = createFabricTexture(sc.hex, sc.camo);
    this.shirtMat.map?.dispose();
    this.shirtMat.map = newShirtTex;
    this.shirtMat.needsUpdate = true;
    this.disposableTextures.push(newShirtTex);

    // Vest
    this.vestGroup.visible = appearance.vestStyle !== 'none';
    const vestColors = {
      plate_carrier_coyote: 0x8f7a5a,
      plate_carrier_ranger: 0x45503f,
      chest_rig_black: 0x24272b,
      none: 0x8f7a5a,
    };
    this.vestMat.color.setHex(vestColors[appearance.vestStyle]);

    // Pants
    const pantsColors = {
      tactical_khaki: 0x9b8e75,
      tactical_ranger: 0x525c49,
      tactical_charcoal: 0x35393e,
    };
    this.pantsMat.color.setHex(pantsColors[appearance.pantsStyle]);

    // Gloves
    const gloveColors = {
      mechanix_black: 0x1e2124,
      coyote_leather: 0x876f52,
      fingerless_olive: 0x444d3c,
    };
    this.glovesMat.color.setHex(gloveColors[appearance.glovesStyle]);

    // Boots
    const bootColors = {
      coyote_suede: 0x8f7758,
      black_tactical: 0x202326,
      weathered_brown: 0x573b27,
    };
    this.bootsMat.color.setHex(bootColors[appearance.bootsStyle]);

    // Watch
    this.watchMesh.visible = appearance.watchAccessory;

    // Expression
    this.applyExpression(appearance.expression);
  }

  public applyExpression(expr: FacialExpression): void {
    // Reset neutral
    this.browL.position.y = 0.121;
    this.browR.position.y = 0.121;
    this.browL.rotation.z = 0;
    this.browR.rotation.z = 0;
    this.mouthUpper.position.y = 0.039;
    this.mouthLower.position.y = 0.029;
    this.mouthLower.rotation.z = 0;

    if (expr === 'focused') {
      this.browL.position.y = 0.118;
      this.browR.position.y = 0.118;
      this.browL.rotation.z = -0.14;
      this.browR.rotation.z = 0.14;
    } else if (expr === 'stern') {
      this.browL.position.y = 0.115;
      this.browR.position.y = 0.115;
      this.browL.rotation.z = -0.26;
      this.browR.rotation.z = 0.26;
      this.mouthLower.position.y = 0.031;
    } else if (expr === 'determined') {
      this.browL.position.y = 0.117;
      this.browR.position.y = 0.117;
      this.browL.rotation.z = -0.18;
      this.browR.rotation.z = 0.18;
      this.mouthLower.position.y = 0.026;
    } else if (expr === 'alert') {
      this.browL.position.y = 0.126;
      this.browR.position.y = 0.126;
      this.browL.rotation.z = 0.08;
      this.browR.rotation.z = -0.08;
    } else if (expr === 'relaxed') {
      this.browL.position.y = 0.123;
      this.browR.position.y = 0.123;
      this.mouthUpper.position.y = 0.04;
      this.mouthLower.position.y = 0.027;
    }
  }

  public update(dt: number, input: CamRigAnimationInput): void {
    const safeDt = Math.min(dt, 0.05);
    this.elapsed += safeDt;

    // Natural eye blinking
    this.blinkTimer -= safeDt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = 2.4 + (Math.sin(this.elapsed * 3.7) * 0.5 + 0.5) * 3.2;
    }
    const blinkWindow = this.blinkTimer < 0.13 ? Math.sin((this.blinkTimer / 0.13) * Math.PI) : 0;
    this.blinkAmount = THREE.MathUtils.damp(this.blinkAmount, blinkWindow, 24, safeDt);
    this.eyelidL.scale.y = 0.45 + this.blinkAmount * 1.45;
    this.eyelidR.scale.y = 0.45 + this.blinkAmount * 1.45;
    this.eyelidL.position.y = 0.111 - this.blinkAmount * 0.011;
    this.eyelidR.position.y = 0.111 - this.blinkAmount * 0.011;

    // Subtle eye gaze tracking
    const gazeY = THREE.MathUtils.clamp(input.gazeYaw ?? Math.sin(this.elapsed * 0.55) * 0.12, -0.25, 0.25);
    const gazeX = THREE.MathUtils.clamp(input.gazePitch ?? 0, -0.18, 0.18);
    this.eyeL.rotation.y = gazeY;
    this.eyeR.rotation.y = gazeY;
    this.eyeL.rotation.x = gazeX;
    this.eyeR.rotation.x = gazeX;

    // Determine effective mode from workshop preset or live gameplay movement
    const preset = input.preset;
    let targetPelvisY = 0.96;
    let targetPelvisPitch = 0;
    let targetSpinePitch = 0.03;
    let targetSpineYaw = 0;
    let targetHeadPitch = 0;
    let targetHeadYaw = 0;

    let legSwingL = 0;
    let legSwingR = 0;
    let kneeBendL = 0.06;
    let kneeBendR = 0.06;

    let armPitchL = -0.35;
    let armYawL = -0.24;
    let elbowBendL = -0.78;

    let armPitchR = -0.45;
    let armYawR = 0.12;
    let elbowBendR = -0.82;

    const breathe = Math.sin(this.elapsed * 2.1);
    this.chest.scale.z = 1 + breathe * 0.018;

    const speed =
      preset === 'walk'
        ? 2.2
        : preset === 'jog'
          ? 4.2
          : preset === 'sprint'
            ? 6.5
            : input.moveSpeed;

    const isSwimming = preset === 'swim' || input.waterDepth > 1.15;
    const isProne = preset === 'prone';
    const isCrouch = preset === 'crouch';
    const isKneel = preset === 'kneel';
    const isJump = preset === 'jump' || !input.isGrounded;
    const isInteract = preset === 'interact' || input.interactTimer > 0;
    const isAim = preset === 'weapon_aim' || input.isAiming;
    const isWeaponReady = preset === 'weapon_ready';
    const isWeatherReact = preset === 'weather_react' || (input.weatherRain && speed < 0.3 && !isAim);

    if (isSwimming) {
      this.gaitPhase += safeDt * 4.4;
      targetPelvisY = 0.62;
      targetPelvisPitch = 1.18;
      targetHeadPitch = -0.75;
      legSwingL = Math.sin(this.gaitPhase) * 0.48;
      legSwingR = -Math.sin(this.gaitPhase) * 0.48;
      kneeBendL = 0.35;
      kneeBendR = 0.35;
      armPitchL = -1.6 + Math.cos(this.gaitPhase) * 0.65;
      armPitchR = -1.6 - Math.cos(this.gaitPhase) * 0.65;
      elbowBendL = -0.5;
      elbowBendR = -0.5;
    } else if (isProne) {
      targetPelvisY = 0.2;
      targetPelvisPitch = 1.46;
      targetSpinePitch = -0.2;
      targetHeadPitch = -1.05;
      legSwingL = 0.05;
      legSwingR = -0.05;
      kneeBendL = 0.12;
      kneeBendR = 0.12;
      armPitchL = -1.55;
      armPitchR = -1.65;
      elbowBendL = -1.05;
      elbowBendR = -1.1;
    } else if (isKneel) {
      targetPelvisY = 0.62;
      targetSpinePitch = 0.08;
      legSwingL = -0.95;
      kneeBendL = 1.15;
      legSwingR = 0.35;
      kneeBendR = 1.45;
      armPitchL = -0.75;
      armPitchR = -0.95;
      elbowBendL = -0.9;
      elbowBendR = -0.95;
    } else if (isCrouch) {
      targetPelvisY = 0.68;
      targetSpinePitch = 0.22;
      if (speed > 0.2) {
        this.gaitPhase += safeDt * speed * 2.1;
        legSwingL = -0.55 + Math.sin(this.gaitPhase) * 0.45;
        legSwingR = -0.55 - Math.sin(this.gaitPhase) * 0.45;
      } else {
        legSwingL = -0.6;
        legSwingR = -0.45;
      }
      kneeBendL = 1.05;
      kneeBendR = 0.98;
    } else if (isJump) {
      targetPelvisY = 1.06;
      legSwingL = -0.45;
      legSwingR = 0.28;
      kneeBendL = 0.72;
      kneeBendR = 0.42;
      armPitchL = -0.65;
      armPitchR = -0.55;
    } else if (speed > 0.15) {
      // Distance-synced gait so feet never skate on ground
      const strideFreq = speed > 5.0 ? 2.15 : 2.35;
      this.gaitPhase += safeDt * speed * strideFreq;
      const amp = Math.min(0.82, 0.28 + speed * 0.085);
      const bob = Math.abs(Math.sin(this.gaitPhase)) * (speed > 5 ? 0.055 : 0.032);
      targetPelvisY = 0.95 + bob;
      targetSpinePitch = speed > 5.0 ? 0.2 : 0.08;
      targetSpineYaw = Math.sin(this.gaitPhase) * 0.09;

      legSwingL = Math.sin(this.gaitPhase) * amp;
      legSwingR = -Math.sin(this.gaitPhase) * amp;
      kneeBendL = Math.max(0.06, Math.cos(this.gaitPhase) * amp * 1.15);
      kneeBendR = Math.max(0.06, -Math.cos(this.gaitPhase) * amp * 1.15);

      if (speed > 5.2 && !isAim) {
        // Tactical sprint rifle carry across chest
        armPitchL = -0.78 + Math.sin(this.gaitPhase) * 0.22;
        armYawL = -0.48;
        elbowBendL = -1.2;
        armPitchR = -0.62 - Math.sin(this.gaitPhase) * 0.18;
        armYawR = 0.32;
        elbowBendR = -1.15;
      }
    } else {
      // Natural idle breathing & subtle stance weight shift
      targetPelvisY = 0.96 + breathe * 0.006;
      targetSpineYaw = Math.sin(this.elapsed * 0.6) * 0.035;
      targetHeadYaw = Math.sin(this.elapsed * 0.42) * 0.06;
    }

    // Weapon handling / Aim / Low-ready overrides
    if (isAim) {
      targetSpineYaw = 0.22;
      targetHeadYaw = -0.16;
      armPitchR = -1.32 - input.recoilKick * 0.28;
      armYawR = 0.08;
      elbowBendR = -0.68;
      armPitchL = -1.24 - input.recoilKick * 0.24;
      armYawL = -0.46;
      elbowBendL = -0.88;
    } else if (isWeaponReady) {
      targetSpineYaw = 0.14;
      armPitchR = -0.86;
      armYawR = 0.14;
      elbowBendR = -0.92;
      armPitchL = -0.82;
      armYawL = -0.46;
      elbowBendL = -0.98;
    } else if (isInteract) {
      armPitchL = -1.15;
      armYawL = 0.18;
      elbowBendL = -0.45;
    } else if (isWeatherReact) {
      // Subtle shield brow / collar hunch in rain
      targetHeadPitch = 0.14;
      armPitchL = -1.35;
      armYawL = 0.36;
      elbowBendL = -1.35;
    }

    // Smooth exponential damping across all joints
    const k = 12;
    this.posePelvisY = THREE.MathUtils.damp(this.posePelvisY, targetPelvisY, k, safeDt);
    this.posePelvisPitch = THREE.MathUtils.damp(this.posePelvisPitch, targetPelvisPitch, k, safeDt);
    this.poseSpinePitch = THREE.MathUtils.damp(this.poseSpinePitch, targetSpinePitch, k, safeDt);
    this.poseSpineYaw = THREE.MathUtils.damp(this.poseSpineYaw, targetSpineYaw, k, safeDt);
    this.poseHeadPitch = THREE.MathUtils.damp(this.poseHeadPitch, targetHeadPitch, k, safeDt);
    this.poseHeadYaw = THREE.MathUtils.damp(this.poseHeadYaw, targetHeadYaw, k, safeDt);

    this.pelvis.position.y = this.posePelvisY;
    this.pelvis.rotation.x = this.posePelvisPitch;
    this.spine.rotation.x = this.poseSpinePitch;
    this.spine.rotation.y = this.poseSpineYaw;
    this.head.rotation.x = this.poseHeadPitch;
    this.head.rotation.y = this.poseHeadYaw;

    this.hipL.rotation.x = THREE.MathUtils.damp(this.hipL.rotation.x, legSwingL, k, safeDt);
    this.hipR.rotation.x = THREE.MathUtils.damp(this.hipR.rotation.x, legSwingR, k, safeDt);
    this.kneeL.rotation.x = THREE.MathUtils.damp(this.kneeL.rotation.x, kneeBendL, k, safeDt);
    this.kneeR.rotation.x = THREE.MathUtils.damp(this.kneeR.rotation.x, kneeBendR, k, safeDt);

    this.shoulderL.rotation.x = THREE.MathUtils.damp(this.shoulderL.rotation.x, armPitchL, k, safeDt);
    this.shoulderL.rotation.y = THREE.MathUtils.damp(this.shoulderL.rotation.y, armYawL, k, safeDt);
    this.elbowL.rotation.x = THREE.MathUtils.damp(this.elbowL.rotation.x, elbowBendL, k, safeDt);

    this.shoulderR.rotation.x = THREE.MathUtils.damp(this.shoulderR.rotation.x, armPitchR, k, safeDt);
    this.shoulderR.rotation.y = THREE.MathUtils.damp(this.shoulderR.rotation.y, armYawR, k, safeDt);
    this.elbowR.rotation.x = THREE.MathUtils.damp(this.elbowR.rotation.x, elbowBendR, k, safeDt);
  }

  public dispose(): void {
    this.disposableGeometries.forEach((g) => g.dispose());
    this.disposableMaterials.forEach((m) => m.dispose());
    this.disposableTextures.forEach((t) => t.dispose());
  }
}
