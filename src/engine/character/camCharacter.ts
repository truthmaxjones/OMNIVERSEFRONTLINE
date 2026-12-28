import * as THREE from 'three';
import {
  CamAppearance,
  CharacterAnimPreset,
  FacialExpression,
} from '../../types/game';
import {
  applySkinSubsurfaceShader,
  createBeardHairCardTextures,
  createHeroSkinTextureBundle,
  createTacticalFabricBundle,
  createUsFlagPatchTexture,
  TextureQualityTier,
} from '../materials/heroTextures';
import {
  buildCamHeadMorphAttributes,
  CAM_ANATOMY,
  CAM_FACIAL_MORPH_NAMES,
  CamFacialMorphName,
  sculptCamHeadPoint,
} from './camAnatomy';
import {
  applyArmTwoBoneIK,
  createSkinnedAnatomicalLoft,
  HUMANOID_BONE_NAMES,
  HumanoidBoneName,
  HumanoidSkeletonRig,
} from './humanoidRig';
import { WeaponReloadStyle } from '../weapons/fpHandRig';
import {
  computeDesiredThirdPersonWeaponPose,
  solveThirdPersonWeaponMountQuaternion,
} from '../weapons/thirdPersonAlignment';
import { WeaponCategory } from '../../types/game';

/**
 * Creates a smooth sculpted organic human head BufferGeometry using
 * anatomical displacement + genuine Three.js morph targets (blink, brow furrow/raise,
 * jaw open, smile, grimace) for scalable facial animation.
 */
function buildSculptedHeadGeometry(segW = 48, segH = 38): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, segW, segH);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const unitNormals = new Float32Array(pos.count * 3);
  const basePositions = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    unitNormals[i * 3] = nx;
    unitNormals[i * 3 + 1] = ny;
    unitNormals[i * 3 + 2] = nz;

    const p = sculptCamHeadPoint(nx, ny, nz);
    pos.setXYZ(i, p.x, p.y, p.z);
    basePositions[i * 3] = p.x;
    basePositions[i * 3 + 1] = p.y;
    basePositions[i * 3 + 2] = p.z;

    // Remap UV so front face (+Z) is cleanly centered at u = 0.5, crown at v = 0, chin at v = 1
    const u = 0.5 + Math.atan2(nx, nz) / (Math.PI * 2);
    const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, ny))) / Math.PI;
    uv.setXY(i, u, 1 - v);
  }
  geo.morphAttributes.position = buildCamHeadMorphAttributes(unitNormals, basePositions);
  geo.morphTargetsRelative = false;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a sculpted organic limb/torso segment with anatomical muscle profile
 * and subtle fabric/muscle radial shaping (no raw flat cylinders).
 */
function buildAnatomicalLoft(
  profile: Array<{ y: number; rx: number; rz: number; zShift?: number; pinchFront?: number }>,
  radialSegs = 18
): THREE.BufferGeometry {
  const rings = profile.length;
  const vertCount = rings * (radialSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let r = 0; r < rings; r++) {
    const p = profile[r];
    const v = r / Math.max(1, rings - 1);
    const zOff = p.zShift ?? 0;
    const pinch = p.pinchFront ?? 0;

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Subtle anatomical flattening / muscle definition
      let rx = p.rx;
      let rz = p.rz;
      if (pinch !== 0 && cosT > 0) {
        rz *= 1 + pinch * cosT;
      }

      const idx = r * (radialSegs + 1) + s;
      positions[idx * 3] = sinT * rx;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = cosT * rz + zOff;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * (radialSegs + 1) + s;
      const b = a + 1;
      const c = a + (radialSegs + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a gently curved, tapered hair-card strip (pivot at top root, hanging along -Y,
 * curving naturally to hug the sculpted cheek/jaw contour without looking flat or spiky).
 */
function buildCurvedHairCardGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, 2, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -0.5 .. 0.5
    const y = pos.getY(i); // -0.5 .. 0.5
    const t = 0.5 - y; // 0 at root, 1 at tip
    const ny = -t;
    // Gentle convex bow that hugs cheek/chin then curls softly inward at the tip
    const curlZ = Math.sin(t * Math.PI) * 0.14 - t * t * 0.10 - x * x * 0.24;
    const taperX = x * (1.0 - t * 0.30);
    pos.setXYZ(i, taperX, ny, curlZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a detailed procedural realistic human eyeball iris texture (steel-hazel with limbal ring,
 * radial iris stroma fibers, dark pupil, and subtle corneal catchlight ring).
 */
function createIrisTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex as unknown as THREE.CanvasTexture;
  }
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Natural sclera with subtle warm peripheral vascular shading
  const scleraGrad = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, size * 0.52);
  scleraGrad.addColorStop(0, '#f4f0ea');
  scleraGrad.addColorStop(0.68, '#ebe2d8');
  scleraGrad.addColorStop(0.90, '#d9beb0');
  scleraGrad.addColorStop(1, '#c39789');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle sclera vascular softness near corners (zero uncanny flat white)
  const caruncleGrad = ctx.createRadialGradient(cx + size * 0.44, cy + size * 0.04, 1, cx + size * 0.44, cy + size * 0.04, size * 0.14);
  caruncleGrad.addColorStop(0, 'rgba(182, 102, 92, 0.42)');
  caruncleGrad.addColorStop(1, 'rgba(182, 102, 92, 0)');
  ctx.fillStyle = caruncleGrad;
  ctx.fillRect(0, 0, size, size);

  // Richer steel-hazel iris matching Cam's reference portrait with crisp limbal ring & fibers
  const irisR = size * 0.255;
  ctx.fillStyle = '#151c22';
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  const irisGrad = ctx.createRadialGradient(cx, cy, irisR * 0.24, cx, cy, irisR * 0.94);
  irisGrad.addColorStop(0, '#7a6344'); // warm amber-hazel inner collarette
  irisGrad.addColorStop(0.42, '#5a737f'); // steel blue-grey body
  irisGrad.addColorStop(0.84, '#2f404a');
  irisGrad.addColorStop(1, '#161e24');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.93, 0, Math.PI * 2);
  ctx.fill();

  // Fine radial iris crypts & stromal fibers
  for (let i = 0; i < 84; i++) {
    const a = (i / 84) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(182,204,212,0.28)' : 'rgba(34,27,20,0.28)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * irisR * 0.34, cy + Math.sin(a) * irisR * 0.34);
    ctx.lineTo(cx + Math.cos(a) * irisR * 0.89, cy + Math.sin(a) * irisR * 0.89);
    ctx.stroke();
  }

  // Crisp deep black pupil
  ctx.fillStyle = '#060709';
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.39, 0, Math.PI * 2);
  ctx.fill();

  // Subtle upper-eyelid ambient occlusion (light, never darkening the iris into a sleepy look)
  const lidShadow = ctx.createLinearGradient(cx, cy - irisR, cx, cy - irisR * 0.28);
  lidShadow.addColorStop(0, 'rgba(16, 14, 13, 0.28)');
  lidShadow.addColorStop(1, 'rgba(16, 14, 13, 0)');
  ctx.fillStyle = lidShadow;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 1.02, Math.PI, Math.PI * 2);
  ctx.fill();

  // Primary & secondary crisp wet corneal catchlights
  ctx.fillStyle = 'rgba(255,252,246,0.92)';
  ctx.beginPath();
  ctx.arc(cx - irisR * 0.24, cy - irisR * 0.24, irisR * 0.145, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(224,238,252,0.44)';
  ctx.beginPath();
  ctx.arc(cx + irisR * 0.22, cy + irisR * 0.25, irisR * 0.068, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a contoured SAPI ballistic armor plate shape (swimmer's cut upper corners)
 * with smooth beveled edges.
 */
function buildSapiPlateGeometry(w: number, h: number, depth: number): THREE.ExtrudeGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cutX = w * 0.22;
  const cutY = h * 0.24;
  const s = new THREE.Shape();
  s.moveTo(-hw + 0.014, -hh);
  s.lineTo(hw - 0.014, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + 0.014);
  s.lineTo(hw, hh - cutY);
  s.lineTo(hw - cutX, hh);
  s.lineTo(-hw + cutX, hh);
  s.lineTo(-hw, hh - cutY);
  s.lineTo(-hw, -hh + 0.014);
  s.quadraticCurveTo(-hw, -hh, -hw + 0.014, -hh);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.center();
  return geo;
}

/**
 * Builds a guaranteed-open, slim black rectangular eyeglasses frame matching Cam Jones's portrait.
 * Uses closed 3D tubular perimeter loops for left/right rims + raised saddle nose bridge + hinges
 * (mathematically impossible for polygon triangulation to ever fill across the lens openings!).
 */
function buildGlassesFrameGroup(
  frameMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const frameGroup = new THREE.Group();
  frameGroup.name = 'CamGlassesFrameGroup';

  const eyeCenterX = 0.0365;
  const hw = 0.0225;
  const hh = 0.0132;
  const corner = 0.0042;
  const tubeR = 0.00185;

  for (const side of [-1, 1]) {
    const cx = side * eyeCenterX;
    // Rounded rectangular perimeter points around the open lens aperture
    const pts = [
      new THREE.Vector3(cx - hw + corner, hh + 0.0008, 0),
      new THREE.Vector3(cx, hh + 0.0015, 0),
      new THREE.Vector3(cx + hw - corner, hh + 0.0008, 0),
      new THREE.Vector3(cx + hw, hh - corner, 0),
      new THREE.Vector3(cx + hw * 0.96, -hh + corner, 0),
      new THREE.Vector3(cx + hw - corner * 1.25, -hh, 0),
      new THREE.Vector3(cx, -hh - 0.0006, 0),
      new THREE.Vector3(cx - hw + corner * 1.25, -hh, 0),
      new THREE.Vector3(cx - hw * 0.96, -hh + corner, 0),
      new THREE.Vector3(cx - hw, hh - corner, 0),
    ];
    const rimCurve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.35);
    const rimGeo = trackGeo(new THREE.TubeGeometry(rimCurve, 36, tubeR, 8, true));
    rimGeo.scale(1.0, 1.0, 1.15);
    const rimMesh = new THREE.Mesh(rimGeo, frameMat);
    rimMesh.name = 'CamGlassesFrame';
    frameGroup.add(rimMesh);

    // Subtle slightly bolder upper brow-bar accent along top edge of each rectangular rim
    const browBarPts = [
      new THREE.Vector3(cx - hw + corner * 0.6, hh + 0.0012, 0.0004),
      new THREE.Vector3(cx, hh + 0.0020, 0.0005),
      new THREE.Vector3(cx + hw - corner * 0.6, hh + 0.0012, 0.0004),
    ];
    const browCurve = new THREE.CatmullRomCurve3(browBarPts, false);
    const browGeo = trackGeo(new THREE.TubeGeometry(browCurve, 12, 0.00215, 8, false));
    browGeo.scale(1.0, 0.85, 1.15);
    const browMesh = new THREE.Mesh(browGeo, frameMat);
    browMesh.name = 'CamGlassesFrame';
    frameGroup.add(browMesh);

    // Slim outer temple hinge endpiece extending toward temple arm
    const hinge = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0075, 0.0042, 0.0044)),
      frameMat
    );
    hinge.name = 'CamGlassesFrame';
    hinge.position.set(side * (eyeCenterX + hw + 0.0026), hh - 0.0032, -0.0008);
    frameGroup.add(hinge);
  }

  // Slender raised saddle nose bridge arching cleanly across upper nasal dorsum
  const bridgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-(eyeCenterX - hw), hh * 0.42, 0.0002),
    new THREE.Vector3(-0.0065, hh * 0.68, 0.0012),
    new THREE.Vector3(0, hh * 0.76, 0.0015),
    new THREE.Vector3(0.0065, hh * 0.68, 0.0012),
    new THREE.Vector3(eyeCenterX - hw, hh * 0.42, 0.0002),
  ]);
  const bridgeMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(bridgeCurve, 12, 0.0019, 8, false)),
    frameMat
  );
  bridgeMesh.name = 'CamGlassesFrame';
  frameGroup.add(bridgeMesh);

  return frameGroup;
}

/**
 * Creates a sculpted beveled combat boot foot silhouette (rounded toe cap, arch, heel counter).
 */
function buildSculptedBootGeometry(): THREE.ExtrudeGeometry {
  // Side profile in YZ, extruded along X then rotated so +Z is forward toe
  const s = new THREE.Shape();
  s.moveTo(-0.068, -0.034); // heel bottom
  s.lineTo(0.145, -0.034); // forefoot sole line
  s.quadraticCurveTo(0.172, -0.032, 0.172, -0.006); // rounded toe cap
  s.quadraticCurveTo(0.168, 0.018, 0.125, 0.024); // vamp rise
  s.lineTo(0.055, 0.044); // lace instep
  s.lineTo(-0.052, 0.048); // ankle collar back
  s.quadraticCurveTo(-0.072, 0.022, -0.068, -0.034); // heel counter

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.084,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.011,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.center();
  // Rotate so shape's +X (toe) aligns with +Z forward
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/**
 * Creates a sculpted pinna/helix outer ear shell with natural upper helix curve and rounded lobe.
 */
function buildSculptedEarGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.002, -0.026);
  s.quadraticCurveTo(0.012, -0.027, 0.016, -0.012);
  s.quadraticCurveTo(0.020, 0.006, 0.015, 0.022);
  s.quadraticCurveTo(0.007, 0.031, -0.005, 0.025);
  s.quadraticCurveTo(-0.011, 0.016, -0.010, -0.004);
  s.quadraticCurveTo(-0.009, -0.022, -0.002, -0.026);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.0075,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.0032,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.center();
  return geo;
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
  /** Optional world-space weapon foregrip/handguard anchor for 2-bone left-arm IK */
  leftHandIkTargetWorld?: THREE.Vector3 | null;
  /** Optional live foregrip anchor Object3D (read AFTER parent-space weaponMount solve for zero 1-frame lag) */
  foregripAnchorObj?: THREE.Object3D | null;
  /** Equipped weapon ID for per-weapon 3P grip alignment */
  weaponId?: string;
  /** Optional synchronized reload state from WeaponActionStateMachine */
  reloadProgress01?: number;
  leftHandReloadBlend01?: number;
  reloadTilt01?: number;
  equipOffset01?: number;
  /** Optional turn angular velocity (rad/s) for natural upper-body lead */
  turnRate?: number;
  /** Weapon-specific reload style & category for distinct 3P handling choreography */
  reloadStyle?: WeaponReloadStyle;
  weaponCategory?: WeaponCategory;
  /** Synchronized bolt/pump cycle (0..1) for bolt-action & pump 3P arm motion */
  boltCycle01?: number;
  /** Animation Review Harness controls (Character Workshop play/pause, speed, loop & timeline scrub) */
  paused?: boolean;
  manualScrubPhase01?: number | null;
  playbackSpeed?: number;
  loop?: boolean;
  /** When true (Character Studio face_closeup), lowers arms smoothly to sides so zero weapon/hand enters portrait */
  portraitMode?: boolean;
}

