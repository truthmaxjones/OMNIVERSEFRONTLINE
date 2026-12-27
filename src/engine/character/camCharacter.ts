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
import { CAM_ANATOMY, sculptCamHeadPoint } from './camAnatomy';

/**
 * Creates a smooth sculpted organic human head BufferGeometry using
 * anatomical displacement (skull dome, temples, supraorbital brow, recessed eye sockets,
 * cheekbones, straight nose + nostrils, lip contours, jawline, chin).
 */
function buildSculptedHeadGeometry(segW = 48, segH = 38): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, segW, segH);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const p = sculptCamHeadPoint(nx, ny, nz);
    pos.setXYZ(i, p.x, p.y, p.z);

    // Remap UV so front face (+Z) is cleanly centered at u = 0.5, crown at v = 0, chin at v = 1
    const u = 0.5 + Math.atan2(nx, nz) / (Math.PI * 2);
    const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, ny))) / Math.PI;
    uv.setXY(i, u, 1 - v);
  }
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
 * Creates a gently curved, tapered hair-card strip (pivot at top root, hanging along -Y, curving +Z outward).
 */
function buildCurvedHairCardGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, 2, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -0.5 .. 0.5
    const y = pos.getY(i); // -0.5 .. 0.5
    const t = 0.5 - y; // 0 at root, 1 at tip
    // Shift pivot to root (y = 0 -> -1)
    const ny = -t;
    // Slight natural outward-then-inward beard curl + transverse dome so card never looks razor-flat
    const curlZ = Math.sin(t * Math.PI) * 0.16 - x * x * 0.28;
    const taperX = x * (1.0 - t * 0.24);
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
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Natural sclera with subtle warm peripheral vascular shading
  const scleraGrad = ctx.createRadialGradient(cx, cy, size * 0.15, cx, cy, size * 0.5);
  scleraGrad.addColorStop(0, '#f3efe9');
  scleraGrad.addColorStop(0.7, '#ece4db');
  scleraGrad.addColorStop(1, '#d9c4b8');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  // Dark outer limbal ring
  const irisR = size * 0.245;
  ctx.fillStyle = '#1f262c';
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Steel-blue/grey-hazel iris matching Cam's uploaded portrait
  const irisGrad = ctx.createRadialGradient(cx, cy, irisR * 0.28, cx, cy, irisR * 0.94);
  irisGrad.addColorStop(0, '#6a5b44'); // warm inner collarette
  irisGrad.addColorStop(0.45, '#596d76'); // cool steel blue-grey body
  irisGrad.addColorStop(0.85, '#3b4a54');
  irisGrad.addColorStop(1, '#212a30');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.93, 0, Math.PI * 2);
  ctx.fill();

  // Fine radial iris fibers
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(155,178,186,0.22)' : 'rgba(42,35,28,0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * irisR * 0.34, cy + Math.sin(a) * irisR * 0.34);
    ctx.lineTo(cx + Math.cos(a) * irisR * 0.88, cy + Math.sin(a) * irisR * 0.88);
    ctx.stroke();
  }

  // Deep black pupil
  ctx.fillStyle = '#090a0c';
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.42, 0, Math.PI * 2);
  ctx.fill();

  // Subtle natural catchlight
  ctx.fillStyle = 'rgba(255,250,240,0.72)';
  ctx.beginPath();
  ctx.arc(cx - irisR * 0.22, cy - irisR * 0.24, irisR * 0.14, 0, Math.PI * 2);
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
 * Creates contoured beveled black rectangular eyeglasses frame (single continuous front frame
 * with carved optical lens openings, matching Cam Jones's uploaded portrait).
 */
function buildGlassesFrameGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  // Outer silhouette spanning both lenses & bridge
  s.moveTo(-0.068, 0.018);
  s.quadraticCurveTo(-0.038, 0.022, -0.012, 0.015);
  s.lineTo(0.012, 0.015);
  s.quadraticCurveTo(0.038, 0.022, 0.068, 0.018);
  s.quadraticCurveTo(0.072, 0.016, 0.070, 0.002);
  s.quadraticCurveTo(0.066, -0.018, 0.044, -0.020);
  s.quadraticCurveTo(0.018, -0.020, 0.012, -0.002);
  s.quadraticCurveTo(0.008, 0.007, 0.0, 0.007);
  s.quadraticCurveTo(-0.008, 0.007, -0.012, -0.002);
  s.quadraticCurveTo(-0.018, -0.020, -0.044, -0.020);
  s.quadraticCurveTo(-0.066, -0.018, -0.070, 0.002);
  s.quadraticCurveTo(-0.072, 0.016, -0.068, 0.018);

  // Carve left & right rounded-rectangular optical lens apertures (bolder matte-black rim profile)
  for (const side of [-1, 1]) {
    const cx = side * 0.039;
    const hw = 0.0192;
    const hh = 0.0122;
    const hole = new THREE.Path();
    hole.moveTo(cx - hw + 0.005, hh);
    hole.lineTo(cx + hw - 0.005, hh);
    hole.quadraticCurveTo(cx + hw, hh, cx + hw, hh - 0.005);
    hole.lineTo(cx + hw, -hh + 0.005);
    hole.quadraticCurveTo(cx + hw, -hh, cx + hw - 0.005, -hh);
    hole.lineTo(cx - hw + 0.005, -hh);
    hole.quadraticCurveTo(cx - hw, -hh, cx - hw, -hh + 0.005);
    hole.lineTo(cx - hw, hh - 0.005);
    hole.quadraticCurveTo(cx - hw, hh, cx - hw + 0.005, hh);
    s.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.0062,
    bevelEnabled: true,
    bevelThickness: 0.0014,
    bevelSize: 0.0011,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();
  return geo;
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
 * Creates a sculpted pinna/helix ear shape using beveled extrusion.
 */
function buildSculptedEarGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.025);
  s.quadraticCurveTo(0.014, -0.024, 0.018, -0.006);
  s.quadraticCurveTo(0.022, 0.018, 0.011, 0.029);
  s.quadraticCurveTo(-0.004, 0.032, -0.008, 0.014);
  s.lineTo(-0.007, -0.016);
  s.quadraticCurveTo(-0.006, -0.025, 0, -0.025);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.006,
    bevelEnabled: true,
    bevelThickness: 0.0035,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 10,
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

  // Facial parts for expression, eye movement & natural blinking
  private readonly eyeL = new THREE.Group();
  private readonly eyeR = new THREE.Group();
  private readonly eyelidL = new THREE.Group();
  private readonly eyelidR = new THREE.Group();
  private readonly browL = new THREE.Group();
  private readonly browR = new THREE.Group();
  private readonly mouthGroup = new THREE.Group();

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
  private gaitPhase = 0;
  private elapsed = 0;
  private blinkTimer = 2.6;
  private blinkAmount = 0;

  // Smoothed pose parameters to guarantee zero snapping
  private posePelvisY: number = CAM_ANATOMY.pelvisY;
  private posePelvisPitch = 0;
  private poseSpinePitch = 0;
  private poseSpineYaw = 0;
  private poseHeadPitch = 0;
  private poseHeadYaw = 0;

  constructor(
    initialAppearance: CamAppearance,
    isSoftwareGl: boolean,
    qualityTier: TextureQualityTier = 'medium'
  ) {
    this.appearance = { ...initialAppearance };
    this.qualityTier = qualityTier;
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
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: skinBundle.roughnessMap,
        roughness: 0.72,
        metalness: 0.0,
        clearcoat: 0.1,
        clearcoatRoughness: 0.52,
        sheen: 0.18,
        sheenRoughness: 0.78,
        sheenColor: new THREE.Color(0xe6a88a),
        color: 0xffffff,
      })
    );
    applySkinSubsurfaceShader(this.skinMat);

    // Subtle dark-auburn under-layer that hugs the jaw beneath hair cards
    this.beardBaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: beardBundle.albedoMap,
        normalMap: beardBundle.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        color: 0x996548,
        roughness: 0.88,
        metalness: 0.02,
      })
    );

    // Multi-layered strand-alpha hair card material (crisp alphaTest = zero alpha sorting glitches on mobile!)
    this.beardCardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: beardBundle.albedoMap,
        alphaMap: beardBundle.alphaMap,
        normalMap: beardBundle.normalMap,
        normalScale: new THREE.Vector2(1.4, 1.4),
        alphaTest: 0.34,
        side: THREE.DoubleSide,
        roughness: 0.74,
        metalness: 0.04,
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

    const lensMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x1d2b3a,
        roughness: 0.06,
        metalness: 0.04,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: isSoftwareGl ? 0.16 : 0.14,
        depthWrite: false,
      })
    );

    // --- 2. HIERARCHY WIRING (Bottom-center sole pivot strictly at y = 0.00m) ---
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

    // --- 4. SCULPTED ATHLETIC TORSO (V-Taper Waist, Pectorals, Lats, Trapezius, Combat Collar) ---
    const waistLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: 0.0, rx: 0.158, rz: 0.108 },
        { y: 0.075, rx: 0.156, rz: 0.112, pinchFront: 0.04 },
        { y: 0.15, rx: 0.168, rz: 0.118, pinchFront: 0.06 },
        { y: 0.22, rx: 0.184, rz: 0.126, pinchFront: 0.08 },
      ], 22)
    );
    this.spine.add(new THREE.Mesh(waistLoft, this.shirtMat));

    const chestLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: -0.01, rx: 0.182, rz: 0.125, pinchFront: 0.08 },
        { y: 0.09, rx: 0.204, rz: 0.136, pinchFront: 0.1 }, // athletic pectorals & upper back
        { y: 0.19, rx: 0.214, rz: 0.128, pinchFront: 0.04 }, // broad athletic shoulders
        { y: 0.245, rx: 0.148, rz: 0.095 }, // sculpted trapezius slope
        { y: 0.275, rx: 0.086, rz: 0.078 }, // combat shirt stand collar base
      ], 24)
    );
    this.chest.add(new THREE.Mesh(chestLoft, this.shirtMat));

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

    // --- 6. SCULPTED ANATOMICAL NECK & CAM JONES HUMAN HEAD ---
    const neckLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: -0.015, rx: 0.072, rz: 0.068 },
        { y: 0.035, rx: 0.062, rz: 0.06 },
        { y: 0.085, rx: 0.058, rz: 0.058 },
        { y: 0.115, rx: 0.06, rz: 0.062 },
      ], 18)
    );
    this.neck.add(new THREE.Mesh(neckLoft, this.skinMat));

    // High-resolution anatomically sculpted human head mesh (ZERO box nose/brow!)
    const headSegs = qualityTier === 'low' ? 32 : 48;
    const headGeo = this.trackGeo(buildSculptedHeadGeometry(headSegs, Math.round(headSegs * 0.8)));
    const headMesh = new THREE.Mesh(headGeo, this.skinMat);
    this.head.add(headMesh);

    // Sculpted helix/pinna Ears angled naturally against head
    const earGeo = this.trackGeo(buildSculptedEarGeometry());
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, this.skinMat);
      ear.position.set(side * 0.082, 0.095, -0.008);
      ear.rotation.y = side * 0.38;
      ear.rotation.z = side * -0.08;
      ear.scale.set(side, 1, 1);
      this.head.add(ear);
    }

    // --- 7. REALISTIC CORNEAL EYES, CURVED EYELIDS & HAIR-CARD EYEBROWS ---
    const eyeMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: irisTex,
        roughness: 0.05,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
      })
    );

    const eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.0128, 18, 14));
    // Rotate sphere UV so front iris faces +Z
    eyeGeo.rotateY(-Math.PI / 2);

    const buildEye = (group: THREE.Group, lidGroup: THREE.Group, xPos: number) => {
      // Positioned cleanly inside sculpted recessed orbital sockets (IPD = 64mm -> ±0.032m)
      group.position.set(xPos, CAM_ANATOMY.eyeYInHeadM, 0.084);
      const ball = new THREE.Mesh(eyeGeo, eyeMat);
      group.add(ball);
      this.head.add(group);

      // Curved anatomical upper eyelid shell wrapping smoothly over eyeball
      lidGroup.position.set(xPos, CAM_ANATOMY.eyeYInHeadM, 0.084);
      const upperLid = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.0144, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.44)),
        this.skinMat
      );
      upperLid.rotation.x = -0.35;
      lidGroup.add(upperLid);
      this.head.add(lidGroup);

      // Subtle lower eyelid rim
      const lowerLid = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.0141, 14, 8, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.32)),
        this.skinMat
      );
      lowerLid.position.set(xPos, CAM_ANATOMY.eyeYInHeadM, 0.084);
      this.head.add(lowerLid);
    };
    buildEye(this.eyeL, this.eyelidL, CAM_ANATOMY.interpupillaryDistM * 0.5);
    buildEye(this.eyeR, this.eyelidR, -CAM_ANATOMY.interpupillaryDistM * 0.5);

    // Expressive Sculpted Auburn Eyebrows (layered feathered hair cards following brow ridge)
    const cardGeo = this.trackGeo(buildCurvedHairCardGeometry());
    const buildBrow = (group: THREE.Group, side: 1 | -1) => {
      group.position.set(side * 0.032, 0.126, 0.094);
      for (let i = 0; i < 6; i++) {
        const t = i / 5; // inner to outer brow
        const card = new THREE.Mesh(cardGeo, this.beardCardMat);
        card.scale.set(0.011, 0.0085, 0.005);
        card.position.set(side * (-0.016 + t * 0.034), Math.sin(t * Math.PI) * 0.0035, -t * 0.007);
        card.rotation.set(0.25, side * -0.22 * t, side * (0.14 - t * 0.28));
        group.add(card);
      }
      this.head.add(group);
    };
    buildBrow(this.browL, 1);
    buildBrow(this.browR, -1);

    // Natural closed mouth tucked cleanly beneath Cam's overhanging auburn mustache
    const lipMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9c6558,
        normalMap: skinBundle.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.56,
        metalness: 0.0,
      })
    );
    const mouthLineMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4b2a22, roughness: 0.78 })
    );
    const lowerLipMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.0044, 0.022, 6, 10)).rotateZ(Math.PI / 2),
      lipMat
    );
    lowerLipMesh.scale.set(1.0, 0.72, 0.65);
    lowerLipMesh.position.set(0, 0.0405, 0.0955);
    const mouthPartLine = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.0014, 0.025, 4, 8)).rotateZ(Math.PI / 2),
      mouthLineMat
    );
    mouthPartLine.position.set(0, 0.0435, 0.0968);
    this.mouthGroup.add(lowerLipMesh, mouthPartLine);
    this.head.add(this.mouthGroup);

    // --- 8. MULTI-LAYERED HAIR-CARD AUBURN BEARD & CONNECTED MUSTACHE ---
    this.buildLayeredAuburnBeard(cardGeo, qualityTier);
    this.head.add(this.beardFullGroup);

    // --- 9. AUTHENTIC BLACK RECTANGULAR EYEGLASSES (matching Cam's uploaded portrait) ---
    const frameMesh = new THREE.Mesh(this.trackGeo(buildGlassesFrameGeometry()), this.glassesFrameMat);
    frameMesh.position.set(0, CAM_ANATOMY.eyeYInHeadM + 0.001, 0.1075);
    this.glassesGroup.add(frameMesh);

    // Curved optical lenses seated inside frame openings
    const lensGeo = this.trackGeo(new THREE.PlaneGeometry(0.038, 0.024));
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(side * 0.039, CAM_ANATOMY.eyeYInHeadM + 0.001, 0.107);
      lens.renderOrder = 3;
      this.glassesGroup.add(lens);

      // Curved temple arm hugging side of head & hooking behind ear
      const templeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.068, CAM_ANATOMY.eyeYInHeadM + 0.012, 0.103),
        new THREE.Vector3(side * 0.079, CAM_ANATOMY.eyeYInHeadM + 0.011, 0.045),
        new THREE.Vector3(side * 0.083, CAM_ANATOMY.eyeYInHeadM + 0.007, -0.012),
        new THREE.Vector3(side * 0.079, CAM_ANATOMY.eyeYInHeadM - 0.014, -0.032),
      ]);
      const temple = new THREE.Mesh(
        this.trackGeo(new THREE.TubeGeometry(templeCurve, 12, 0.0024, 6, false)),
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

    // --- 11. SCULPTED ARMS, US FLAG PATCH, 5-FINGERED GLOVED HANDS & WATCH ---
    const upperArmLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: 0.045, rx: 0.064, rz: 0.064 }, // sculpted deltoid cap
        { y: -0.04, rx: 0.062, rz: 0.062 }, // deltoid sweep
        { y: -0.14, rx: 0.056, rz: 0.06, pinchFront: 0.08 }, // bicep/tricep fullness
        { y: -0.255, rx: 0.047, rz: 0.048 }, // elbow joint taper
        { y: -0.295, rx: 0.044, rz: 0.045 },
      ], 16)
    );

    const forearmLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: 0.015, rx: 0.046, rz: 0.048 },
        { y: -0.06, rx: 0.048, rz: 0.051 }, // brachioradialis muscular taper
        { y: -0.16, rx: 0.039, rz: 0.041 },
        { y: -0.245, rx: 0.033, rz: 0.034 }, // wrist cuff
        { y: -0.268, rx: 0.035, rz: 0.036 }, // glove gauntlet transition
      ], 16)
    );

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

    const buildArm = (
      side: 1 | -1,
      shoulder: THREE.Group,
      elbow: THREE.Group,
      hand: THREE.Group
    ) => {
      shoulder.position.set(side * (CAM_ANATOMY.shoulderHalfWidthM * 0.93), 0.212, 0);
      this.chest.add(shoulder);

      // Seamless sculpted deltoid cap bridging clavicle yoke into bicep sleeve
      const deltoidCap = new THREE.Mesh(deltoidCapGeo, this.shirtMat);
      deltoidCap.scale.set(0.96, 1.12, 1.04);
      deltoidCap.position.set(side * -0.008, 0.014, 0);
      shoulder.add(deltoidCap);

      const upperMesh = new THREE.Mesh(upperArmLoft, this.shirtMat);
      shoulder.add(upperMesh);

      // Shoulder sleeve Velcro pocket & embroidered US Flag Patch on left arm (angled slightly forward for visibility)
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

      elbow.position.set(0, -CAM_ANATOMY.upperArmLenM, 0);
      shoulder.add(elbow);

      const forearmMesh = new THREE.Mesh(forearmLoft, this.shirtMat);
      elbow.add(forearmMesh);

      hand.position.set(0, -CAM_ANATOMY.forearmLenM, 0);
      elbow.add(hand);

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

    // --- 12. SCULPTED LEGS, ARTICULATED KNEE PADS & LACED COMBAT BOOTS (Bottom strictly at y=0.00m) ---
    const thighLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: 0.02, rx: 0.092, rz: 0.096 },
        { y: -0.1, rx: 0.088, rz: 0.094, pinchFront: 0.06 }, // quadriceps volume
        { y: -0.25, rx: 0.078, rz: 0.082 },
        { y: -0.39, rx: 0.067, rz: 0.069 },
        { y: -0.44, rx: 0.063, rz: 0.065 },
      ], 16)
    );

    const shinLoft = this.trackGeo(
      buildAnatomicalLoft([
        { y: 0.02, rx: 0.064, rz: 0.066 },
        { y: -0.11, rx: 0.065, rz: 0.07, zShift: -0.005 }, // gastrocnemius calf contour
        { y: -0.24, rx: 0.056, rz: 0.058 },
        { y: -0.35, rx: 0.052, rz: 0.054 }, // bloused trouser cuff over boot shaft
        { y: -0.385, rx: 0.048, rz: 0.05 },
      ], 16)
    );

    const bootGeo = this.trackGeo(buildSculptedBootGeometry());

    const buildLeg = (
      side: 1 | -1,
      hip: THREE.Group,
      knee: THREE.Group,
      ankle: THREE.Group
    ) => {
      hip.position.set(side * 0.102, CAM_ANATOMY.hipOffsetY, 0);
      this.pelvis.add(hip);

      hip.add(new THREE.Mesh(thighLoft, this.pantsMat));

      // Contoured tactical cargo pocket on outer thigh
      const cargoPocket = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.115, 0.145, 0.02)),
        this.pantsMat
      );
      cargoPocket.rotation.y = side * (Math.PI / 2);
      cargoPocket.position.set(side * 0.079, -0.21, 0.005);
      hip.add(cargoPocket);

      knee.position.set(0, -CAM_ANATOMY.thighLenM, 0);
      hip.add(knee);

      // Sculpted rounded hard-shell Crye-style integrated knee pad
      const kneePad = new THREE.Mesh(
        this.trackGeo(buildSapiPlateGeometry(0.084, 0.098, 0.018)),
        darkGearMat
      );
      kneePad.position.set(0, -0.01, 0.066);
      knee.add(kneePad);

      knee.add(new THREE.Mesh(shinLoft, this.pantsMat));

      ankle.position.set(0, -CAM_ANATOMY.shinLenM, 0);
      knee.add(ankle);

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

  /**
   * Builds Cam's signature full reddish-brown/auburn beard & connected mustache
   * using layered organic hair-card instancing (individual tapered strands with
   * copper, auburn, and chestnut tonal variation).
   */
  private buildLayeredAuburnBeard(
    cardGeo: THREE.BufferGeometry,
    tier: TextureQualityTier
  ): void {
    // 1. Close-fitting sculpted inner beard volume under-cap (matches Cam's cohesive oval full beard silhouette)
    const underBeardGeo = this.trackGeo(new THREE.SphereGeometry(0.07, 22, 16, 0, Math.PI * 2, Math.PI * 0.34, Math.PI * 0.66));
    const underBeard = new THREE.Mesh(underBeardGeo, this.beardBaseMat);
    underBeard.scale.set(1.01, 1.06, 0.94);
    underBeard.position.set(0, 0.016, 0.03);
    this.beardFullGroup.add(underBeard);

    // Deterministic seeded PRNG for consistent beard grooming
    let s = 884217;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    const hairTints = [
      new THREE.Color(0xdcc8b8), // natural auburn
      new THREE.Color(0xc99c7e), // rich copper-chestnut
      new THREE.Color(0xb07c5e), // warm burnt sienna
      new THREE.Color(0x966348), // deep chestnut shadow
      new THREE.Color(0xe0b696), // subtle copper highlight
    ];

    const coreCards: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3; tint: THREE.Color }> = [];
    const extraFullCards: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3; tint: THREE.Color }> = [];

    const densityScale = tier === 'low' ? 0.72 : 1.0;

    // A. Connected Mustache (sweeping smoothly over upper lip down into mouth corners)
    const stacheCount = Math.round(30 * densityScale);
    for (let i = 0; i < stacheCount; i++) {
      const u = (i / (stacheCount - 1)) * 2 - 1;
      const absU = Math.abs(u);
      const x = u * 0.034;
      const y = 0.055 - absU * absU * 0.014 + (rand() - 0.5) * 0.002;
      const z = 0.095 - absU * absU * 0.016 + (rand() - 0.5) * 0.002;
      const w = 0.014 + rand() * 0.005;
      const h = 0.02 + absU * 0.01 + rand() * 0.004;
      coreCards.push({
        pos: new THREE.Vector3(x, y, z),
        rot: new THREE.Euler(-0.14 + rand() * 0.1, u * 0.44, -u * 0.42 + (rand() - 0.5) * 0.08),
        scale: new THREE.Vector3(w, h, 0.014),
        tint: hairTints[Math.floor(rand() * hairTints.length)],
      });
    }

    // B. Cheek transitions, sideburns & jawline (hugged tightly to sculpted face, zero awkward protruding tabs)
    const cheekLayers = [
      { yStart: 0.068, yEnd: 0.036, rOut: 0.076, len: 0.034, count: Math.round(38 * densityScale) },
      { yStart: 0.042, yEnd: 0.010, rOut: 0.075, len: 0.046, count: Math.round(48 * densityScale) },
      { yStart: 0.018, yEnd: -0.014, rOut: 0.068, len: 0.054, count: Math.round(50 * densityScale) },
    ];

    for (const layer of cheekLayers) {
      for (let i = 0; i < layer.count; i++) {
        const angle = ((i + rand() * 0.45) / layer.count) * 2.82 - 1.41;
        const absA = Math.abs(angle);

        const tY = rand();
        let y = THREE.MathUtils.lerp(layer.yStart, layer.yEnd, tY);
        if (absA < 0.34 && y > 0.031) {
          y = 0.027 - rand() * 0.01; // soul patch below lower lip
        }

        const radius = layer.rOut * (0.95 + rand() * 0.05);
        const x = Math.sin(angle) * radius * 0.94;
        const z = Math.cos(angle) * radius * 0.96 + 0.013;

        const cardW = 0.019 + rand() * 0.008;
        const cardH = layer.len * (0.85 + rand() * 0.3) * (1.0 - absA * 0.18);

        coreCards.push({
          pos: new THREE.Vector3(x, y, z),
          rot: new THREE.Euler(
            -0.08 - rand() * 0.14,
            angle + (rand() - 0.5) * 0.16,
            -Math.sin(angle) * 0.12 + (rand() - 0.5) * 0.1
          ),
          scale: new THREE.Vector3(cardW, cardH, 0.018),
          tint: hairTints[Math.floor(rand() * hairTints.length)],
        });
      }
    }

    // C. Extra Full / Rugged Lower Chin & Jaw Beard Layer (rounded natural chin taper)
    const lowerCount = Math.round(62 * densityScale);
    for (let i = 0; i < lowerCount; i++) {
      const angle = ((i + rand() * 0.55) / lowerCount) * 2.2 - 1.1;
      const absA = Math.abs(angle);
      const r = 0.062 * (0.86 + rand() * 0.15) * (1 - absA * 0.18);
      const x = Math.sin(angle) * r;
      const z = Math.cos(angle) * r + 0.022;
      const y = 0.004 - rand() * 0.014;

      const cardW = 0.018 + rand() * 0.008;
      const cardH = (0.036 + rand() * 0.018) * (1 - absA * 0.28);

      extraFullCards.push({
        pos: new THREE.Vector3(x, y, z),
        rot: new THREE.Euler(
          0.14 + rand() * 0.14,
          angle + (rand() - 0.5) * 0.16,
          -Math.sin(angle) * 0.12 + (rand() - 0.5) * 0.1
        ),
        scale: new THREE.Vector3(cardW, cardH, 0.016),
        tint: hairTints[Math.floor(rand() * hairTints.length)],
      });
    }

    const buildInstancedCards = (
      items: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3; tint: THREE.Color }>
    ): THREE.InstancedMesh => {
      const inst = new THREE.InstancedMesh(cardGeo, this.beardCardMat, items.length);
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

    this.beardFullGroup.add(buildInstancedCards(coreCards));
    this.beardTrimExtra.add(buildInstancedCards(extraFullCards));
    this.beardFullGroup.add(this.beardTrimExtra);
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
    const jointGeo = this.trackGeo(new THREE.SphereGeometry(0.022, 8, 8));

    const points: Array<[number, number, number]> = [
      [0, 0, 0], // pelvis
      [0, 0.28, 0], // spine
      [0, 0.55, 0], // chest/neck
      [0, 0.72, 0], // head
      [0.23, 0.5, 0], // shoulder L
      [0.23, 0.22, 0], // elbow L
      [0.23, -0.04, 0], // hand L
      [-0.23, 0.5, 0], // shoulder R
      [-0.23, 0.22, 0], // elbow R
      [-0.23, -0.04, 0], // hand R
      [0.1, -0.06, 0], // hip L
      [0.1, -0.49, 0], // knee L
      [0.1, -0.87, 0], // ankle L
      [-0.1, -0.06, 0], // hip R
      [-0.1, -0.49, 0], // knee R
      [-0.1, -0.87, 0], // ankle R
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

  public applyExpression(expr: FacialExpression): void {
    this.browL.position.y = 0.126;
    this.browR.position.y = 0.126;
    this.browL.rotation.z = 0;
    this.browR.rotation.z = 0;
    this.mouthGroup.position.y = 0;
    this.mouthGroup.scale.set(1, 1, 1);

    if (expr === 'focused') {
      this.browL.position.y = 0.123;
      this.browR.position.y = 0.123;
      this.browL.rotation.z = -0.14;
      this.browR.rotation.z = 0.14;
    } else if (expr === 'stern') {
      this.browL.position.y = 0.121;
      this.browR.position.y = 0.121;
      this.browL.rotation.z = -0.24;
      this.browR.rotation.z = 0.24;
      this.mouthGroup.scale.set(0.95, 0.85, 1);
    } else if (expr === 'determined') {
      this.browL.position.y = 0.122;
      this.browR.position.y = 0.122;
      this.browL.rotation.z = -0.18;
      this.browR.rotation.z = 0.18;
      this.mouthGroup.position.y = -0.001;
    } else if (expr === 'alert') {
      this.browL.position.y = 0.13;
      this.browR.position.y = 0.13;
      this.browL.rotation.z = 0.08;
      this.browR.rotation.z = -0.08;
    } else if (expr === 'relaxed') {
      this.browL.position.y = 0.128;
      this.browR.position.y = 0.128;
      this.mouthGroup.scale.set(1.06, 1.05, 1);
    }
  }

  public update(dt: number, input: CamRigAnimationInput): void {
    const safeDt = Math.min(dt, 0.05);
    this.elapsed += safeDt;

    // Natural smooth eyelid blinking (rotates curved lid cap downward over eyeball)
    this.blinkTimer -= safeDt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = 2.4 + (Math.sin(this.elapsed * 3.7) * 0.5 + 0.5) * 3.2;
    }
    const blinkWindow = this.blinkTimer < 0.13 ? Math.sin((this.blinkTimer / 0.13) * Math.PI) : 0;
    this.blinkAmount = THREE.MathUtils.damp(this.blinkAmount, blinkWindow, 24, safeDt);
    this.eyelidL.rotation.x = this.blinkAmount * 0.88;
    this.eyelidR.rotation.x = this.blinkAmount * 0.88;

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
    let targetSpinePitch = 0.025;
    let targetSpineYaw = 0;
    let targetHeadPitch = 0;
    let targetHeadYaw = 0;

    let legSwingL = 0;
    let legSwingR = 0;
    let kneeBendL = 0.05;
    let kneeBendR = 0.05;

    let armPitchL = -0.35;
    let armYawL = -0.24;
    let elbowBendL = -0.78;

    let armPitchR = -0.45;
    let armYawR = 0.12;
    let elbowBendR = -0.82;

    const breathe = Math.sin(this.elapsed * 2.0);
    this.chest.scale.z = 1 + breathe * 0.016;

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
        armPitchL = -0.78 + Math.sin(this.gaitPhase) * 0.22;
        armYawL = -0.48;
        elbowBendL = -1.2;
        armPitchR = -0.62 - Math.sin(this.gaitPhase) * 0.18;
        armYawR = 0.32;
        elbowBendR = -1.15;
      }
    } else {
      targetPelvisY = CAM_ANATOMY.pelvisY + breathe * 0.005;
      targetSpineYaw = Math.sin(this.elapsed * 0.6) * 0.03;
      targetHeadYaw = Math.sin(this.elapsed * 0.42) * 0.05;
    }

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
      targetHeadPitch = 0.14;
      armPitchL = -1.35;
      armYawL = 0.36;
      elbowBendL = -1.35;
    }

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