export class CamJonesCharacter {
  public readonly root = new THREE.Group();
  public readonly weaponMount = new THREE.Group();
  public readonly skeletonGroup = new THREE.Group();
  public readonly skeleton: THREE.Skeleton;
  public readonly rig: HumanoidSkeletonRig;
  private skeletonHelper: THREE.SkeletonHelper | null = null;
  private jointMarkerMeshes: THREE.Mesh[] = [];

  // 19-Bone Real THREE.Bone Skeletal Hierarchy
  private readonly pelvis = new THREE.Bone();
  private readonly spine = new THREE.Bone();
  private readonly chest = new THREE.Bone();
  private readonly neck = new THREE.Bone();
  private readonly head = new THREE.Bone();

  private readonly shoulderL = new THREE.Bone();
  private readonly elbowL = new THREE.Bone();
  private readonly wristL = new THREE.Bone();
  private readonly handL = new THREE.Bone();

  private readonly shoulderR = new THREE.Bone();
  private readonly elbowR = new THREE.Bone();
  private readonly wristR = new THREE.Bone();
  private readonly handR = new THREE.Bone();

  private readonly hipL = new THREE.Bone();
  private readonly kneeL = new THREE.Bone();
  private readonly ankleL = new THREE.Bone();

  private readonly hipR = new THREE.Bone();
  private readonly kneeR = new THREE.Bone();
  private readonly ankleR = new THREE.Bone();

  // Reusable scratch vectors/quaternions for zero-GC runtime IK & 3P weapon alignment
  private readonly ikPoleLWorld = new THREE.Vector3();
  private readonly ikTargetWorld = new THREE.Vector3();
  private readonly characterRightW = new THREE.Vector3();
  private readonly characterForwardW = new THREE.Vector3();
  private readonly characterUpW = new THREE.Vector3(0, 1, 0);
  private readonly charRootWorldQ = new THREE.Quaternion();
  private readonly handRWorldQ = new THREE.Quaternion();
  private readonly targetMountLocalQ = new THREE.Quaternion();
  private readonly torsoSkinnedMesh: THREE.SkinnedMesh;
  private readonly skinnedLimbMeshes: THREE.SkinnedMesh[] = [];

  // Facial parts & head mesh with genuine Three.js morph targets
  public readonly headMesh: THREE.Mesh;
  private readonly eyeL = new THREE.Group();
  private readonly eyeR = new THREE.Group();
  private readonly eyelidL = new THREE.Group();
  private readonly eyelidR = new THREE.Group();
  private readonly browL = new THREE.Group();
  private readonly browR = new THREE.Group();
  private readonly mouthGroup = new THREE.Group();
  private readonly beardLowerJawGroup = new THREE.Group();

  // Customizable visual groups & materials
  private readonly glassesGroup = new THREE.Group();
  private readonly beardFullGroup = new THREE.Group();
  private readonly beardTrimExtra = new THREE.Group();
  private readonly vestGroup = new THREE.Group();
  private readonly commsHeadsetGroup = new THREE.Group();
  private readonly capGroup = new THREE.Group();
  private readonly watchGroup = new THREE.Group();

  private readonly skinMat: THREE.MeshPhysicalMaterial;
  private readonly beardBaseMat: THREE.MeshStandardMaterial;
  private readonly beardCardMat: THREE.MeshStandardMaterial;
  private readonly glassesFrameMat: THREE.MeshPhysicalMaterial;
  private readonly glassesLensMat: THREE.MeshPhysicalMaterial;
  private readonly shirtMat: THREE.MeshStandardMaterial;
  private readonly vestMat: THREE.MeshStandardMaterial;
  private readonly pantsMat: THREE.MeshStandardMaterial;
  private readonly glovesMat: THREE.MeshStandardMaterial;
  private readonly bootsMat: THREE.MeshStandardMaterial;

  private readonly disposableTextures: THREE.Texture[] = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  private appearance: CamAppearance;
  private qualityTier: TextureQualityTier;
  private facialDetailTier: TextureQualityTier;
  private gaitPhase = 0;
  private elapsed = 0;
  private blinkTimer = 2.6;
  private blinkAmount = 0;
  private targetMorphWeights: Record<CamFacialMorphName, number> = {
    blinkL: 0,
    blinkR: 0,
    browFurrow: 0.35,
    browRaise: 0,
    jawOpen: 0,
    smile: 0,
    grimace: 0,
  };

  // Smoothed pose parameters to guarantee zero snapping
  private posePelvisY: number = CAM_ANATOMY.pelvisY;
  private posePelvisPitch = 0;
  private poseSpinePitch = 0;
  private poseSpineYaw = 0;
  private poseHeadPitch = 0;
  private poseHeadYaw = 0;
  private mountInitialized = false;

  constructor(
    initialAppearance: CamAppearance,
    isSoftwareGl: boolean,
    qualityTier: TextureQualityTier = 'medium'
  ) {
    this.appearance = { ...initialAppearance };
    this.qualityTier = qualityTier;
    this.facialDetailTier = qualityTier;
    this.root.name = 'CamJonesRoot';

    const maxAniso = isSoftwareGl ? 2 : 4;

    // --- 1. HERO PBR MATERIALS (SSS Skin, Hair Cards, Ripstop, Cordura, Suede, Optical Glass) ---
    const skinBundle = createHeroSkinTextureBundle('#dfb297', qualityTier, maxAniso);
    const beardBundle = createBeardHairCardTextures(qualityTier, maxAniso);
    const shirtBundle = createTacticalFabricBundle('#4c5440', 'multicam', qualityTier, maxAniso);
    const vestBundle = createTacticalFabricBundle('#6b634b', 'cordura', qualityTier, maxAniso);
    const pantsBundle = createTacticalFabricBundle('#6e6652', 'ripstop', qualityTier, maxAniso);
    const bootBundle = createTacticalFabricBundle('#7d684d', 'leather', qualityTier, maxAniso);
    const flagPatchTex = createUsFlagPatchTexture(maxAniso);
    const irisTex = createIrisTexture();

    this.disposableTextures.push(
      skinBundle.albedoMap,
      skinBundle.normalMap,
      skinBundle.roughnessMap,
      beardBundle.albedoMap,
      beardBundle.alphaMap,
      beardBundle.normalMap,
      shirtBundle.albedoMap,
      shirtBundle.normalMap,
      shirtBundle.roughnessMap,
      vestBundle.albedoMap,
      vestBundle.normalMap,
      vestBundle.roughnessMap,
      pantsBundle.albedoMap,
      pantsBundle.normalMap,
      pantsBundle.roughnessMap,
      bootBundle.albedoMap,
      bootBundle.normalMap,
      bootBundle.roughnessMap,
      flagPatchTex,
      irisTex
    );

    this.skinMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: skinBundle.albedoMap,
        normalMap: skinBundle.normalMap,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughnessMap: skinBundle.roughnessMap,
        roughness: 0.78,
        metalness: 0.0,
        clearcoat: 0.04,
        clearcoatRoughness: 0.65,
        sheen: 0.14,
        sheenRoughness: 0.82,
        sheenColor: new THREE.Color(0xe6a88a),
        color: 0xffffff,
      })
    );
    applySkinSubsurfaceShader(this.skinMat);

    // Sculpted dark-auburn under-layer that hugs the cheek/jaw contour beneath hair cards
    this.beardBaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: beardBundle.albedoMap,
        normalMap: beardBundle.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        color: 0x8a5134,
        roughness: 0.86,
        metalness: 0.02,
      })
    );

    // Multi-layered strand-alpha hair card material (crisp alphaTest = zero alpha sorting glitches on mobile!)
    this.beardCardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: beardBundle.albedoMap,
        alphaMap: beardBundle.alphaMap,
        normalMap: beardBundle.normalMap,
        normalScale: new THREE.Vector2(1.45, 1.45),
        alphaTest: 0.30,
        side: THREE.DoubleSide,
        roughness: 0.76,
        metalness: 0.03,
      })
    );

    this.glassesFrameMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x090a0c,
        roughness: 0.46,
        metalness: 0.04,
        clearcoat: 0.22,
        clearcoatRoughness: 0.36,
      })
    );

    this.shirtMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: shirtBundle.albedoMap,
        normalMap: shirtBundle.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: shirtBundle.roughnessMap,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.02,
      })
    );

    this.vestMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: vestBundle.albedoMap,
        normalMap: vestBundle.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: vestBundle.roughnessMap,
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0.04,
      })
    );

    this.pantsMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: pantsBundle.albedoMap,
        normalMap: pantsBundle.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: pantsBundle.roughnessMap,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.02,
      })
    );

    this.glovesMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        normalMap: bootBundle.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        color: 0x26292b,
        roughness: 0.72,
        metalness: 0.06,
      })
    );

    this.bootsMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: bootBundle.albedoMap,
        normalMap: bootBundle.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: bootBundle.roughnessMap,
        color: 0xffffff,
        roughness: 0.84,
        metalness: 0.04,
      })
    );

    const darkGearMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        normalMap: vestBundle.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        color: 0x232629,
        roughness: 0.54,
        metalness: 0.25,
      })
    );

    const metalHardwareMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b4046,
        roughness: 0.34,
        metalness: 0.82,
      })
    );

    const webbingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        normalMap: vestBundle.normalMap,
        color: 0x4f4a3c,
        roughness: 0.88,
        metalness: 0.04,
      })
    );

    const soleMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x191b1d, roughness: 0.92, metalness: 0.04 })
    );

    const flagPatchMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: flagPatchTex,
        normalMap: vestBundle.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.84,
        metalness: 0.02,
      })
    );

    this.glassesLensMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xdcf0ff,
        roughness: 0.18,
        metalness: 0.0,
        clearcoat: 0.0,
        reflectivity: 0.06,
        envMapIntensity: 0.08,
        transparent: true,
        opacity: isSoftwareGl ? 0.045 : 0.055,
        depthWrite: false,
      })
    );
    const lensMat = this.glassesLensMat;

    // --- 2. 19-BONE SKELETAL HIERARCHY WIRING (Bottom-center sole pivot strictly at y = 0.00m) ---
    this.pelvis.name = 'Pelvis';
    this.spine.name = 'Spine';
    this.chest.name = 'Chest';
    this.neck.name = 'Neck';
    this.head.name = 'Head';
    this.shoulderL.name = 'ShoulderL';
    this.elbowL.name = 'ElbowL';
    this.wristL.name = 'WristL';
    this.handL.name = 'HandL';
    this.shoulderR.name = 'ShoulderR';
    this.elbowR.name = 'ElbowR';
    this.wristR.name = 'WristR';
    this.handR.name = 'HandR';
    this.hipL.name = 'HipL';
    this.kneeL.name = 'KneeL';
    this.ankleL.name = 'AnkleL';
    this.hipR.name = 'HipR';
    this.kneeR.name = 'KneeR';
    this.ankleR.name = 'AnkleR';

    this.pelvis.position.set(0, CAM_ANATOMY.pelvisY, 0);
    this.root.add(this.pelvis);

    this.spine.position.set(0, 0.075, 0);
    this.pelvis.add(this.spine);

    this.chest.position.set(0, 0.215, 0);
    this.spine.add(this.chest);

    this.neck.position.set(0, 0.255, 0.006);
    this.chest.add(this.neck);

    this.head.position.set(0, 0.095, 0.008);
    this.neck.add(this.head);

    // Pre-wire limb bone positions before binding THREE.Skeleton so bind-pose matrices are exact
    this.shoulderL.position.set(CAM_ANATOMY.shoulderHalfWidthM * 0.93, 0.212, 0);
    this.chest.add(this.shoulderL);
    this.elbowL.position.set(0, -CAM_ANATOMY.upperArmLenM, 0);
    this.shoulderL.add(this.elbowL);
    this.wristL.position.set(0, -CAM_ANATOMY.forearmLenM * 0.88, 0);
    this.elbowL.add(this.wristL);
    this.handL.position.set(0, -CAM_ANATOMY.forearmLenM * 0.12, 0);
    this.wristL.add(this.handL);

    this.shoulderR.position.set(-CAM_ANATOMY.shoulderHalfWidthM * 0.93, 0.212, 0);
    this.chest.add(this.shoulderR);
    this.elbowR.position.set(0, -CAM_ANATOMY.upperArmLenM, 0);
    this.shoulderR.add(this.elbowR);
    this.wristR.position.set(0, -CAM_ANATOMY.forearmLenM * 0.88, 0);
    this.elbowR.add(this.wristR);
    this.handR.position.set(0, -CAM_ANATOMY.forearmLenM * 0.12, 0);
    this.wristR.add(this.handR);

    this.hipL.position.set(0.102, CAM_ANATOMY.hipOffsetY, 0);
    this.pelvis.add(this.hipL);
    this.kneeL.position.set(0, -CAM_ANATOMY.thighLenM, 0);
    this.hipL.add(this.kneeL);
    this.ankleL.position.set(0, -CAM_ANATOMY.shinLenM, 0);
    this.kneeL.add(this.ankleL);

    this.hipR.position.set(-0.102, CAM_ANATOMY.hipOffsetY, 0);
    this.pelvis.add(this.hipR);
    this.kneeR.position.set(0, -CAM_ANATOMY.thighLenM, 0);
    this.hipR.add(this.kneeR);
    this.ankleR.position.set(0, -CAM_ANATOMY.shinLenM, 0);
    this.kneeR.add(this.ankleR);

    const boneRecord: Record<HumanoidBoneName, THREE.Bone> = {
      Pelvis: this.pelvis,
      Spine: this.spine,
      Chest: this.chest,
      Neck: this.neck,
      Head: this.head,
      ShoulderL: this.shoulderL,
      ElbowL: this.elbowL,
      WristL: this.wristL,
      HandL: this.handL,
      ShoulderR: this.shoulderR,
      ElbowR: this.elbowR,
      WristR: this.wristR,
      HandR: this.handR,
      HipL: this.hipL,
      KneeL: this.kneeL,
      AnkleL: this.ankleL,
      HipR: this.hipR,
      KneeR: this.kneeR,
      AnkleR: this.ankleR,
    };
    const boneList = HUMANOID_BONE_NAMES.map((n) => boneRecord[n]);
    const boneIndices = {} as Record<HumanoidBoneName, number>;
    HUMANOID_BONE_NAMES.forEach((n, idx) => {
      boneIndices[n] = idx;
    });

    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(boneList);
    this.rig = {
      rootBone: this.pelvis,
      skeleton: this.skeleton,
      bones: boneRecord,
      boneIndices,
      upperArmLength: CAM_ANATOMY.upperArmLenM,
      lowerArmLength: CAM_ANATOMY.forearmLenM,
      thighLength: CAM_ANATOMY.thighLenM,
      shinLength: CAM_ANATOMY.shinLenM,
    };

    // --- 3. SCULPTED PELVIS, DUTY BELT & HOLSTER ---
    const pelvisLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: -0.095, rx: 0.168, rz: 0.114 },
        { y: -0.02, rx: 0.172, rz: 0.118 },
        { y: 0.045, rx: 0.166, rz: 0.112 },
        { y: 0.085, rx: 0.158, rz: 0.106 },
      ], 20)
    );
    this.pelvis.add(new THREE.Mesh(pelvisLoft, this.pantsMat));

    // Contoured tactical rigger's belt (elliptical loft)
    const beltLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: 0.036, rx: 0.174, rz: 0.118 },
        { y: 0.082, rx: 0.174, rz: 0.118 },
      ], 22)
    );
    this.pelvis.add(new THREE.Mesh(beltLoft, darkGearMat));

    // Cobra metallic quick-release belt buckle
    const cobraBuckle = new THREE.Mesh(
      this.trackGeo(buildSapiPlateGeometry(0.068, 0.046, 0.012)),
      metalHardwareMat
    );
    cobraBuckle.position.set(0, 0.059, 0.122);
    this.pelvis.add(cobraBuckle);

    // Contoured Kydex holster + belt loop on right hip
    const holsterBody = new THREE.Mesh(
      this.trackGeo(buildSapiPlateGeometry(0.062, 0.145, 0.034)),
      darkGearMat
    );
    holsterBody.rotation.y = Math.PI / 2;
    holsterBody.rotation.x = 0.08;
    holsterBody.position.set(-0.186, -0.055, 0.015);
    this.pelvis.add(holsterBody);

    // --- 4. DEFORMABLE SKINNED ATHLETIC TORSO (Pelvis -> Spine -> Chest seamless SkinnedMesh) ---
    const py = CAM_ANATOMY.pelvisY;
    this.torsoSkinnedMesh = createSkinnedAnatomicalLoft(
      [
        { y: py + 0.070, rx: 0.158, rz: 0.108, weights: [{ bone: 'Pelvis', weight: 0.72 }, { bone: 'Spine', weight: 0.28 }] },
        { y: py + 0.145, rx: 0.156, rz: 0.113, weights: [{ bone: 'Pelvis', weight: 0.25 }, { bone: 'Spine', weight: 0.75 }] },
        { y: py + 0.220, rx: 0.168, rz: 0.120, weights: [{ bone: 'Spine', weight: 0.65 }, { bone: 'Chest', weight: 0.35 }] },
        { y: py + 0.285, rx: 0.184, rz: 0.128, weights: [{ bone: 'Spine', weight: 0.22 }, { bone: 'Chest', weight: 0.78 }] },
        { y: py + 0.380, rx: 0.204, rz: 0.140, weights: [{ bone: 'Chest', weight: 1.0 }] },
        { y: py + 0.480, rx: 0.214, rz: 0.130, weights: [{ bone: 'Chest', weight: 1.0 }] },
        { y: py + 0.535, rx: 0.148, rz: 0.095, weights: [{ bone: 'Chest', weight: 0.85 }, { bone: 'Neck', weight: 0.15 }] },
        { y: py + 0.565, rx: 0.086, rz: 0.078, weights: [{ bone: 'Chest', weight: 0.45 }, { bone: 'Neck', weight: 0.55 }] },
      ],
      22,
      this.rig,
      this.shirtMat
    );
    this.trackGeo(this.torsoSkinnedMesh.geometry);
    this.torsoSkinnedMesh.castShadow = true;
    this.torsoSkinnedMesh.receiveShadow = true;
    this.root.add(this.torsoSkinnedMesh);

    // Combat shirt zip stand-up collar
    const collarLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: 0.255, rx: 0.084, rz: 0.078 },
        { y: 0.295, rx: 0.074, rz: 0.072 },
      ], 18)
    );
    this.chest.add(new THREE.Mesh(collarLoft, this.shirtMat));

    // --- 5. RECONSTRUCTED SAPI PLATE CARRIER, MOLLE POUCHES & ASSAULT PACK ---
    // Contoured beveled front & rear SAPI ballistic plate bags
    const frontSapi = new THREE.Mesh(
      this.trackGeo(buildSapiPlateGeometry(0.285, 0.33, 0.032)),
      this.vestMat
    );
    frontSapi.position.set(0, 0.11, 0.142);
    frontSapi.rotation.x = -0.04;
    this.vestGroup.add(frontSapi);

    const rearSapi = new THREE.Mesh(
      this.trackGeo(buildSapiPlateGeometry(0.295, 0.34, 0.036)),
      this.vestMat
    );
    rearSapi.position.set(0, 0.11, -0.14);
    rearSapi.rotation.x = 0.03;
    this.vestGroup.add(rearSapi);

    // PALS / MOLLE horizontal webbing straps on front chest plate
    for (let row = 0; row < 5; row++) {
      const strip = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(row >= 3 ? 0.2 : 0.255, 0.017, 0.008)),
        webbingMat
      );
      strip.position.set(0, -0.01 + row * 0.048, 0.167);
      this.vestGroup.add(strip);
    }

    // Cushioned angled shoulder straps + polymer quick-release buckles
    for (const side of [-1, 1]) {
      const strapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.115, 0.24, 0.11),
        new THREE.Vector3(side * 0.132, 0.278, 0.01),
        new THREE.Vector3(side * 0.12, 0.24, -0.115),
      ]);
      const strapMesh = new THREE.Mesh(
        this.trackGeo(new THREE.TubeGeometry(strapCurve, 12, 0.028, 8, false)),
        this.vestMat
      );
      strapMesh.scale.set(1.25, 0.48, 1);
      this.vestGroup.add(strapMesh);

      const buckle = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.038, 0.052, 0.01)),
        darkGearMat
      );
      buckle.position.set(side * 0.112, 0.23, 0.142);
      this.vestGroup.add(buckle);

      // Wrap-around MOLLE cummerbund sides
      const cumm = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.26, 0.145, 0.022)),
        this.vestMat
      );
      cumm.rotation.y = Math.PI / 2;
      cumm.position.set(side * 0.195, 0.02, 0);
      this.vestGroup.add(cumm);

      for (let m = 0; m < 3; m++) {
        const cWeb = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.006, 0.016, 0.22)),
          webbingMat
        );
        cWeb.position.set(side * 0.214, -0.025 + m * 0.044, 0);
        this.vestGroup.add(cWeb);
      }
    }

    // 3 Contoured M4 STANAG Magazine Pouches on front cummerbund with bungee pull-tabs
    for (let i = -1; i <= 1; i++) {
      const pouch = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.072, 0.132, 0.036)),
        this.vestMat
      );
      pouch.position.set(i * 0.084, 0.015, 0.184);
      this.vestGroup.add(pouch);

      const magTopHint = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.056, 0.022, 0.024)),
        darkGearMat
      );
      magTopHint.position.set(i * 0.084, 0.092, 0.182);
      this.vestGroup.add(magTopHint);

      const cord = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.016, 0.003, 6, 10, Math.PI)),
        darkGearMat
      );
      cord.position.set(i * 0.084, 0.096, 0.184);
      this.vestGroup.add(cord);
    }

    // Upper admin chest Velcro panel + callsign patch + tourniquet pouch
    const adminVelcro = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.14, 0.056, 0.008)),
      darkGearMat
    );
    adminVelcro.position.set(0, 0.205, 0.168);
    this.vestGroup.add(adminVelcro);

    // Tactical field assault pack mounted on rear carrier (matching video & menu reference!)
    const packMain = new THREE.Mesh(
      this.trackGeo(buildSapiPlateGeometry(0.27, 0.36, 0.105)),
      this.vestMat
    );
    packMain.position.set(0, 0.105, -0.22);
    this.vestGroup.add(packMain);

    const packOuterPouch = new THREE.Mesh(
      this.trackGeo(buildSapiPlateGeometry(0.21, 0.19, 0.052)),
      this.vestMat
    );
    packOuterPouch.position.set(0, 0.04, -0.295);
    this.vestGroup.add(packOuterPouch);

    for (let r = 0; r < 3; r++) {
      const pStrap = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.18, 0.016, 0.008)),
        webbingMat
      );
      pStrap.position.set(0, -0.01 + r * 0.048, -0.328);
      this.vestGroup.add(pStrap);
    }

    // Tactical PRC-152 Radio + flexible whip antenna on left rear side
    const radio = new THREE.Mesh(
      this.trackGeo(buildSapiPlateGeometry(0.052, 0.13, 0.032)),
      darkGearMat
    );
    radio.position.set(0.175, 0.115, -0.09);
    this.vestGroup.add(radio);

    const antCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.182, 0.19, -0.092),
      new THREE.Vector3(0.194, 0.32, -0.105),
      new THREE.Vector3(0.176, 0.45, -0.125),
    ]);
    const antenna = new THREE.Mesh(
      this.trackGeo(new THREE.TubeGeometry(antCurve, 10, 0.0032, 6, false)),
      darkGearMat
    );
    this.vestGroup.add(antenna);

    this.chest.add(this.vestGroup);

    // --- 6. DEFORMABLE SKINNED ANATOMICAL NECK (Chest -> Neck -> Head seamless occipital/trapezius blend) ---
    const neckBaseY = py + 0.290 + 0.255;
    const neckSkinnedMesh = createSkinnedAnatomicalLoft(
      [
        { y: neckBaseY - 0.025, rx: 0.082, rz: 0.076, zOff: 0.002, weights: [{ bone: 'Chest', weight: 0.85 }, { bone: 'Neck', weight: 0.15 }] },
        { y: neckBaseY + 0.015, rx: 0.064, rz: 0.064, zOff: 0.004, weights: [{ bone: 'Chest', weight: 0.35 }, { bone: 'Neck', weight: 0.65 }] },
        { y: neckBaseY + 0.055, rx: 0.056, rz: 0.058, zOff: 0.006, weights: [{ bone: 'Neck', weight: 0.80 }, { bone: 'Head', weight: 0.20 }] },
        { y: neckBaseY + 0.095, rx: 0.056, rz: 0.060, zOff: 0.008, weights: [{ bone: 'Neck', weight: 0.30 }, { bone: 'Head', weight: 0.70 }] },
        { y: neckBaseY + 0.125, rx: 0.060, rz: 0.064, zOff: 0.008, weights: [{ bone: 'Head', weight: 1.0 }] },
      ],
      20,
      this.rig,
      this.skinMat
    );
    this.trackGeo(neckSkinnedMesh.geometry);
    neckSkinnedMesh.castShadow = true;
    neckSkinnedMesh.receiveShadow = true;
    this.root.add(neckSkinnedMesh);
    this.skinnedLimbMeshes.push(neckSkinnedMesh);

    // Tactical combat shirt mandarin collar ring bridging torso-to-neck cleanly
    const shirtCollar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.069, 0.079, 0.044, 18, 1, false)),
      this.shirtMat
    );
    shirtCollar.position.set(0, 0.258, 0.002);
    this.chest.add(shirtCollar);

    // High-resolution anatomically sculpted human head mesh with genuine Three.js morph targets
    const headSegs = qualityTier === 'low' ? 34 : 50;
    const headGeo = this.trackGeo(buildSculptedHeadGeometry(headSegs, Math.round(headSegs * 0.8)));
    this.headMesh = new THREE.Mesh(headGeo, this.skinMat);
    this.headMesh.name = 'CamHeadMesh';
    this.headMesh.updateMorphTargets();
    this.head.add(this.headMesh);

    // Anatomically integrated multi-part Ears (outer helix rim, recessed warm concha, antihelix, tragus & lobe)
    const earGeo = this.trackGeo(buildSculptedEarGeometry());
    const earConchaMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb9856d,
        normalMap: skinBundle.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.76,
        metalness: 0.0,
      })
    );
    const helixRimGeo = this.trackGeo(
      new THREE.TorusGeometry(0.0175, 0.0036, 8, 16, Math.PI * 1.38)
    );
    const conchaGeo = this.trackGeo(new THREE.SphereGeometry(0.0105, 10, 8));
    const tragusGeo = this.trackGeo(new THREE.SphereGeometry(0.0044, 8, 6));
    for (const side of [-1, 1]) {
      const earGroup = new THREE.Group();
      earGroup.name = side === 1 ? 'CamEarL' : 'CamEarR';
      earGroup.position.set(side * 0.0835, 0.097, -0.008);
      earGroup.rotation.set(-0.08, side * 0.34, side * -0.09);

      const pinna = new THREE.Mesh(earGeo, this.skinMat);
      pinna.scale.set(side, 1, 1);

      const helix = new THREE.Mesh(helixRimGeo, this.skinMat);
      helix.position.set(side * 0.001, 0.0045, 0.0025);
      helix.rotation.set(0, side * 0.12, side === 1 ? -0.58 : Math.PI - 0.58);
      helix.scale.set(0.76, 1.18, 0.85);

      const concha = new THREE.Mesh(conchaGeo, earConchaMat);
      concha.position.set(side * 0.0022, -0.001, 0.0022);
      concha.scale.set(0.55, 1.12, 0.42);

      const tragus = new THREE.Mesh(tragusGeo, this.skinMat);
      tragus.position.set(side * -0.0045, -0.004, 0.0052);
      tragus.scale.set(0.8, 1.1, 0.75);

      earGroup.add(pinna, helix, concha, tragus);
      this.head.add(earGroup);
    }

    // --- 7. REALISTIC CORNEAL EYES, NATURALLY ALERT EYELIDS & SURFACE-SEATED EYEBROWS ---
    const eyeMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: irisTex,
        roughness: 0.035,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
      })
    );

    const eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.0128, 18, 14));
    // Rotate sphere UV so front iris faces +Z
    eyeGeo.rotateY(-Math.PI / 2);

    const lashRimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3b2318, roughness: 0.82, metalness: 0.0 })
    );
    const lidMarginMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb77e6c, roughness: 0.54, metalness: 0.0 })
    );

    const buildEye = (group: THREE.Group, lidGroup: THREE.Group, xPos: number) => {
      // Positioned cleanly inside sculpted recessed orbital sockets (IPD = 64mm -> ±0.032m)
      const eyeZ = 0.086;
      group.position.set(xPos, CAM_ANATOMY.eyeYInHeadM, eyeZ);
      const ball = new THREE.Mesh(eyeGeo, eyeMat);
      group.add(ball);
      this.head.add(group);

      // Curved anatomical upper eyelid shell tuned to sit naturally at upper iris rim (alert, non-sleepy!)
      lidGroup.position.set(xPos, CAM_ANATOMY.eyeYInHeadM, eyeZ);
      const upperLid = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.0143, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.44)),
        this.skinMat
      );
      upperLid.rotation.x = -0.34;
      const lashLine = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.0138, 0.00095, 6, 14, Math.PI * 0.72)),
        lashRimMat
      );
      lashLine.rotation.set(0.04, 0, Math.PI * 0.14);
      lashLine.position.set(0, 0.0036, 0.0032);
      lidGroup.add(upperLid, lashLine);
      this.head.add(lidGroup);

      // Subtle lower eyelid contour & natural warm wetline margin hugging bottom of sclera
      const lowerLid = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.0140, 14, 8, 0, Math.PI * 2, Math.PI * 0.65, Math.PI * 0.28)),
        this.skinMat
      );
      lowerLid.position.set(xPos, CAM_ANATOMY.eyeYInHeadM, eyeZ);
      const lowerMargin = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.0135, 0.0007, 6, 12, Math.PI * 0.65)),
        lidMarginMat
      );
      lowerMargin.rotation.set(0.16, 0, Math.PI * 1.175);
      lowerMargin.position.set(xPos, CAM_ANATOMY.eyeYInHeadM - 0.0012, eyeZ + 0.0034);
      this.head.add(lowerLid, lowerMargin);
    };
    buildEye(this.eyeL, this.eyelidL, CAM_ANATOMY.interpupillaryDistM * 0.5);
    buildEye(this.eyeR, this.eyelidR, -CAM_ANATOMY.interpupillaryDistM * 0.5);

    // Expressive Sculpted Auburn Eyebrows — positioned directly off sculpted brow-ridge surface
    // so eyebrows sit cleanly proud of forehead skin (never swallowed by brow mesh!)
    const browCardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6b3a1f,
        map: beardBundle.albedoMap,
        alphaMap: beardBundle.alphaMap,
        normalMap: beardBundle.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        alphaTest: 0.24,
        side: THREE.DoubleSide,
        roughness: 0.86,
        metalness: 0.0,
      })
    );
    const cardGeo = this.trackGeo(buildCurvedHairCardGeometry());
    const buildBrow = (group: THREE.Group, side: 1 | -1) => {
      // Sample center anchor on the supraorbital brow ridge
      const midDir = new THREE.Vector3(side * 0.31, 0.19, 0.93).normalize();
      const midPt = sculptCamHeadPoint(midDir.x, midDir.y, midDir.z);
      group.position.set(midPt.x, midPt.y + 0.0012, midPt.z + 0.0032);

      for (let i = 0; i < 9; i++) {
        const t = i / 8; // 0 = inner glabella, 1 = outer temporal arch
        const dir = new THREE.Vector3(
          side * (0.13 + t * 0.36),
          0.175 + Math.sin(t * Math.PI) * 0.032 - t * 0.014,
          0.96 - t * 0.12
        ).normalize();
        const surfPt = sculptCamHeadPoint(dir.x, dir.y, dir.z);

        const card = new THREE.Mesh(cardGeo, browCardMat);
        card.scale.set(0.0128 - t * 0.0028, 0.0102 - t * 0.0022, 0.0055);
        card.position.set(
          surfPt.x - midPt.x,
          surfPt.y - midPt.y + 0.0024,
          surfPt.z - midPt.z + 0.0012
        );
        card.rotation.set(0.16, side * (-0.12 - t * 0.34), side * (0.18 - t * 0.32));
        group.add(card);
      }
      this.head.add(group);
    };
    buildBrow(this.browL, 1);
    buildBrow(this.browR, -1);

    // Natural closed mouth tucked cleanly beneath Cam's overhanging auburn mustache
    const lipMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9c6457,
        normalMap: skinBundle.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.58,
        metalness: 0.0,
      })
    );
    const mouthLineMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4b2a22, roughness: 0.80 })
    );
    const lowerLipMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.0044, 0.023, 6, 10)).rotateZ(Math.PI / 2),
      lipMat
    );
    lowerLipMesh.scale.set(1.0, 0.72, 0.65);
    lowerLipMesh.position.set(0, 0.043, 0.0955);
    const mouthPartLine = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.0014, 0.025, 4, 8)).rotateZ(Math.PI / 2),
      mouthLineMat
    );
    mouthPartLine.position.set(0, 0.046, 0.0968);
    this.mouthGroup.add(lowerLipMesh, mouthPartLine);
    this.head.add(this.mouthGroup);

    // --- 8. SURFACE-CONFORMING MULTI-LAYERED AUBURN BEARD & CONNECTED MUSTACHE ---
    this.buildLayeredAuburnBeard(cardGeo, qualityTier);
    this.head.add(this.beardFullGroup);

    // --- 9. AUTHENTIC SLIM BLACK RECTANGULAR EYEGLASSES (matching Cam's uploaded portrait) ---
    const frameGroup = buildGlassesFrameGroup(this.glassesFrameMat, (g) => this.trackGeo(g));
    frameGroup.position.set(0, CAM_ANATOMY.eyeYInHeadM + 0.001, 0.1095);
    this.glassesGroup.add(frameGroup);

    // Ultra-clear anti-reflective coated optical lenses seated cleanly inside open frame rims
    const lensShape = new THREE.Shape();
    const lhw = 0.0205;
    const lhh = 0.0114;
    const lc = 0.0036;
    lensShape.moveTo(-lhw + lc, lhh);
    lensShape.lineTo(lhw - lc, lhh);
    lensShape.quadraticCurveTo(lhw, lhh, lhw, lhh - lc);
    lensShape.lineTo(lhw, -lhh + lc);
    lensShape.quadraticCurveTo(lhw, -lhh, lhw - lc, -lhh);
    lensShape.lineTo(-lhw + lc, -lhh);
    lensShape.quadraticCurveTo(-lhw, -lhh, -lhw, -lhh + lc);
    lensShape.lineTo(-lhw, lhh - lc);
    lensShape.quadraticCurveTo(-lhw, lhh, -lhw + lc, lhh);
    const lensGeo = this.trackGeo(new THREE.ShapeGeometry(lensShape, 6));
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.name = side === 1 ? 'CamGlassesLensL' : 'CamGlassesLensR';
      lens.position.set(side * 0.0365, CAM_ANATOMY.eyeYInHeadM + 0.001, 0.1092);
      lens.renderOrder = 3;
      lens.castShadow = false;
      lens.receiveShadow = false;
      this.glassesGroup.add(lens);

      // Slim curved temple arm hugging temples cleanly & resting behind sculpted ear
      const templeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.0628, CAM_ANATOMY.eyeYInHeadM + 0.011, 0.106),
        new THREE.Vector3(side * 0.081, CAM_ANATOMY.eyeYInHeadM + 0.0095, 0.048),
        new THREE.Vector3(side * 0.086, CAM_ANATOMY.eyeYInHeadM + 0.0055, -0.008),
        new THREE.Vector3(side * 0.0825, CAM_ANATOMY.eyeYInHeadM - 0.014, -0.029),
      ]);
      const temple = new THREE.Mesh(
        this.trackGeo(new THREE.TubeGeometry(templeCurve, 12, 0.00175, 6, false)),
        this.glassesFrameMat
      );
      this.glassesGroup.add(temple);
    }
    this.head.add(this.glassesGroup);

    // --- 10. OPTIONAL HEADGEAR (Comms Headset / Tactical Cap) ---
    const band = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.094, 0.009, 10, 22, Math.PI)),
      darkGearMat
    );
    band.position.set(0, 0.125, -0.004);
    this.commsHeadsetGroup.add(band);
    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.032, 0.035, 0.028, 16)),
        darkGearMat
      );
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.096, 0.096, -0.008);
      this.commsHeadsetGroup.add(cup);
    }
    const micCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.094, 0.082, 0.002),
      new THREE.Vector3(0.082, 0.056, 0.065),
      new THREE.Vector3(0.035, 0.044, 0.106),
    ]);
    const boomMic = new THREE.Mesh(
      this.trackGeo(new THREE.TubeGeometry(micCurve, 10, 0.0028, 6, false)),
      darkGearMat
    );
    this.commsHeadsetGroup.add(boomMic);
    this.head.add(this.commsHeadsetGroup);

    const capDome = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.094, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54)),
      this.vestMat
    );
    capDome.scale.set(0.95, 0.94, 1.12);
    capDome.position.set(0, 0.132, -0.004);
    const capBrim = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.086, 0.094, 0.006, 18, 1, false, -Math.PI * 0.35, Math.PI * 0.7)),
      this.vestMat
    );
    capBrim.position.set(0, 0.152, 0.068);
    capBrim.rotation.x = 0.14;
    this.capGroup.add(capDome, capBrim);
    this.head.add(this.capGroup);

    // --- 11. FULL-BODY SKINNED ARMS, US FLAG PATCH, 5-FINGERED GLOVED HANDS & WATCH ---
    // Sculpted Trapezius & Clavicle Shoulder Yoke (eliminates torso-to-deltoid step!)
    const shoulderYoke = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.078, 0.28, 8, 16)),
      this.shirtMat
    );
    shoulderYoke.rotation.z = Math.PI / 2;
    shoulderYoke.scale.set(0.92, 1.0, 1.08);
    shoulderYoke.position.set(0, 0.215, -0.004);
    this.chest.add(shoulderYoke);

    const deltoidCapGeo = this.trackGeo(new THREE.SphereGeometry(0.072, 16, 12));
    const shoulderBindX = CAM_ANATOMY.shoulderHalfWidthM * 0.93;
    const shoulderBindY = py + 0.075 + 0.215 + 0.212;
    const elbowBindY = shoulderBindY - CAM_ANATOMY.upperArmLenM;
    const wristBindY = elbowBindY - CAM_ANATOMY.forearmLenM * 0.88;

    const buildArm = (
      side: 1 | -1,
      shoulder: THREE.Bone,
      elbow: THREE.Bone,
      hand: THREE.Bone
    ) => {
      const shName: HumanoidBoneName = side === 1 ? 'ShoulderL' : 'ShoulderR';
      const elName: HumanoidBoneName = side === 1 ? 'ElbowL' : 'ElbowR';
      const wrName: HumanoidBoneName = side === 1 ? 'WristL' : 'WristR';
      const xOff = side * shoulderBindX;

      // Seamless deformable SkinnedMesh arm sleeve spanning Wrist -> Elbow -> Shoulder -> Chest (ascending Y for outward normals)
      const armSkinned = createSkinnedAnatomicalLoft(
        [
          { y: wristBindY - 0.022, rx: 0.035, rz: 0.036, xOff, weights: [{ bone: wrName, weight: 1.0 }] },
          { y: wristBindY + 0.008, rx: 0.033, rz: 0.034, xOff, weights: [{ bone: elName, weight: 0.40 }, { bone: wrName, weight: 0.60 }] },
          { y: elbowBindY - 0.155, rx: 0.039, rz: 0.041, xOff, weights: [{ bone: elName, weight: 0.90 }, { bone: wrName, weight: 0.10 }] },
          { y: elbowBindY - 0.058, rx: 0.048, rz: 0.051, xOff, weights: [{ bone: shName, weight: 0.12 }, { bone: elName, weight: 0.88 }] },
          { y: elbowBindY, rx: 0.046, rz: 0.048, xOff, weights: [{ bone: shName, weight: 0.45 }, { bone: elName, weight: 0.55 }] },
          { y: elbowBindY + 0.042, rx: 0.048, rz: 0.049, xOff, weights: [{ bone: shName, weight: 0.72 }, { bone: elName, weight: 0.28 }] },
          { y: shoulderBindY - 0.145, rx: 0.056, rz: 0.059, xOff, weights: [{ bone: shName, weight: 0.92 }, { bone: elName, weight: 0.08 }] },
          { y: shoulderBindY - 0.035, rx: 0.062, rz: 0.062, xOff, weights: [{ bone: shName, weight: 1.0 }] },
          { y: shoulderBindY + 0.042, rx: 0.063, rz: 0.063, xOff, weights: [{ bone: 'Chest', weight: 0.35 }, { bone: shName, weight: 0.65 }] },
        ],
        16,
        this.rig,
        this.shirtMat
      );
      this.trackGeo(armSkinned.geometry);
      armSkinned.castShadow = true;
      armSkinned.receiveShadow = true;
      this.root.add(armSkinned);
      this.skinnedLimbMeshes.push(armSkinned);

      // Seamless sculpted deltoid cap bridging clavicle yoke into bicep sleeve
      const deltoidCap = new THREE.Mesh(deltoidCapGeo, this.shirtMat);
      deltoidCap.scale.set(0.84, 0.98, 0.92);
      deltoidCap.position.set(side * -0.014, 0.008, 0);
      shoulder.add(deltoidCap);

      // Shoulder sleeve Velcro pocket & embroidered US Flag Patch on left arm
      const sleeveVelcro = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.068, 0.095, 0.006)),
        this.vestMat
      );
      sleeveVelcro.rotation.y = side * (Math.PI / 2 - 0.28);
      sleeveVelcro.position.set(side * 0.058, -0.078, 0.015);
      shoulder.add(sleeveVelcro);

      if (side === 1) {
        const flagMesh = new THREE.Mesh(
          this.trackGeo(new THREE.PlaneGeometry(0.072, 0.04)),
          flagPatchMat
        );
        flagMesh.rotation.y = Math.PI / 2 - 0.28;
        flagMesh.position.set(0.066, -0.054, 0.018);
        shoulder.add(flagMesh);
      }

      // Sculpted 5-Fingered Tactical Gloved Hand (Palm, Knuckle Armor, Thumb, 4 Articulated Fingers)
      const palm = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.036, 0.074, 0.062)),
        this.glovesMat
      );
      palm.position.set(0, -0.036, 0.005);
      hand.add(palm);

      const knuckleArmor = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.009, 0.052, 4, 8)),
        darkGearMat
      );
      knuckleArmor.rotation.x = Math.PI / 2;
      knuckleArmor.position.set(side * 0.018, -0.064, 0.006);
      hand.add(knuckleArmor);

      // 4 Individual Segmented Curved Fingers (Index, Middle, Ring, Pinky)
      const fingerSpecs = [
        { z: 0.028, len: 0.034, rad: 0.0072 }, // index
        { z: 0.010, len: 0.038, rad: 0.0075 }, // middle
        { z: -0.008, len: 0.035, rad: 0.0072 }, // ring
        { z: -0.024, len: 0.028, rad: 0.0064 }, // pinky
      ];
      for (const f of fingerSpecs) {
        const prox = new THREE.Mesh(
          this.trackGeo(new THREE.CapsuleGeometry(f.rad, f.len * 0.65, 4, 8)),
          this.glovesMat
        );
        prox.position.set(side * 0.004, -0.078, f.z);
        prox.rotation.z = side * -0.28;
        hand.add(prox);

        const dist = new THREE.Mesh(
          this.trackGeo(new THREE.CapsuleGeometry(f.rad * 0.88, f.len * 0.55, 4, 8)),
          this.glovesMat
        );
        dist.position.set(side * -0.01, -0.098, f.z);
        dist.rotation.z = side * -0.82;
        hand.add(dist);
      }

      // Opposable Articulated Thumb
      const thumbProx = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.0085, 0.028, 4, 8)),
        this.glovesMat
      );
      thumbProx.position.set(side * -0.012, -0.044, 0.038);
      thumbProx.rotation.set(0.55, 0, side * 0.35);
      hand.add(thumbProx);

      const thumbTip = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.0075, 0.022, 4, 8)),
        this.glovesMat
      );
      thumbTip.position.set(side * -0.018, -0.062, 0.052);
      thumbTip.rotation.set(0.95, 0, side * 0.15);
      hand.add(thumbTip);
    };

    buildArm(1, this.shoulderL, this.elbowL, this.handL);
    buildArm(-1, this.shoulderR, this.elbowR, this.handR);

    // Tactical field watch with bezel & matte display on left wrist
    const watchStrap = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 16)),
      darkGearMat
    );
    const watchCase = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.018, 0.019, 0.012, 16)),
      metalHardwareMat
    );
    watchCase.rotation.z = Math.PI / 2;
    watchCase.position.set(0.034, 0, 0);
    this.watchGroup.add(watchStrap, watchCase);
    this.watchGroup.position.set(0, -0.228, 0);
    this.elbowL.add(this.watchGroup);

    // Weapon mount attached to right hand
    this.weaponMount.position.set(0, -0.052, 0.045);
    this.handR.add(this.weaponMount);

    // --- 12. FULL-BODY SKINNED LEGS, ARTICULATED KNEE PADS & LACED COMBAT BOOTS (Bottom strictly at y=0.00m) ---
    const hipBindY = py + CAM_ANATOMY.hipOffsetY;
    const kneeBindY = hipBindY - CAM_ANATOMY.thighLenM;
    const ankleBindY = kneeBindY - CAM_ANATOMY.shinLenM;
    const bootGeo = this.trackGeo(buildSculptedBootGeometry());

    const buildLeg = (
      side: 1 | -1,
      hip: THREE.Bone,
      knee: THREE.Bone,
      ankle: THREE.Bone
    ) => {
      const hipName: HumanoidBoneName = side === 1 ? 'HipL' : 'HipR';
      const kneeName: HumanoidBoneName = side === 1 ? 'KneeL' : 'KneeR';
      const ankleName: HumanoidBoneName = side === 1 ? 'AnkleL' : 'AnkleR';
      const xOff = side * 0.102;

      // Seamless deformable SkinnedMesh trouser leg spanning Ankle -> Knee -> Hip -> Pelvis (ascending Y for outward normals)
      const legSkinned = createSkinnedAnatomicalLoft(
        [
          { y: ankleBindY + 0.012, rx: 0.048, rz: 0.050, xOff, weights: [{ bone: kneeName, weight: 0.30 }, { bone: ankleName, weight: 0.70 }] },
          { y: ankleBindY + 0.048, rx: 0.052, rz: 0.054, xOff, weights: [{ bone: kneeName, weight: 0.70 }, { bone: ankleName, weight: 0.30 }] },
          { y: kneeBindY - 0.235, rx: 0.056, rz: 0.058, xOff, weights: [{ bone: kneeName, weight: 0.92 }, { bone: ankleName, weight: 0.08 }] },
          { y: kneeBindY - 0.105, rx: 0.065, rz: 0.070, xOff, zOff: -0.005, weights: [{ bone: hipName, weight: 0.10 }, { bone: kneeName, weight: 0.90 }] },
          { y: kneeBindY, rx: 0.064, rz: 0.066, xOff, weights: [{ bone: hipName, weight: 0.42 }, { bone: kneeName, weight: 0.58 }] },
          { y: kneeBindY + 0.045, rx: 0.068, rz: 0.070, xOff, weights: [{ bone: hipName, weight: 0.72 }, { bone: kneeName, weight: 0.28 }] },
          { y: hipBindY - 0.245, rx: 0.078, rz: 0.082, xOff, weights: [{ bone: hipName, weight: 0.92 }, { bone: kneeName, weight: 0.08 }] },
          { y: hipBindY - 0.095, rx: 0.089, rz: 0.095, xOff, weights: [{ bone: hipName, weight: 1.0 }] },
          { y: hipBindY + 0.025, rx: 0.092, rz: 0.096, xOff, weights: [{ bone: 'Pelvis', weight: 0.38 }, { bone: hipName, weight: 0.62 }] },
        ],
        16,
        this.rig,
        this.pantsMat
      );
      this.trackGeo(legSkinned.geometry);
      legSkinned.castShadow = true;
      legSkinned.receiveShadow = true;
      this.root.add(legSkinned);
      this.skinnedLimbMeshes.push(legSkinned);

      // Contoured tactical cargo pocket on outer thigh
      const cargoPocket = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.115, 0.145, 0.02)),
        this.pantsMat
      );
      cargoPocket.rotation.y = side * (Math.PI / 2);
      cargoPocket.position.set(side * 0.079, -0.21, 0.005);
      hip.add(cargoPocket);

      // Sculpted rounded hard-shell Crye-style integrated knee pad
      const kneePad = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.084, 0.098, 0.018)),
        darkGearMat
      );
      kneePad.position.set(0, -0.01, 0.066);
      knee.add(kneePad);

      // Boot upper ankle shaft + padded collar
      const bootShaft = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.051, 0.055, 0.105, 14)),
        this.bootsMat
      );
      bootShaft.position.set(0, -0.008, -0.005);
      ankle.add(bootShaft);

      // Sculpted rounded-toe combat boot body
      const bootBody = new THREE.Mesh(bootGeo, this.bootsMat);
      bootBody.position.set(0, -0.044, 0.045);
      ankle.add(bootBody);

      // Lugged Vibram rubber outsole bottom touching y = -0.09 relative to ankle (world y = 0.00m!)
      const bootSole = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.104, 0.258, 0.018)),
        soleMat
      );
      bootSole.rotation.x = Math.PI / 2;
      bootSole.position.set(0, -0.078, 0.048);
      ankle.add(bootSole);
    };

    buildLeg(1, this.hipL, this.kneeL, this.ankleL);
    buildLeg(-1, this.hipR, this.kneeR, this.ankleR);

    // Enable shadow casting/receiving on body meshes (skip transparent optical glasses lenses!)
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const isLens = obj.name === 'CamGlassesLensL' || obj.name === 'CamGlassesLensR';
        obj.castShadow = !isLens;
        obj.receiveShadow = !isLens;
      }
    });

    // Build live THREE.SkeletonHelper visualization for Character Workshop
    this.buildSkeletonOverlay();
    this.setSkeletonVisible(false);

    // Apply initial appearance
    this.applyAppearance(initialAppearance);
  }

  /**
   * Builds Cam's signature full reddish-brown/auburn beard & connected mustache:
   * 1. Broad, rounded U-contoured inner beard volume derived directly from `sculptCamHeadPoint`
   *    (eliminates pointed/conical chin & hanging curtain strips while conforming cleanly to cheeks & jaw).
   * 2. Multi-layered directional curved hair cards following cheek, gonial jaw, and rounded chin planes
   *    with rich copper/auburn/chestnut strand variation and strict clearance below glasses & in front of ears.
   */
  private buildLayeredAuburnBeard(
    cardGeo: THREE.BufferGeometry,
    tier: TextureQualityTier
  ): void {
    // 1. Broad, rounded surface-conforming inner beard mass strictly constrained to front face/jaw/cheeks
    //    (Three.js SphereGeometry +Z is phi = PI/2; span [0.16*PI, 0.84*PI] = +-61° strictly in front of ears!)
    const shellGeo = new THREE.SphereGeometry(1, 26, 20, Math.PI * 0.16, Math.PI * 0.68, Math.PI * 0.59, Math.PI * 0.39);
    const sPos = shellGeo.attributes.position as THREE.BufferAttribute;
    const sUv = shellGeo.attributes.uv as THREE.BufferAttribute;
    const maxBeardY = CAM_ANATOMY.eyeYInHeadM - 0.028; // Guaranteed clearance below glasses lower rim & cheekbones!

    for (let i = 0; i < sPos.count; i++) {
      const nx = sPos.getX(i);
      const ny = sPos.getY(i);
      const nz = sPos.getZ(i);
      const base = sculptCamHeadPoint(nx, ny, nz);

      // Natural diagonal cheek line: lower near nose/upper cheeks (-0.42), rising smoothly toward sideburns (-0.23)
      const cheekTopNy = -0.42 + Math.min(1, Math.abs(nx) / 0.72) * 0.19;
      const belowCheekLine = Math.max(0, Math.min(1, (cheekTopNy - ny) / 0.16));

      // Broad U-shaped fullness across jaw sides & rounded chin (NO conical V-point at center!)
      const frontMask = Math.max(0, Math.min(1, (nz - 0.16) / 0.70));
      const broadU = Math.exp(-Math.pow(nx / 0.78, 2)); // wide rounded chin/jaw fullness
      const jawSides = Math.exp(-Math.pow((Math.abs(nx) - 0.42) / 0.34, 2));
      const lowerMask = Math.max(0, Math.min(1, (-0.32 - ny) / 0.58));
      const mouthClear =
        Math.exp(-Math.pow(nx / 0.24, 2)) *
        Math.exp(-Math.pow((ny + 0.47) / 0.095, 2)) *
        Math.max(0, nz);

      const thickness =
        belowCheekLine *
        (0.003 + lowerMask * (0.0115 + broadU * 0.0045 + jawSides * 0.004)) *
        frontMask *
        (1 - mouthClear * 0.84);

      // Tuck upper border vertices slightly inside facial skin so zero hard shelf ever protrudes on cheeks
      const tuck = (1 - belowCheekLine) * -0.0028;
      const outX = base.x + nx * (thickness * 0.88 + tuck + lowerMask * jawSides * belowCheekLine * 0.0055);
      const outY = Math.min(
        maxBeardY,
        base.y - lowerMask * frontMask * belowCheekLine * (0.0085 + broadU * 0.0075 + jawSides * 0.0045) + mouthClear * 0.002
      );
      const outZ = Math.max(0.012, base.z + nz * (thickness * 1.10 + tuck));
      sPos.setXYZ(i, outX, outY, outZ);
      sUv.setXY(i, 0.5 + Math.atan2(nx, nz) / (Math.PI * 2), Math.max(0, Math.min(1, (-ny - 0.22) / 0.78)));
    }
    shellGeo.computeVertexNormals();
    const underBeard = new THREE.Mesh(this.trackGeo(shellGeo), this.beardBaseMat);
    underBeard.name = 'CamBeardVolume';
    this.beardLowerJawGroup.add(underBeard);

    // Deterministic seeded PRNG for consistent groomed beard layout
    let s = 884217;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    const hairTints = [
      new THREE.Color(0xdcb08e), // rich warm copper-auburn
      new THREE.Color(0xc47e54), // natural copper-chestnut
      new THREE.Color(0xab643d), // deep burnt auburn
      new THREE.Color(0x884c2e), // dark chestnut under-shadow
      new THREE.Color(0xe6ac7c), // sunlit ginger-copper highlight
    ];

    const upperCards: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3; tint: THREE.Color }> = [];
    const lowerJawCards: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3; tint: THREE.Color }> = [];
    const extraFullCards: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3; tint: THREE.Color }> = [];

    const densityScale = tier === 'low' ? 0.80 : 1.08;
    const dirScratch = new THREE.Vector3();

    // A. Full Sweeping Connected Mustache (flows seamlessly from philtrum down around mouth into beard!)
    const stacheCount = Math.round(46 * densityScale);
    for (let i = 0; i < stacheCount; i++) {
      const u = (i / (stacheCount - 1)) * 2 - 1;
      const absU = Math.abs(u);
      dirScratch.set(u * 0.36, -0.39 - absU * absU * 0.12, 0.90 - absU * 0.14).normalize();
      const surf = sculptCamHeadPoint(dirScratch.x, dirScratch.y, dirScratch.z);
      const w = 0.013 + rand() * 0.004;
      const h = 0.018 + absU * 0.011 + rand() * 0.004;
      upperCards.push({
        pos: new THREE.Vector3(
          surf.x + (rand() - 0.5) * 0.002,
          Math.min(maxBeardY - 0.015, surf.y + 0.001 + (rand() - 0.5) * 0.0015),
          surf.z + 0.0038 + (rand() - 0.5) * 0.0015
        ),
        rot: new THREE.Euler(-0.14 + rand() * 0.07, u * 0.44, -u * 0.52 + (rand() - 0.5) * 0.07),
        scale: new THREE.Vector3(w, h, 0.014),
        tint: hairTints[Math.floor(rand() * hairTints.length)],
      });
    }

    // B. Surface-conforming cheek transitions, sideburns & broad jawline (follows natural diagonal cheek line!)
    const cheekLayers = [
      { nyMin: -0.38, nyMax: -0.50, outOff: 0.0042, len: 0.023, count: Math.round(52 * densityScale), target: upperCards },
      { nyMin: -0.45, nyMax: -0.60, outOff: 0.0076, len: 0.031, count: Math.round(68 * densityScale), target: lowerJawCards },
      { nyMin: -0.56, nyMax: -0.76, outOff: 0.0108, len: 0.036, count: Math.round(72 * densityScale), target: lowerJawCards },
    ];

    for (const layer of cheekLayers) {
      for (let i = 0; i < layer.count; i++) {
        // Strictly anterior jawline & cheeks (+-1.06 rad = +-60.7 deg, cleanly stopping in front of ears!)
        const angle = ((i + rand() * 0.40) / layer.count) * 2.12 - 1.06;
        const absA = Math.abs(angle);

        // Natural diagonal cheek-line: low near mouth corners/nose, rising smoothly toward sideburns
        let ny = THREE.MathUtils.lerp(layer.nyMin, layer.nyMax, rand());
        if (absA > 0.52) {
          ny += (absA - 0.52) * 0.28;
        }
        if (absA < 0.31 && ny > -0.52) {
          ny = -0.54 - rand() * 0.08; // clear mouth opening & nose alae, populate soul-patch cleanly under lower lip
        }

        const horiz = Math.sqrt(Math.max(0.08, 1 - ny * ny));
        const nx = Math.sin(angle) * horiz;
        const nz = Math.cos(angle) * horiz;
        const surf = sculptCamHeadPoint(nx, ny, nz);

        const cardW = 0.018 + rand() * 0.0055;
        // Uniform broad masculine fullness across chin AND jaw sides (eliminates narrow V-taper!)
        const uShapeFullness = 0.94 + Math.cos(absA * 0.72) * 0.10;
        const cardH = layer.len * (0.88 + rand() * 0.20) * uShapeFullness;

        // Follow facial surface closely & curve cleanly under the jaw (zero hanging curtain look)
        const underJawPitch = ny < -0.48 ? 0.28 + (-0.48 - ny) * 0.78 : -0.04 - rand() * 0.06;
        layer.target.push({
          pos: new THREE.Vector3(
            surf.x + nx * (layer.outOff + (ny < -0.45 ? 0.0025 : 0)),
            Math.min(maxBeardY, surf.y + 0.0015),
            surf.z + nz * (layer.outOff + 0.0025)
          ),
          rot: new THREE.Euler(
            underJawPitch,
            angle + (rand() - 0.5) * 0.10,
            -Math.sin(angle) * 0.22 + (rand() - 0.5) * 0.06
          ),
          scale: new THREE.Vector3(cardW, cardH, 0.015),
          tint: hairTints[Math.floor(rand() * hairTints.length)],
        });
      }
    }

    // C. Broad Rounded Lower Chin & Under-Jaw Beard Layer (full rounded masculine U-bottom, zero pointed cone!)
    const lowerCount = Math.round(80 * densityScale);
    for (let i = 0; i < lowerCount; i++) {
      const angle = ((i + rand() * 0.48) / lowerCount) * 1.88 - 0.94;
      const absA = Math.abs(angle);
      const ny = -0.66 - rand() * 0.20;
      const horiz = Math.sqrt(Math.max(0.06, 1 - ny * ny));
      const nx = Math.sin(angle) * horiz;
      const nz = Math.cos(angle) * horiz;
      const surf = sculptCamHeadPoint(nx, ny, nz);

      // Smooth rounded U-arc across the entire lower chin & jaw corners
      const roundedArc = Math.pow(Math.max(0, Math.cos(absA * 0.95)), 0.55);
      const cardW = 0.0185 + rand() * 0.006;
      const cardH = 0.020 + roundedArc * 0.014 + rand() * 0.007;

      extraFullCards.push({
        pos: new THREE.Vector3(
          surf.x + nx * 0.012,
          Math.min(maxBeardY, surf.y - 0.002 - roundedArc * 0.004),
          surf.z + nz * 0.013
        ),
        rot: new THREE.Euler(
          0.42 + rand() * 0.18,
          angle + (rand() - 0.5) * 0.12,
          -Math.sin(angle) * 0.16 + (rand() - 0.5) * 0.07
        ),
        scale: new THREE.Vector3(cardW, cardH, 0.015),
        tint: hairTints[Math.floor(rand() * hairTints.length)],
      });
    }

    const buildInstancedCards = (
      items: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3; tint: THREE.Color }>,
      name: string
    ): THREE.InstancedMesh => {
      const inst = new THREE.InstancedMesh(cardGeo, this.beardCardMat, items.length);
      inst.name = name;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        dummy.position.copy(it.pos);
        dummy.rotation.copy(it.rot);
        dummy.scale.copy(it.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        inst.setColorAt(i, it.tint);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = true;
      inst.receiveShadow = true;
      return inst;
    };

    this.beardFullGroup.add(buildInstancedCards(upperCards, 'CamBeardUpperCards'));
    this.beardLowerJawGroup.add(buildInstancedCards(lowerJawCards, 'CamBeardLowerCards'));
    this.beardTrimExtra.add(buildInstancedCards(extraFullCards, 'CamBeardFullCards'));
    this.beardLowerJawGroup.add(this.beardTrimExtra);
    this.beardFullGroup.add(this.beardLowerJawGroup);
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
    // Live THREE.SkeletonHelper bound to Cam's actual 19-bone hierarchy (mounted to scene root by engine so world matrices never double-apply!)
    this.skeletonHelper = new THREE.SkeletonHelper(this.pelvis);
    const helperMat = this.skeletonHelper.material as THREE.LineBasicMaterial;
    helperMat.depthTest = false;
    helperMat.transparent = true;
    helperMat.opacity = 0.96;
    this.skeletonHelper.renderOrder = 25;
    this.skeletonHelper.visible = false;

    // Live joint spheres parented directly to each real THREE.Bone
    const jointMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe8b24c,
        depthTest: false,
        transparent: true,
        opacity: 0.94,
      })
    );
    const jointGeo = this.trackGeo(new THREE.SphereGeometry(0.02, 8, 8));
    this.jointMarkerMeshes = [];
    for (const bone of this.skeleton.bones) {
      const marker = new THREE.Mesh(jointGeo, jointMat);
      marker.renderOrder = 26;
      marker.visible = false;
      bone.add(marker);
      this.jointMarkerMeshes.push(marker);
    }
  }

  public getSkeletonHelper(): THREE.SkeletonHelper | null {
    return this.skeletonHelper;
  }

  public setSkeletonVisible(visible: boolean): void {
    this.skeletonGroup.visible = visible;
    if (this.skeletonHelper) {
      this.skeletonHelper.visible = visible;
    }
    for (const m of this.jointMarkerMeshes) {
      m.visible = visible;
    }
  }

  public setThirdPersonVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public applyAppearance(appearance: CamAppearance): void {
    this.appearance = { ...appearance };

    // Skin tone tint (calibrated under ACESFilmic so skull & cheeks show sculptural shading, never blown-out)
    const skinMap = {
      fair_warm: 0xdfb89f,
      weathered_tan: 0xc99c7e,
      olive_field: 0xbd987a,
    };
    this.skinMat.color.setHex(skinMap[appearance.skinTone]);

    // Beard fullness & silhouette
    this.beardTrimExtra.visible = appearance.beardStyle !== 'trimmed_auburn';
    this.beardFullGroup.scale.setScalar(appearance.beardStyle === 'heavy_rugged' ? 1.06 : 1.0);

    // Glasses toggle & frame finish
    this.glassesGroup.visible = appearance.glassesEnabled;
    const frameColors = {
      matte_black: 0x0e1012,
      gunmetal: 0x454b52,
      tortoise: 0x4b2f1d,
    };
    this.glassesFrameMat.color.setHex(frameColors[appearance.glassesFrame]);

    // Headgear
    this.commsHeadsetGroup.visible = appearance.headgear === 'comms_headset';
    this.capGroup.visible = appearance.headgear === 'tactical_cap';

    // Shirt fabric rebuild with matching normal/roughness maps (richer dark tactical contrast)
    const shirtColors: Record<CamAppearance['shirtStyle'], { hex: string; style: 'ripstop' | 'multicam' }> = {
      combat_od: { hex: '#3d4733', style: 'multicam' },
      combat_multicam: { hex: '#58523e', style: 'multicam' },
      henley_charcoal: { hex: '#282d32', style: 'ripstop' },
      field_tan: { hex: '#807159', style: 'ripstop' },
    };
    const sc = shirtColors[appearance.shirtStyle];
    const nextShirt = createTacticalFabricBundle(sc.hex, sc.style, this.qualityTier, 4);
    this.shirtMat.map?.dispose();
    this.shirtMat.normalMap?.dispose();
    this.shirtMat.roughnessMap?.dispose();
    this.shirtMat.map = nextShirt.albedoMap;
    this.shirtMat.normalMap = nextShirt.normalMap;
    this.shirtMat.roughnessMap = nextShirt.roughnessMap;
    this.shirtMat.needsUpdate = true;
    this.disposableTextures.push(nextShirt.albedoMap, nextShirt.normalMap, nextShirt.roughnessMap);

    // Vest
    this.vestGroup.visible = appearance.vestStyle !== 'none';
    const vestColors = {
      plate_carrier_coyote: 0xc2b294,
      plate_carrier_ranger: 0x7a876f,
      chest_rig_black: 0x484d52,
      none: 0xc2b294,
    };
    this.vestMat.color.setHex(vestColors[appearance.vestStyle]);

    // Pants
    const pantsColors = {
      tactical_khaki: 0xd4c7ad,
      tactical_ranger: 0x8a947d,
      tactical_charcoal: 0x62676d,
    };
    this.pantsMat.color.setHex(pantsColors[appearance.pantsStyle]);

    // Gloves
    const gloveColors = {
      mechanix_black: 0x222528,
      coyote_leather: 0x876f52,
      fingerless_olive: 0x48513f,
    };
    this.glovesMat.color.setHex(gloveColors[appearance.glovesStyle]);

    // Boots
    const bootColors = {
      coyote_suede: 0xd6c0a1,
      black_tactical: 0x464a4f,
      weathered_brown: 0x8c6446,
    };
    this.bootsMat.color.setHex(bootColors[appearance.bootsStyle]);

    // Watch
    this.watchGroup.visible = appearance.watchAccessory;

    // Expression
    this.applyExpression(appearance.expression);
  }

  public setFacialDetail(tier: TextureQualityTier): void {
    this.facialDetailTier = tier;
    if (tier === 'low' && this.headMesh.morphTargetInfluences) {
      // Lightweight mode on low-end Android: keep subtle expression static and disable per-frame micro-morph updates
      for (let i = 0; i < this.headMesh.morphTargetInfluences.length; i++) {
        this.headMesh.morphTargetInfluences[i] = 0;
      }
      this.applyExpressionMorphTargetsImmediate();
    }
  }

  public getMorphTargetWeight(name: CamFacialMorphName): number {
    const dict = this.headMesh.morphTargetDictionary;
    const inf = this.headMesh.morphTargetInfluences;
    if (!dict || !inf) return 0;
    const idx = dict[name];
    return typeof idx === 'number' ? inf[idx] ?? 0 : 0;
  }

  private applyExpressionMorphTargetsImmediate(): void {
    const dict = this.headMesh.morphTargetDictionary;
    const inf = this.headMesh.morphTargetInfluences;
    if (!dict || !inf) return;
    const detailScale = this.facialDetailTier === 'low' ? 0.5 : 1.0;
    for (const name of CAM_FACIAL_MORPH_NAMES) {
      const idx = dict[name];
      if (typeof idx === 'number') {
        inf[idx] = this.targetMorphWeights[name] * detailScale;
      }
    }
  }

  public applyExpression(expr: FacialExpression): void {
    // Reset brow offset relative to brow-ridge anchor + facial morph target goals
    const midDir = new THREE.Vector3(0.31, 0.19, 0.93).normalize();
    const baseBrowY = sculptCamHeadPoint(midDir.x, midDir.y, midDir.z).y + 0.001;

    this.browL.position.y = baseBrowY;
    this.browR.position.y = baseBrowY;
    this.browL.rotation.z = 0;
    this.browR.rotation.z = 0;
    this.mouthGroup.position.y = 0;
    this.mouthGroup.scale.set(1, 1, 1);

    this.targetMorphWeights.browFurrow = 0;
    this.targetMorphWeights.browRaise = 0;
    this.targetMorphWeights.jawOpen = 0;
    this.targetMorphWeights.smile = 0;
    this.targetMorphWeights.grimace = 0;

    if (expr === 'focused') {
      this.browL.position.y = baseBrowY - 0.0025;
      this.browR.position.y = baseBrowY - 0.0025;
      this.browL.rotation.z = -0.14;
      this.browR.rotation.z = 0.14;
      this.targetMorphWeights.browFurrow = 0.45;
    } else if (expr === 'stern') {
      this.browL.position.y = baseBrowY - 0.0042;
      this.browR.position.y = baseBrowY - 0.0042;
      this.browL.rotation.z = -0.22;
      this.browR.rotation.z = 0.22;
      this.mouthGroup.scale.set(0.95, 0.86, 1);
      this.targetMorphWeights.browFurrow = 0.85;
      this.targetMorphWeights.grimace = 0.42;
    } else if (expr === 'determined') {
      this.browL.position.y = baseBrowY - 0.0032;
      this.browR.position.y = baseBrowY - 0.0032;
      this.browL.rotation.z = -0.18;
      this.browR.rotation.z = 0.18;
      this.mouthGroup.position.y = -0.001;
      this.targetMorphWeights.browFurrow = 0.65;
      this.targetMorphWeights.grimace = 0.22;
    } else if (expr === 'alert') {
      this.browL.position.y = baseBrowY + 0.0032;
      this.browR.position.y = baseBrowY + 0.0032;
      this.browL.rotation.z = 0.08;
      this.browR.rotation.z = -0.08;
      this.targetMorphWeights.browRaise = 0.72;
      this.targetMorphWeights.jawOpen = 0.12;
    } else if (expr === 'relaxed') {
      this.browL.position.y = baseBrowY + 0.0016;
      this.browR.position.y = baseBrowY + 0.0016;
      this.mouthGroup.scale.set(1.06, 1.05, 1);
      this.targetMorphWeights.smile = 0.58;
      this.targetMorphWeights.browRaise = 0.15;
    }

    this.applyExpressionMorphTargetsImmediate();
  }

  public update(dt: number, input: CamRigAnimationInput): void {
    const speedScale = THREE.MathUtils.clamp(input.playbackSpeed ?? 1, 0.1, 2.5);
    const safeDt = input.paused ? 0 : Math.min(dt, 0.05) * speedScale;
    const hasManualScrub = input.manualScrubPhase01 != null;
    if (hasManualScrub) {
      this.elapsed = (input.manualScrubPhase01 ?? 0) * 2.4;
    } else if (input.loop === false) {
      this.elapsed = Math.min(2.4, this.elapsed + safeDt);
    } else {
      this.elapsed += safeDt;
    }

    // Natural smooth eyelid blinking + facial morph target animation (scales by facialDetailTier)
    this.blinkTimer -= safeDt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = 2.4 + (Math.sin(this.elapsed * 3.7) * 0.5 + 0.5) * 3.2;
    }
    const blinkWindow = this.blinkTimer < 0.13 ? Math.sin((this.blinkTimer / 0.13) * Math.PI) : 0;
    this.blinkAmount = THREE.MathUtils.damp(this.blinkAmount, blinkWindow, 24, safeDt || 0.016);
    // Natural alert resting eyelid pose (eliminates sleepy/droopy lids while preserving full blinking!)
    const restingHood =
      this.appearance.expression === 'alert'
        ? -0.14
        : this.appearance.expression === 'focused'
          ? -0.06
          : this.appearance.expression === 'determined'
            ? -0.04
            : this.appearance.expression === 'relaxed'
              ? -0.02
              : 0.02;
    this.eyelidL.rotation.x = restingHood + this.blinkAmount * (0.86 - restingHood);
    this.eyelidR.rotation.x = restingHood + this.blinkAmount * (0.86 - restingHood);

    const dict = this.headMesh.morphTargetDictionary;
    const inf = this.headMesh.morphTargetInfluences;
    if (dict && inf && this.facialDetailTier !== 'low') {
      const mDt = safeDt || 0.016;
      const recoilTense = THREE.MathUtils.clamp(input.recoilKick * 0.85, 0, 0.85);
      const exertionJaw = THREE.MathUtils.clamp(
        this.targetMorphWeights.jawOpen +
          (input.moveSpeed > 4.8 ? 0.18 + Math.sin(this.elapsed * 4.5) * 0.08 : 0) +
          recoilTense * 0.22,
        0,
        1
      );
      const goals: Record<CamFacialMorphName, number> = {
        blinkL: this.blinkAmount,
        blinkR: this.blinkAmount,
        browFurrow: THREE.MathUtils.clamp(
          this.targetMorphWeights.browFurrow + (input.isAiming ? 0.22 : 0) + recoilTense * 0.25,
          0,
          1
        ),
        browRaise: this.targetMorphWeights.browRaise,
        jawOpen: exertionJaw,
        smile: this.targetMorphWeights.smile * (1 - recoilTense * 0.7),
        grimace: THREE.MathUtils.clamp(this.targetMorphWeights.grimace + recoilTense * 0.55, 0, 1),
      };
      for (const name of CAM_FACIAL_MORPH_NAMES) {
        const idx = dict[name];
        if (typeof idx === 'number') {
          inf[idx] = THREE.MathUtils.damp(inf[idx], goals[name], 16, mDt);
        }
      }
      // Sync lower beard & mouth softly with jawOpen morph weight so jaw movement never detaches beard
      const liveJaw = inf[dict.jawOpen] ?? 0;
      this.beardLowerJawGroup.position.y = -liveJaw * 0.011;
      this.beardLowerJawGroup.rotation.x = liveJaw * 0.08;
      this.mouthGroup.position.y = -liveJaw * 0.006;
    }

    // Subtle realistic eye gaze tracking
    const gazeY = THREE.MathUtils.clamp(input.gazeYaw ?? Math.sin(this.elapsed * 0.55) * 0.12, -0.24, 0.24);
    const gazeX = THREE.MathUtils.clamp(input.gazePitch ?? 0, -0.16, 0.16);
    this.eyeL.rotation.y = gazeY;
    this.eyeR.rotation.y = gazeY;
    this.eyeL.rotation.x = gazeX;
    this.eyeR.rotation.x = gazeX;

    // Determine effective mode from workshop preset or live gameplay movement
    const preset = input.preset;
    let targetPelvisY: number = CAM_ANATOMY.pelvisY;
    let targetPelvisPitch = 0;
    let targetPelvisRoll = 0;
    let targetPelvisYaw = 0;
    let targetSpinePitch = 0.025;
    let targetSpineYaw = 0;
    let targetSpineRoll = 0;
    let targetHeadPitch = 0;
    let targetHeadYaw = 0;

    let legSwingL = 0;
    let legSwingR = 0;
    let hipRollL = 0;
    let hipRollR = 0;
    let kneeBendL = 0.05;
    let kneeBendR = 0.05;
    let anklePitchL = 0;
    let anklePitchR = 0;

    let armPitchL = -0.78;
    let armYawL = -0.44;
    let elbowBendL = -0.96;

    let armPitchR = -0.84;
    let armYawR = 0.28;
    let elbowBendR = -1.04;
    let wristRollR = 0;

    const breathe = Math.sin(this.elapsed * 2.0);
    const weightShift = Math.sin(this.elapsed * 0.72) * 0.018;

    const speed =
      preset === 'walk'
        ? 2.2
        : preset === 'jog'
          ? 4.2
          : preset === 'sprint'
            ? 6.5
            : input.moveSpeed;

    const isSwimming = preset === 'swim' || input.waterDepth > 1.15;
    const isSniperProne = preset === 'sniper_prone';
    const isSniperKneel = preset === 'sniper_kneel';
    const isSniperStand = preset === 'sniper_stand';
    const isProne = preset === 'prone' || isSniperProne;
    const isCrouch = preset === 'crouch';
    const isKneel = preset === 'kneel' || isSniperKneel;
    const isJump = preset === 'jump' || !input.isGrounded;
    const isInteract = preset === 'interact' || input.interactTimer > 0;
    const isReloadPreset = preset === 'reload';
    const reloadStyle: WeaponReloadStyle = input.reloadStyle ?? 'rifle';
    const reloadProgress = isReloadPreset
      ? (hasManualScrub ? (input.manualScrubPhase01 ?? 0) : (this.elapsed % 2.1) / 2.1)
      : (input.reloadProgress01 ?? 0);
    const reloadBlend = isReloadPreset
      ? Math.sin(Math.min(1, reloadProgress * 1.15) * Math.PI)
      : (input.leftHandReloadBlend01 ?? 0);
    const reloadTilt = isReloadPreset
      ? Math.sin(reloadProgress * Math.PI)
      : (input.reloadTilt01 ?? 0);
    const isReloading = isReloadPreset || reloadBlend > 0.02;
    const isAim = !isReloading && (preset === 'weapon_aim' || isSniperStand || isSniperKneel || isSniperProne || input.isAiming);
    const isWeaponReady = preset === 'weapon_ready';
    const isWeatherReact = preset === 'weather_react' || (input.weatherRain && speed < 0.3 && !isAim && !isReloading);
    const equipOffset = input.equipOffset01 ?? 0;
    const boltCycle01 = input.boltCycle01 ?? 0;

    if (hasManualScrub) {
      this.gaitPhase = (input.manualScrubPhase01 ?? 0) * Math.PI * 2;
    }

    if (isSwimming) {
      if (!hasManualScrub) this.gaitPhase += safeDt * 4.4;
      targetPelvisY = 0.62;
      targetPelvisPitch = 1.18;
      targetHeadPitch = -0.75;
      legSwingL = Math.sin(this.gaitPhase) * 0.48;
      legSwingR = -Math.sin(this.gaitPhase) * 0.48;
      kneeBendL = 0.35;
      kneeBendR = 0.35;
      anklePitchL = 0.45;
      anklePitchR = 0.45;
      armPitchL = -1.6 + Math.cos(this.gaitPhase) * 0.65;
      armPitchR = -1.6 - Math.cos(this.gaitPhase) * 0.65;
      elbowBendL = -0.5;
      elbowBendR = -0.5;
    } else if (isSniperProne) {
      // Sniper Study: Grounded Prone Marksman Stance (splayed boots, elevated chest, steady cheek weld)
      const slowBreath = Math.sin(this.elapsed * 1.15) * 0.008;
      targetPelvisY = 0.185;
      targetPelvisPitch = 1.48;
      targetSpinePitch = -0.28 + slowBreath;
      targetSpineYaw = -0.16;
      targetHeadPitch = -1.16;
      targetHeadYaw = 0.14;
      legSwingL = 0.04;
      legSwingR = -0.04;
      hipRollL = 0.22;
      hipRollR = -0.22;
      kneeBendL = 0.08;
      kneeBendR = 0.08;
      anklePitchL = 0.55;
      anklePitchR = 0.55;
      armPitchL = -1.78;
      armYawL = -0.34;
      elbowBendL = -1.12;
      armPitchR = -1.55;
      armYawR = 0.20;
      elbowBendR = -1.45;
    } else if (isProne) {
      targetPelvisY = 0.2;
      targetPelvisPitch = 1.46;
      targetSpinePitch = -0.2;
      targetHeadPitch = -1.05;
      legSwingL = 0.05;
      legSwingR = -0.05;
      hipRollL = 0.12;
      hipRollR = -0.12;
      kneeBendL = 0.12;
      kneeBendR = 0.12;
      anklePitchL = 0.42;
      anklePitchR = 0.42;
      armPitchL = -1.55;
      armPitchR = -1.65;
      elbowBendL = -1.05;
      elbowBendR = -1.1;
    } else if (isSniperKneel) {
      // Sniper Study: Supported Kneeling Marksman Stance (left shoulder forward, right shoulder pocketed)
      const slowBreath = Math.sin(this.elapsed * 1.25) * 0.006;
      targetPelvisY = 0.58;
      targetSpinePitch = 0.14 + slowBreath;
      targetSpineYaw = -0.34;
      targetHeadPitch = -0.04;
      targetHeadYaw = 0.28;
      legSwingL = -1.08;
      kneeBendL = 1.18;
      anklePitchL = -0.10;
      legSwingR = 0.38;
      kneeBendR = 1.50;
      anklePitchR = 0.50;
      armPitchL = -1.06;
      armYawL = -0.34;
      elbowBendL = -1.02;
      armPitchR = -0.34;
      armYawR = 0.44;
      elbowBendR = -1.94;
    } else if (isKneel) {
      targetPelvisY = 0.62;
      targetSpinePitch = 0.08;
      legSwingL = -0.95;
      kneeBendL = 1.15;
      anklePitchL = -0.18;
      legSwingR = 0.35;
      kneeBendR = 1.45;
      anklePitchR = 0.45;
      armPitchL = -0.75;
      armPitchR = -0.95;
      elbowBendL = -0.9;
      elbowBendR = -0.95;
    } else if (isCrouch) {
      targetPelvisY = 0.68;
      targetSpinePitch = 0.22;
      if (speed > 0.2) {
        if (!hasManualScrub) this.gaitPhase += safeDt * speed * 2.1;
        legSwingL = -0.55 + Math.sin(this.gaitPhase) * 0.45;
        legSwingR = -0.55 - Math.sin(this.gaitPhase) * 0.45;
        anklePitchL = -Math.sin(this.gaitPhase) * 0.18;
        anklePitchR = Math.sin(this.gaitPhase) * 0.18;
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
      anklePitchL = 0.24;
      anklePitchR = 0.18;
      armPitchL = -0.65;
      armPitchR = -0.55;
    } else if (speed > 0.15) {
      const strideFreq = speed > 5.0 ? 2.15 : 2.35;
      if (!hasManualScrub) this.gaitPhase += safeDt * speed * strideFreq;
      const amp = Math.min(0.84, 0.26 + speed * 0.086);
      const bob = Math.abs(Math.sin(this.gaitPhase)) * (speed > 5 ? 0.052 : 0.03);
      targetPelvisY = 0.95 + bob;
      targetPelvisYaw = -Math.sin(this.gaitPhase) * 0.075;
      targetPelvisRoll = Math.sin(this.gaitPhase) * 0.032;
      targetSpinePitch = speed > 5.0 ? 0.21 : 0.08;
      targetSpineYaw = Math.sin(this.gaitPhase) * 0.105;
      targetSpineRoll = THREE.MathUtils.clamp(-input.strafeSpeed * 0.032, -0.14, 0.14);

      legSwingL = Math.sin(this.gaitPhase) * amp;
      legSwingR = -Math.sin(this.gaitPhase) * amp;
      kneeBendL = Math.max(0.06, Math.cos(this.gaitPhase) * amp * 1.15);
      kneeBendR = Math.max(0.06, -Math.cos(this.gaitPhase) * amp * 1.15);
      anklePitchL = -legSwingL * 0.35 + (kneeBendL > 0.4 ? 0.22 : -0.06);
      anklePitchR = -legSwingR * 0.35 + (kneeBendR > 0.4 ? 0.22 : -0.06);

      if (speed > 5.2 && !isAim && !isReloading) {
        armPitchL = -0.78 + Math.sin(this.gaitPhase) * 0.22;
        armYawL = -0.48;
        elbowBendL = -1.2;
        armPitchR = -0.62 - Math.sin(this.gaitPhase) * 0.18;
        armYawR = 0.32;
        elbowBendR = -1.15;
      }
    } else if (isSniperStand) {
      // Sniper Study: Braced Standing Precision Marksman Stance (angled bladed hips, cheek weld)
      const slowBreath = Math.sin(this.elapsed * 1.2) * 0.004;
      targetPelvisY = CAM_ANATOMY.pelvisY - 0.015 + slowBreath;
      targetPelvisYaw = -0.24;
      targetSpinePitch = 0.04;
      targetSpineYaw = 0.34;
      targetHeadPitch = 0.04;
      targetHeadYaw = -0.22;
      legSwingL = -0.10;
      legSwingR = 0.12;
      kneeBendL = 0.12;
      kneeBendR = 0.10;
    } else {
      targetPelvisY = CAM_ANATOMY.pelvisY + breathe * 0.005;
      targetPelvisRoll = weightShift * 0.65;
      targetSpineRoll = -weightShift * 0.55;
      targetSpineYaw = Math.sin(this.elapsed * 0.58) * 0.032;
      targetHeadYaw = Math.sin(this.elapsed * 0.42) * 0.055;
    }

    if (input.turnRate) {
      targetHeadYaw += THREE.MathUtils.clamp(input.turnRate * 0.09, -0.22, 0.22);
      targetSpineYaw += THREE.MathUtils.clamp(input.turnRate * 0.04, -0.12, 0.12);
    }

    // Weapon-specific handling / Aim / Reload / Post-shot bolt-cycle choreography
    if (isReloading) {
      targetSpineYaw += 0.18;
      targetHeadPitch += 0.14 * reloadTilt;
      targetHeadYaw -= 0.12 * reloadTilt;

      if (reloadStyle === 'handgun') {
        // Compact high-workspace handgun reload
        armPitchR = -1.20 - reloadTilt * 0.10;
        armYawR = 0.28;
        elbowBendR = -1.18;
        wristRollR = reloadTilt * 0.42;
        if (reloadProgress < 0.34) {
          armPitchL = -1.12; armYawL = -0.42; elbowBendL = -1.24;
        } else if (reloadProgress < 0.58) {
          armPitchL = -0.45; armYawL = -0.22; elbowBendL = -1.42;
        } else if (reloadProgress < 0.78) {
          armPitchL = -1.16; armYawL = -0.44; elbowBendL = -1.22;
        } else {
          armPitchL = -1.28; armYawL = -0.36; elbowBendL = -1.10;
        }
      } else if (reloadStyle === 'shotgun_pump' || reloadStyle === 'shotgun_auto') {
        // Under-receiver tubular shell-feed cadence + final forend pump / bolt sweep
        const shellWave = Math.sin(reloadProgress * Math.PI * 6);
        armPitchR = -0.96 - reloadTilt * 0.14;
        armYawR = 0.18 + reloadTilt * 0.18;
        elbowBendR = -0.96;
        wristRollR = reloadTilt * 0.48;
        if (reloadProgress < 0.76) {
          armPitchL = -0.82 - Math.abs(shellWave) * 0.24;
          armYawL = -0.44;
          elbowBendL = -1.16 - shellWave * 0.18;
        } else {
          armPitchL = -1.14 + Math.sin(((reloadProgress - 0.76) / 0.24) * Math.PI) * 0.22;
          armYawL = -0.46;
          elbowBendL = -0.94;
        }
      } else if (reloadStyle === 'precision_bolt') {
        // Precision chassis reload with deliberate right-hand bolt confirmation
        armPitchR = -0.98 - reloadTilt * 0.12;
        armYawR = 0.18 + reloadTilt * 0.12;
        elbowBendR = -0.98;
        wristRollR = reloadTilt * 0.28;
        if (reloadProgress < 0.34) {
          armPitchL = -0.98; armYawL = -0.48; elbowBendL = -1.10;
        } else if (reloadProgress < 0.58) {
          armPitchL = -0.48; armYawL = -0.32; elbowBendL = -1.36;
        } else if (reloadProgress < 0.76) {
          armPitchL = -1.04; armYawL = -0.50; elbowBendL = -1.08;
        } else {
          // Right hand cycles bolt rearward while left steadies forend
          const bWave = Math.sin(((reloadProgress - 0.76) / 0.24) * Math.PI);
          armPitchR = -1.16 + bWave * 0.22;
          armYawR = 0.04;
          elbowBendR = -1.18 - bWave * 0.24;
          armPitchL = -1.16; armYawL = -0.46; elbowBendL = -0.92;
        }
      } else if (reloadStyle === 'lmg_belt') {
        // Belt-fed GPMG (M240B) 3P choreography: lift hinged top cover -> swap ammo pouch -> drape linked brass -> slam cover shut
        armPitchR = -0.94 - reloadTilt * 0.10;
        armYawR = 0.16 + reloadTilt * 0.12;
        elbowBendR = -0.92;
        wristRollR = reloadTilt * 0.24;
        if (reloadProgress < 0.22) {
          armPitchL = -1.22; armYawL = -0.34; elbowBendL = -0.88;
        } else if (reloadProgress < 0.56) {
          armPitchL = -0.50; armYawL = -0.32; elbowBendL = -1.36;
        } else if (reloadProgress < 0.72) {
          armPitchL = -1.08; armYawL = -0.44; elbowBendL = -1.04;
        } else if (reloadProgress < 0.88) {
          armPitchL = -1.24; armYawL = -0.34; elbowBendL = -0.90;
        } else {
          armPitchL = -1.06; armYawL = -0.46; elbowBendL = -0.96;
        }
      } else if (reloadStyle === 'lmg_mag') {
        // RPK heavy 45-rd curved / 75-rd drum swap
        armPitchR = -0.98 - reloadTilt * 0.12;
        armYawR = 0.20 + reloadTilt * 0.14;
        elbowBendR = -0.98;
        wristRollR = reloadTilt * 0.34;
        if (reloadProgress < 0.36) {
          armPitchL = -0.96; armYawL = -0.46; elbowBendL = -1.14;
        } else if (reloadProgress < 0.56) {
          armPitchL = -0.46; armYawL = -0.34; elbowBendL = -1.38;
        } else if (reloadProgress < 0.76) {
          armPitchL = -1.04; armYawL = -0.48; elbowBendL = -1.10;
        } else {
          armPitchL = -1.16; armYawL = -0.38; elbowBendL = -0.94;
        }
      } else {
        // Rifle / SMG / DMR tactical box-magazine swap
        armPitchR = -1.04 - reloadTilt * 0.12;
        armYawR = 0.22 + reloadTilt * 0.14;
        elbowBendR = -1.02;
        wristRollR = reloadTilt * 0.36;
        if (reloadProgress < 0.36) {
          armPitchL = -1.02; armYawL = -0.48; elbowBendL = -1.12;
        } else if (reloadProgress < 0.58) {
          armPitchL = -0.52; armYawL = -0.35; elbowBendL = -1.36;
        } else if (reloadProgress < 0.76) {
          armPitchL = -1.06; armYawL = -0.50; elbowBendL = -1.10;
        } else {
          armPitchL = -1.18; armYawL = -0.42; elbowBendL = -0.96;
        }
      }
    } else if (isAim) {
      if (!isSniperProne && !isSniperKneel) {
        // Right-handed bladed stance: negative spineYaw rotates right shoulder BACK (-Z) into stock pocket
        // and left shoulder FORWARD (+Z) so support hand locks solidly onto every weapon's foregrip!
        targetSpineYaw = isSniperStand ? -0.40 : -0.34;
        targetHeadYaw = isSniperStand ? 0.32 : 0.26;
        if (input.weaponCategory === 'handgun') {
          // Extended two-handed isosceles handgun presentation
          targetSpineYaw = -0.12;
          targetHeadYaw = 0.10;
          armPitchR = -1.36 - input.recoilKick * 0.22;
          armYawR = 0.22;
          elbowBendR = -0.36;
          armPitchL = -1.36 - input.recoilKick * 0.20;
          armYawL = -0.26;
          elbowBendL = -0.36;
        } else {
          // Natural cheek-weld / shoulder-pocketed long-gun aim (handR tucked near right clavicle)
          armPitchR = -0.32 - input.recoilKick * 0.18;
          armYawR = 0.44;
          elbowBendR = -1.98;
          armPitchL = -1.14 - input.recoilKick * 0.18;
          armYawL = -0.44;
          elbowBendL = -0.92;
        }
      }
      // Post-shot bolt-action right-hand cycle in 3P for M40A5
      if (reloadStyle === 'precision_bolt' && boltCycle01 > 0.05) {
        armPitchR += boltCycle01 * 0.22;
        elbowBendR -= boltCycle01 * 0.34;
        wristRollR += boltCycle01 * 0.32;
      }
    } else if (isWeaponReady) {
      targetSpineYaw = -0.24;
      targetHeadYaw = 0.18;
      if (input.weaponCategory === 'handgun') {
        armPitchR = -0.88 - input.recoilKick * 0.16;
        armYawR = 0.22;
        elbowBendR = -0.78;
        armPitchL = -0.88 - input.recoilKick * 0.14;
        armYawL = -0.32;
        elbowBendL = -0.78;
      } else {
        armPitchR = -0.22 - input.recoilKick * 0.14;
        armYawR = 0.52;
        elbowBendR = -1.78;
        armPitchL = -0.78 - input.recoilKick * 0.14;
        armYawL = -0.44;
        elbowBendL = -1.04;
      }
    } else if (isInteract) {
      armPitchL = -1.15;
      armYawL = 0.18;
      elbowBendL = -0.45;
    } else if (isWeatherReact) {
      targetHeadPitch = 0.14;
      armPitchL = -1.35;
      armYawL = 0.36;
      elbowBendL = -1.35;
    }

    if (input.portraitMode) {
      // Character Studio face_closeup portrait posture: arms relaxed cleanly down at sides,
      // head centered forward so zero weapon, optic, or gloved hand ever intrudes into the frame!
      targetSpineYaw = 0;
      targetSpinePitch = 0.01;
      targetHeadYaw = Math.sin(this.elapsed * 0.45) * 0.035;
      targetHeadPitch = 0;
      armPitchR = 0.06;
      armYawR = 0.05;
      elbowBendR = -0.16;
      wristRollR = 0;
      armPitchL = 0.06;
      armYawL = -0.05;
      elbowBendL = -0.16;
    } else if (equipOffset > 0.01) {
      armPitchR += equipOffset * 0.65;
      armPitchL += equipOffset * 0.45;
    }

    const k = hasManualScrub ? 80 : 12;
    const dampDt = hasManualScrub ? 0.05 : (safeDt || 0.016);
    this.posePelvisY = THREE.MathUtils.damp(this.posePelvisY, targetPelvisY, k, dampDt);
    this.posePelvisPitch = THREE.MathUtils.damp(this.posePelvisPitch, targetPelvisPitch, k, dampDt);
    this.poseSpinePitch = THREE.MathUtils.damp(this.poseSpinePitch, targetSpinePitch, k, dampDt);
    this.poseSpineYaw = THREE.MathUtils.damp(this.poseSpineYaw, targetSpineYaw, k, dampDt);
    this.poseHeadPitch = THREE.MathUtils.damp(this.poseHeadPitch, targetHeadPitch, k, dampDt);
    this.poseHeadYaw = THREE.MathUtils.damp(this.poseHeadYaw, targetHeadYaw, k, dampDt);

    this.pelvis.position.y = this.posePelvisY;
    this.pelvis.rotation.x = this.posePelvisPitch;
    this.pelvis.rotation.y = THREE.MathUtils.damp(this.pelvis.rotation.y, targetPelvisYaw, k, dampDt);
    this.pelvis.rotation.z = THREE.MathUtils.damp(this.pelvis.rotation.z, targetPelvisRoll, k, dampDt);

    this.spine.rotation.x = this.poseSpinePitch;
    this.spine.rotation.y = this.poseSpineYaw;
    this.spine.rotation.z = THREE.MathUtils.damp(this.spine.rotation.z, targetSpineRoll, k, dampDt);

    this.chest.rotation.x = breathe * 0.015 - input.recoilKick * 0.06;
    this.head.rotation.x = this.poseHeadPitch;
    this.head.rotation.y = this.poseHeadYaw;

    this.hipL.rotation.x = THREE.MathUtils.damp(this.hipL.rotation.x, legSwingL, k, dampDt);
    this.hipR.rotation.x = THREE.MathUtils.damp(this.hipR.rotation.x, legSwingR, k, dampDt);
    this.hipL.rotation.z = THREE.MathUtils.damp(this.hipL.rotation.z, hipRollL, k, dampDt);
    this.hipR.rotation.z = THREE.MathUtils.damp(this.hipR.rotation.z, hipRollR, k, dampDt);
    this.kneeL.rotation.x = THREE.MathUtils.damp(this.kneeL.rotation.x, kneeBendL, k, dampDt);
    this.kneeR.rotation.x = THREE.MathUtils.damp(this.kneeR.rotation.x, kneeBendR, k, dampDt);
    this.ankleL.rotation.x = THREE.MathUtils.damp(this.ankleL.rotation.x, anklePitchL, k, dampDt);
    this.ankleR.rotation.x = THREE.MathUtils.damp(this.ankleR.rotation.x, anklePitchR, k, dampDt);

    this.shoulderR.rotation.x = THREE.MathUtils.damp(this.shoulderR.rotation.x, armPitchR, k, dampDt);
    this.shoulderR.rotation.y = THREE.MathUtils.damp(this.shoulderR.rotation.y, armYawR, k, dampDt);
    this.elbowR.rotation.x = THREE.MathUtils.damp(this.elbowR.rotation.x, elbowBendR, k, dampDt);
    this.wristR.rotation.z = THREE.MathUtils.damp(this.wristR.rotation.z, wristRollR, k, dampDt);

    this.shoulderL.rotation.x = THREE.MathUtils.damp(this.shoulderL.rotation.x, armPitchL, k, dampDt);
    this.shoulderL.rotation.y = THREE.MathUtils.damp(this.shoulderL.rotation.y, armYawL, k, dampDt);
    this.elbowL.rotation.x = THREE.MathUtils.damp(this.elbowL.rotation.x, elbowBendL, k, dampDt);

    // --- PARENT-SPACE 3P WEAPON ALIGNMENT SOLVER (weaponMount remains parented to handR!) ---
    // Update skeletal world transforms first so handR's world quaternion is exact for this frame.
    this.root.updateMatrixWorld(true);
    const desiredWeaponPose = computeDesiredThirdPersonWeaponPose({
      preset,
      isAiming: isAim,
      isReloading,
      isSwimming,
      isInteract,
      isWeatherReact,
      moveSpeed: speed,
      recoilKick: input.recoilKick,
      reloadTilt01: reloadTilt,
      equipOffset01: equipOffset,
      weaponId: input.weaponId ?? 'm4a1',
      weaponCategory: input.weaponCategory ?? 'rifle',
    });

    this.root.getWorldQuaternion(this.charRootWorldQ);
    this.handR.getWorldQuaternion(this.handRWorldQ);
    solveThirdPersonWeaponMountQuaternion(
      this.charRootWorldQ,
      this.handRWorldQ,
      desiredWeaponPose,
      this.targetMountLocalQ
    );

    const [mx, my, mz] = desiredWeaponPose.mountOffsetHandLocal;
    if (!this.mountInitialized || hasManualScrub) {
      this.weaponMount.quaternion.copy(this.targetMountLocalQ);
      this.weaponMount.position.set(mx, my, mz);
      this.mountInitialized = true;
    } else {
      const slerpAlpha = 1 - Math.exp(-18 * dampDt);
      this.weaponMount.quaternion.slerp(this.targetMountLocalQ, slerpAlpha);
      this.weaponMount.position.x = THREE.MathUtils.damp(this.weaponMount.position.x, mx, k, dampDt);
      this.weaponMount.position.y = THREE.MathUtils.damp(this.weaponMount.position.y, my, k, dampDt);
      this.weaponMount.position.z = THREE.MathUtils.damp(this.weaponMount.position.z, mz, k, dampDt);
    }

    // Refresh weaponMount world matrix so foregripAnchor reflects this frame's exact alignment
    this.weaponMount.updateMatrixWorld(true);

    // --- 2-BONE ANALYTICAL LEFT-ARM IK ONTO WEAPON FOREGRIP/HANDGUARD ---
    let resolvedIkTarget: THREE.Vector3 | null = null;
    if (input.foregripAnchorObj) {
      input.foregripAnchorObj.getWorldPosition(this.ikTargetWorld);
      resolvedIkTarget = this.ikTargetWorld;
    } else if (input.leftHandIkTargetWorld) {
      this.ikTargetWorld.copy(input.leftHandIkTargetWorld);
      resolvedIkTarget = this.ikTargetWorld;
    }

    const allowLeftIk =
      !input.portraitMode &&
      Boolean(resolvedIkTarget) &&
      !isSwimming &&
      !isInteract &&
      !isWeatherReact &&
      speed < 5.2 &&
      equipOffset < 0.25;

    if (allowLeftIk && resolvedIkTarget) {
      const ikBlend = THREE.MathUtils.clamp(1.0 - reloadBlend, 0, 1);
      if (ikBlend > 0.02) {
        // Compute natural outward-downward elbow pole vector in world space
        this.root.getWorldDirection(this.characterForwardW);
        this.characterRightW.crossVectors(this.characterUpW, this.characterForwardW).normalize();
        this.shoulderL.getWorldPosition(this.ikPoleLWorld);
        this.ikPoleLWorld
          .addScaledVector(this.characterRightW, 0.36)
          .addScaledVector(this.characterUpW, -0.26)
          .addScaledVector(this.characterForwardW, -0.08);

        applyArmTwoBoneIK(
          this.shoulderL,
          this.elbowL,
          resolvedIkTarget,
          this.ikPoleLWorld,
          this.rig.upperArmLength,
          this.rig.lowerArmLength + 0.038,
          ikBlend
        );
        // Supinate left wrist cleanly so gloved palm cups underneath the weapon handguard/foregrip
        this.wristL.rotation.set(0.18 * ikBlend, -0.55 * ikBlend, -0.35 * ikBlend);
        this.wristL.updateMatrixWorld(true);
      }
    } else {
      this.wristL.rotation.set(0, 0, 0);
    }
  }

  /**
   * Read-only face & character inspection metrics for automated QA regression tests.
   */
  public getFaceInspectionMetrics(): {
    eyelidLRotX: number;
    eyelidRRotX: number;
    blinkAmount: number;
    glassesVisible: boolean;
    glassesLensOpacity: number;
    glassesMinYInHead: number;
    beardMaxYInHead: number;
    beardMinZInHead: number;
    earCount: number;
  } {
    this.head.updateMatrixWorld(true);
    const invHead = new THREE.Matrix4().copy(this.head.matrixWorld).invert();

    const glassesBox = new THREE.Box3();
    this.glassesGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name === 'CamGlassesFrame') {
        o.geometry.computeBoundingBox();
        if (o.geometry.boundingBox) {
          const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).applyMatrix4(invHead);
          glassesBox.union(b);
        }
      }
    });

    const beardBox = new THREE.Box3();
    this.beardFullGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name === 'CamBeardVolume') {
        o.geometry.computeBoundingBox();
        if (o.geometry.boundingBox) {
          const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).applyMatrix4(invHead);
          beardBox.union(b);
        }
      }
    });

    let earCount = 0;
    for (const child of this.head.children) {
      if (child.name === 'CamEarL' || child.name === 'CamEarR') earCount++;
    }

    return {
      eyelidLRotX: this.eyelidL.rotation.x,
      eyelidRRotX: this.eyelidR.rotation.x,
      blinkAmount: this.blinkAmount,
      glassesVisible: this.glassesGroup.visible,
      glassesLensOpacity: this.glassesLensMat.opacity,
      glassesMinYInHead: glassesBox.isEmpty() ? CAM_ANATOMY.eyeYInHeadM - 0.017 : glassesBox.min.y,
      beardMaxYInHead: beardBox.isEmpty() ? 0 : beardBox.max.y,
      beardMinZInHead: beardBox.isEmpty() ? 0 : beardBox.min.z,
      earCount,
    };
  }

  public dispose(): void {
    if (this.skeletonHelper) {
      this.skeletonHelper.dispose();
    }
    this.disposableGeometries.forEach((g) => g.dispose());
    this.disposableMaterials.forEach((m) => m.dispose());
    this.disposableTextures.forEach((t) => t.dispose());
  }
}
