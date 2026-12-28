import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AppScreen,
  CamAppearance,
  CameraPerspective,
  CharacterAnimPreset,
  ControlSettings,
  EnvironmentSettings,
  GraphicsSettings,
  HudSnapshot,
  LoadoutState,
  OperationObjective,
  OperationState,
  PerformanceMetrics,
  PostureState,
  SurfaceMaterialType,
  WeaponConfiguration,
  WorkshopCameraView,
  WorkshopLightingPreset,
} from '../types/game';
import { getWeaponById, computeWeaponMetrics } from '../data/weapons';
import { PbrMaterialLibrary } from './materials/pbrMaterialLibrary';
import { TextureQualityTier } from './materials/heroTextures';
import { CamJonesCharacter } from './character/camCharacter';
import { buildProceduralWeapon, BuiltWeaponRig } from './weapons/weaponBuilder';
import {
  buildProvingGroundsWorld,
  ProvingGroundsWorld,
} from './world/provingGroundsBuilder';
import {
  buildBuildingColliders,
  distanceToStream,
  groundHeightAt,
  resolveCircleAabbCollision,
  surfaceTypeAt,
  waterDepthAt,
  WORLD_LANDMARKS,
  zoneNameAt,
} from './world/terrainMath';
import {
  CALIBER_PROFILES,
  getMaterialImpactResponse,
  SimulatedProjectile,
  stepProjectile,
} from './simulation/projectileSim';
import { soundEngine } from './audio/soundEngine';
import { GameEventBus } from './events/gameEvents';
import { resolveReloadStyle, WeaponActionStateMachine } from './weapons/weaponActionStateMachine';
import { FpHandRig } from './weapons/fpHandRig';
import { computeAdsFpRootTransform } from './weapons/sightAlignment';
import { getOpticViewingSpec } from './weapons/opticReticles';
import { seatThirdPersonWeaponInMount } from './weapons/thirdPersonAlignment';
import { resolveWorkshopFaceCloseupPresentation } from './workshopCatalog';
import {
  AdaptiveResState,
  createAdaptiveResState,
  ResolvedGraphicsRuntime,
  resolveGraphicsRuntime,
  stepAdaptiveResolution,
} from './graphicsQuality';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onPerfUpdate: (perf: PerformanceMetrics) => void;
  onWorldInteract: (action: 'open_character_workshop' | 'open_gunsmith' | 'open_material_lab' | 'start_operation') => void;
  onOperationComplete: (op: OperationState) => void;
}

export type GunsmithAnimMode = 'idle' | 'inspect' | 'recoil' | 'reload' | 'ads_sight';

// Module-scope scratch math helpers (zero GC inside render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();

function createOutdoorEnvironmentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, '#263e5c');
  sky.addColorStop(0.34, '#6488a7');
  sky.addColorStop(0.53, '#b7c9d3');
  sky.addColorStop(0.64, '#82908a');
  sky.addColorStop(1, '#303b35');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Broad, low-frequency cloud and atmospheric bands for outdoor reflections.
  for (let i = 0; i < 34; i++) {
    const x = (i / 34) * canvas.width;
    const y = 145 + Math.sin(i * 1.73) * 38;
    const radius = 75 + (i % 5) * 22;
    const cloud = ctx.createRadialGradient(x, y, 4, x, y, radius);
    cloud.addColorStop(0, 'rgba(226,235,239,0.12)');
    cloud.addColorStop(1, 'rgba(226,235,239,0)');
    ctx.fillStyle = cloud;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  const sun = ctx.createRadialGradient(760, 196, 4, 760, 196, 112);
  sun.addColorStop(0, 'rgba(255,244,220,0.88)');
  sun.addColorStop(0.12, 'rgba(255,231,190,0.38)');
  sun.addColorStop(1, 'rgba(255,231,190,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(640, 76, 240, 240);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

interface PooledParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

export function createInitialOperationState(active = false): OperationState {
  const objectives: OperationObjective[] = [
    {
      id: 'stream',
      title: 'Cross Appalachian Stream',
      detail: 'Wade across the flowing creek west of the compound',
      completed: false,
      progress: 0,
      target: 1,
    },
    {
      id: 'materials',
      title: 'Material Lab Ballistics Check',
      detail: 'Test 3 different surface panels inside the Material Testing Lab',
      completed: false,
      progress: 0,
      target: 3,
    },
    {
      id: 'targets',
      title: 'Outdoor Range Qualification',
      detail: 'Hit all 6 reactive steel targets on the Outdoor Testing Range',
      completed: false,
      progress: 0,
      target: 6,
    },
    {
      id: 'overlook',
      title: 'Reach Ridge Overlook',
      detail: 'Climb the east woodland trail to the Ridge Overlook beacon',
      completed: false,
      progress: 0,
      target: 1,
    },
  ];
  return {
    active,
    completed: false,
    startedAtMs: active ? performance.now() : 0,
    elapsedSec: 0,
    shotsFired: 0,
    targetsHit: 0,
    materialsTested: [],
    crossedStream: false,
    reachedOverlook: false,
    objectives,
  };
}

export class FrontlineEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  public readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly studioEnvironment: THREE.Texture;
  private readonly outdoorEnvironment: THREE.Texture;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly matLib: PbrMaterialLibrary;
  private readonly world: ProvingGroundsWorld;
  private readonly colliders = buildBuildingColliders();

  // Lighting rig (<= 1 shadow caster, warm/cool contrast)
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;

  // Cam Jones actor (shared across Menu, Playing, Character Workshop)
  private readonly camCharacter: CamJonesCharacter;
  private readonly camContactShadow: THREE.Mesh;
  private activeThirdPersonWeapon: BuiltWeaponRig | null = null;

  // First-person viewmodel rig attached to camera (articulated anchor-bound FpHandRig — zero floating primitives)
  private readonly fpRoot = new THREE.Group();
  private readonly fpHandRig = new FpHandRig();
  private fpWeapon: BuiltWeaponRig | null = null;
  private readonly fpMuzzleFlash: THREE.Mesh;

  // Dedicated studio stages for Character Workshop & Gunsmith Studio
  private readonly studioStageGroup = new THREE.Group();
  private readonly gunsmithPivot = new THREE.Group();
  private gunsmithWeapon: BuiltWeaponRig | null = null;
  private readonly workshopMuzzleFlash: THREE.Mesh;

  // Pooled impact particles, decals, rain streaks, and projectile tracers
  private readonly particles: PooledParticle[] = [];
  private readonly particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;

  private readonly rainMesh: THREE.InstancedMesh;
  private readonly rainPositions: Float32Array;
  private readonly rainCount = 260;

  private readonly decalPool: THREE.Mesh[] = [];
  private decalCursor = 0;

  private readonly projectiles: SimulatedProjectile[] = [];
  private readonly tracerMesh: THREE.InstancedMesh;
  private nextProjId = 1;

  // Raycaster for impacts & third-person camera pull-in
  private readonly raycaster = new THREE.Raycaster();

  // State snapshots
  private screen: AppScreen = 'intro';
  private paused = false;
  private graphics: GraphicsSettings;
  private controls: ControlSettings;
  private environment: EnvironmentSettings;
  private loadout: LoadoutState;
  private weaponConfigs: Record<string, WeaponConfiguration>;

  // Authoritative Gameplay Event Bus & Weapon Presentation State Machine
  public readonly eventBus = new GameEventBus();
  public readonly weaponActions = new WeaponActionStateMachine(this.eventBus);
  private prevPlayerYaw = Math.PI;
  private wasMoving = false;
  private envAudioTimer = 0;

  // Player simulation state
  private playerPos = new THREE.Vector3(0, 0, 14);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.PI; // Facing -Z directly toward Command Tower landmark!
  private cameraPitch = -0.06;
  private perspective: CameraPerspective = 'third_person';
  private posture: PostureState = 'standing';
  private isGrounded = true;
  private aiming = false;
  private adsBlend01 = 0;
  private fireHeld = false;
  private fireCooldown = 0;
  private recoilKick = 0;
  private ammoInMag = 30;
  private reloading = false;
  private reloadTimer = 0;
  private interactTimer = 0;
  private footstepAccum = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;

  // Workshop interactive orbit states
  private workshopYaw = 0.25;
  private workshopPitch = 0.06;
  private workshopDist = 3.15;
  private workshopTargetY = 0.88;
  private workshopGoalYaw = 0.25;
  private workshopGoalPitch = 0.06;
  private workshopGoalDist = 3.15;
  private workshopGoalY = 0.88;
  private workshopTransitionActive = false;
  private workshopAnimPreset: CharacterAnimPreset = 'idle';
  private workshopLighting: WorkshopLightingPreset = 'studio_neutral';
  private workshopAnimPaused = false;
  private workshopAnimScrub01: number | null = null;
  private workshopAnimSpeed = 1.0;
  private workshopAnimLoop = true;
  private workshopWeaponId = 'm4a1';
  private workshopAdsPreview = false;
  private workshopCameraView: WorkshopCameraView = 'full_front';
  private workshopFireTimer = 0;
  private workshopFireDuration = 0.24;

  // Gunsmith interactive orbit & inspection state
  private gunsmithWeaponId = 'm4a1';
  private gunsmithYaw = -0.65;
  private gunsmithPitch = 0.14;
  private gunsmithDist = 1.1;
  private gunsmithExplodeTarget = 0;
  private gunsmithExplodeCurrent = 0;
  private gunsmithAnimMode: GunsmithAnimMode = 'idle';

  // Operation & Guided Tour state
  private operation: OperationState = createInitialOperationState(false);
  private rangeHitSet = new Set<string>();
  private guidedTourActive = false;
  private guidedStepIndex = 0;
  private lastImpactMaterial: SurfaceMaterialType | null = null;
  private lastImpactDistanceM: number | null = null;
  private activeInteriorsCount = 0;

  // Input hub (Keyboard + Mouse + Touch Virtual Joysticks + Gamepad)
  private readonly keys = new Set<string>();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private pointerDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastPinchDist = 0;

  // Loop & performance tracking
  private frameId = 0;
  private disposed = false;
  private lastTickMs = performance.now();
  private elapsed = 0;
  private introElapsed = 0;
  private bootLoadMs = 0;
  private hudEmitAccum = 0;
  private perfEmitAccum = 0;
  private frameCount = 0;
  private smoothedFps = 60;
  private smoothedFrameMs = 16.6;
  private effectiveResScale = 1.0;
  private resolvedGraphics!: ResolvedGraphicsRuntime;
  private adaptiveResState: AdaptiveResState = createAdaptiveResState(1.0);

  private readonly resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initial: {
      screen: AppScreen;
      graphics: GraphicsSettings;
      controls: ControlSettings;
      environment: EnvironmentSettings;
      camAppearance: CamAppearance;
      loadout: LoadoutState;
      weaponConfigs: Record<string, WeaponConfiguration>;
      guidedTourActive: boolean;
    },
    callbacks: EngineCallbacks
  ) {
    const bootStart = performance.now();
    this.container = container;
    this.callbacks = callbacks;
    this.screen = initial.screen;
    this.graphics = { ...initial.graphics };
    this.controls = { ...initial.controls };
    this.environment = { ...initial.environment };
    this.loadout = { ...initial.loadout };
    this.weaponConfigs = { ...initial.weaponConfigs };
    this.guidedTourActive = initial.guidedTourActive;
    this.effectiveResScale = initial.graphics.resolutionScale;

    // 1. Software WebGL probe (strictly per Three.js skill)
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.graphics.shadowQuality !== 'off';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    const w = Math.max(320, container.clientWidth || window.innerWidth);
    const h = Math.max(240, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.035, 280);
    this.resolvedGraphics = resolveGraphicsRuntime(this.graphics, this.getHardwareCapabilities());
    this.effectiveResScale = this.resolvedGraphics.baseResolutionScale;
    this.adaptiveResState = createAdaptiveResState(this.effectiveResScale);
    this.renderer.setSize(w, h, false);
    this.applyResolutionScale();

    // 3. Separate studio and outdoor reflection environments. The previous
    // single RoomEnvironment made outdoor metals/glass reflect an indoor room.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.studioEnvironment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const outdoorSource = createOutdoorEnvironmentTexture();
    this.outdoorEnvironment = pmrem.fromEquirectangular(outdoorSource).texture;
    outdoorSource.dispose();
    pmrem.dispose();
    this.scene.environment = this.outdoorEnvironment;
    this.scene.environmentIntensity = this.resolvedGraphics.environmentIntensityOutdoor;

    // 4. Warm/cool lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x9bc4e8, 0x4f4534, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.75);
    this.sunLight.position.set(42, 68, 34);
    this.sunLight.castShadow = this.resolvedGraphics.shadowsEnabled;
    const initialShadowSize = Math.max(256, this.resolvedGraphics.shadowMapSizePx || 512);
    this.sunLight.shadow.mapSize.set(initialShadowSize, initialShadowSize);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 160;
    const d = 52;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x7ca9cc, 0.45);
    this.rimLight.position.set(-28, 18, -32);
    this.scene.add(this.rimLight);

    // 5. Material Library & Proving Grounds World
    this.matLib = new PbrMaterialLibrary(this.renderer, this.isSoftwareGl);
    this.matLib.setAnisotropy(this.resolvedGraphics.anisotropy);
    this.world = buildProvingGroundsWorld(this.matLib, this.resolvedGraphics.vegetationDensity);
    this.scene.add(this.world.root);

    // 6. Cam Jones Character + Grounding Contact Shadow
    this.camCharacter = new CamJonesCharacter(
      initial.camAppearance,
      this.isSoftwareGl,
      this.getTextureQualityTier()
    );
    this.camCharacter.setFacialDetail(this.resolvedGraphics.facialDetail);
    this.scene.add(this.camCharacter.root);
    const camSkeletonHelper = this.camCharacter.getSkeletonHelper();
    if (camSkeletonHelper) {
      this.scene.add(camSkeletonHelper);
    }

    const contactGeo = new THREE.CircleGeometry(0.46, 20).rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      color: 0x050708,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.camContactShadow = new THREE.Mesh(contactGeo, contactMat);
    this.scene.add(this.camContactShadow);

    // 7. First-Person Viewmodel Rig attached to camera
    this.scene.add(this.camera);
    this.camera.add(this.fpRoot);
    this.fpRoot.position.set(0.215, -0.195, -0.49);
    this.fpRoot.visible = false;

    // Articulated first-person gloved hands & continuous forearms anchored to active weapon grips
    this.fpRoot.add(this.fpHandRig.root);

    const flashGeo = new THREE.SphereGeometry(0.06, 8, 6);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd778, transparent: true, opacity: 0.9 });
    this.fpMuzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    this.fpMuzzleFlash.visible = false;
    this.fpRoot.add(this.fpMuzzleFlash);

    const wsFlashGeo = new THREE.SphereGeometry(0.055, 8, 6);
    const wsFlashMat = new THREE.MeshBasicMaterial({ color: 0xffd778, transparent: true, opacity: 0.92 });
    this.workshopMuzzleFlash = new THREE.Mesh(wsFlashGeo, wsFlashMat);
    this.workshopMuzzleFlash.visible = false;
    this.scene.add(this.workshopMuzzleFlash);

    // 8. Dedicated Studio Stage (placed cleanly at y = -45 away from Proving Grounds!)
    this.studioStageGroup.position.set(0, -45, 0);
    this.buildStudioStage();
    this.studioStageGroup.visible = false;
    this.scene.add(this.studioStageGroup);

    // 9. Pooled Impact Particles (Zero-GC InstancedMesh ring buffer)
    const maxParticles = 140;
    const pGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, maxParticles);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        size: 1,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _col.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // 10. Pooled Rain Streaks
    const rainGeo = new THREE.BoxGeometry(0.014, 0.65, 0.014);
    const rainMat = new THREE.MeshBasicMaterial({ color: 0xb7cad8, transparent: true, opacity: 0.42 });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainPositions = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 34;
      this.rainPositions[i * 3 + 1] = Math.random() * 18;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    this.scene.add(this.rainMesh);

    // 11. Pooled Bullet Impact Decals (28 max, reused circularly)
    const decalGeo = new THREE.CircleGeometry(0.085, 8);
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(
        decalGeo,
        new THREE.MeshBasicMaterial({
          color: 0x1a1c1e,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          depthWrite: false,
        })
      );
      m.visible = false;
      this.scene.add(m);
      this.decalPool.push(m);
    }

    // 12. Pooled Projectile Tracers
    const tracerGeo = new THREE.BoxGeometry(0.025, 0.025, 0.65);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd77a });
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, 32);
    this.tracerMesh.frustumCulled = false;
    for (let i = 0; i < 32; i++) {
      _mat4.makeScale(0, 0, 0);
      this.tracerMesh.setMatrixAt(i, _mat4);
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.tracerMesh);

    // Equip initial weapon & sync environment
    this.equipActiveSlotWeapon();
    this.applyEnvironment(this.environment);
    this.applyScreenMode(this.screen);
    soundEngine.attachEventBus(this.eventBus);
    soundEngine.setConfig(
      this.controls.audioMuted,
      this.controls.masterVolume,
      this.controls.audioVolumes
    );
    soundEngine.setCinematicIsolation(this.screen === 'intro');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bootLoadMs = Math.round(performance.now() - bootStart);

    // Bind input & resize listeners
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Start render loop
    this.lastTickMs = performance.now();
    this.tick();
  }

  private buildStudioStage(): void {
    // Dark brushed-concrete tactical inspection cyclorama
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(7.5, 7.8, 0.25, 36),
      new THREE.MeshStandardMaterial({ color: 0x1b2024, roughness: 0.76, metalness: 0.12 })
    );
    floor.position.y = -0.125;
    floor.receiveShadow = true;
    this.studioStageGroup.add(floor);

    const turntableRing = new THREE.Mesh(
      new THREE.RingGeometry(1.18, 1.24, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xd19f47 })
    );
    turntableRing.position.y = 0.015;
    this.studioStageGroup.add(turntableRing);

    const backdrop = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 8.5, 8.5, 32, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x14181b, roughness: 0.92, side: THREE.BackSide })
    );
    backdrop.position.y = 4.0;
    this.studioStageGroup.add(backdrop);

    // Gunsmith workbench mount center (elevated so 30-rd STANAG mag & vertical foregrip clear bottom dock)
    this.gunsmithPivot.position.set(0, 1.24, 0);
    this.studioStageGroup.add(this.gunsmithPivot);
  }

  // --- PUBLIC SYNC API FROM REACT ---

  public setScreen(screen: AppScreen): void {
    if (this.screen === screen) return;
    this.screen = screen;
    this.applyScreenMode(screen);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.clearHeldInputs();
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
  }

  private getHardwareCapabilities() {
    const mobileLike = /Android|iPhone|iPad/i.test(navigator.userAgent);
    const deviceMemoryGb = Number(
      (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? (mobileLike ? 4 : 8)
    );
    return {
      maxTextureSize: this.renderer.capabilities.maxTextureSize,
      maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      isSoftwareGl: this.isSoftwareGl,
      isMobile: mobileLike,
      deviceMemoryGb,
    };
  }

  public setGraphics(graphics: GraphicsSettings): void {
    const prevTier = this.resolvedGraphics?.textureTier;
    this.graphics = { ...graphics };
    this.resolvedGraphics = resolveGraphicsRuntime(this.graphics, this.getHardwareCapabilities());
    this.effectiveResScale = this.resolvedGraphics.baseResolutionScale;
    this.adaptiveResState = createAdaptiveResState(this.effectiveResScale);
    this.applyResolutionScale();

    const shadowsOn = this.resolvedGraphics.shadowsEnabled;
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sunLight.castShadow = shadowsOn;
    const mapSize = Math.max(256, this.resolvedGraphics.shadowMapSizePx || 512);
    if (this.sunLight.shadow.mapSize.width !== mapSize) {
      this.sunLight.shadow.mapSize.set(mapSize, mapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    this.camera.far = Math.max(120, this.resolvedGraphics.viewDistanceM + 60);
    this.camera.updateProjectionMatrix();

    // Wire live PBR anisotropy, vegetation density, reflections, and facial morph detail
    this.matLib.setAnisotropy(this.resolvedGraphics.anisotropy);
    this.world.setVegetationDensity(this.resolvedGraphics.vegetationDensity);
    this.camCharacter.setFacialDetail(this.resolvedGraphics.facialDetail);
    const inStudio = this.screen === 'character_workshop' || this.screen === 'gunsmith_studio';
    this.scene.environmentIntensity = inStudio
      ? this.resolvedGraphics.environmentIntensityStudio
      : this.resolvedGraphics.environmentIntensityOutdoor;

    if (prevTier && prevTier !== this.resolvedGraphics.textureTier) {
      if (this.screen === 'character_workshop') {
        this.equipWorkshopWeapon(this.workshopWeaponId);
      } else {
        this.equipActiveSlotWeapon(true);
      }
      if (this.screen === 'gunsmith_studio') {
        this.rebuildGunsmithWeapon(this.gunsmithWeaponId);
      }
    }

    this.applyEnvironment(this.environment);
  }

  public setControls(controls: ControlSettings): void {
    this.controls = { ...controls };
    soundEngine.setConfig(controls.audioMuted, controls.masterVolume, controls.audioVolumes);
  }

  public setEnvironment(env: EnvironmentSettings): void {
    this.environment = { ...env };
    this.applyEnvironment(env);
  }

  public setCamAppearance(appearance: CamAppearance): void {
    this.camCharacter.applyAppearance(appearance);
  }

  public setWeaponConfigs(configs: Record<string, WeaponConfiguration>, loadout: LoadoutState): void {
    this.weaponConfigs = { ...configs };
    this.loadout = { ...loadout };
    if (this.screen !== 'character_workshop') {
      this.equipActiveSlotWeapon();
    }
    if (this.screen === 'gunsmith_studio') {
      this.rebuildGunsmithWeapon(this.gunsmithWeaponId);
    }
  }

  public setWorkshopControls(opts: {
    animPreset?: CharacterAnimPreset;
    lighting?: WorkshopLightingPreset;
    skeletonVisible?: boolean;
    cameraView?: WorkshopCameraView;
    animPaused?: boolean;
    animScrub01?: number | null;
    animSpeed?: number;
    animLoop?: boolean;
    weaponId?: string;
    adsPreview?: boolean;
  }): void {
    if (opts.animPreset) this.workshopAnimPreset = opts.animPreset;
    if (typeof opts.animPaused === 'boolean') this.workshopAnimPaused = opts.animPaused;
    if (opts.animScrub01 !== undefined) this.workshopAnimScrub01 = opts.animScrub01;
    if (typeof opts.animSpeed === 'number') this.workshopAnimSpeed = THREE.MathUtils.clamp(opts.animSpeed, 0.25, 2.0);
    if (typeof opts.animLoop === 'boolean') this.workshopAnimLoop = opts.animLoop;
    if (typeof opts.adsPreview === 'boolean') this.workshopAdsPreview = opts.adsPreview;
    if (opts.weaponId && opts.weaponId !== this.workshopWeaponId) {
      this.workshopWeaponId = opts.weaponId;
      this.workshopFireTimer = 0;
      this.workshopMuzzleFlash.visible = false;
      this.equipWorkshopWeapon(opts.weaponId);
    }
    if (opts.lighting) {
      this.workshopLighting = opts.lighting;
      if (this.screen === 'character_workshop') this.applyWorkshopLighting(opts.lighting);
    }
    if (typeof opts.skeletonVisible === 'boolean') {
      this.camCharacter.setSkeletonVisible(opts.skeletonVisible);
    }
    if (opts.cameraView) {
      this.workshopCameraView = opts.cameraView;
      const views: Record<WorkshopCameraView, { yaw: number; pitch: number; dist: number; y: number }> = {
        full_front: { yaw: 0.08, pitch: 0.04, dist: 3.1, y: 0.9 },
        three_quarter: { yaw: 0.48, pitch: 0.06, dist: 2.85, y: 0.92 },
        side_profile: { yaw: Math.PI / 2, pitch: 0.04, dist: 2.85, y: 0.92 },
        rear_gear: { yaw: Math.PI - 0.18, pitch: 0.06, dist: 2.85, y: 0.94 },
        face_closeup: { yaw: 0.06, pitch: 0.01, dist: 0.56, y: 1.655 },
        upper_body: { yaw: 0.28, pitch: 0.05, dist: 1.44, y: 1.38 },
      };
      const v = views[opts.cameraView];
      this.workshopGoalYaw = v.yaw;
      this.workshopGoalPitch = v.pitch;
      this.workshopGoalDist = v.dist;
      this.workshopGoalY = v.y;
      this.workshopTransitionActive = true;
      if (this.activeThirdPersonWeapon) {
        this.activeThirdPersonWeapon.root.visible = opts.cameraView !== 'face_closeup';
      }
      if (opts.cameraView === 'face_closeup') {
        this.workshopMuzzleFlash.visible = false;
      }
    }
  }

  /**
   * Independent Character Workshop Fire Preview:
   * Triggers visual recoil kick, weapon bolt/slide cycling, and brief 3P muzzle presentation
   * without mutating campaign ammo, operation stats, or active gameplay loadout.
   */
  public triggerWorkshopFirePreview(): void {
    if (this.screen !== 'character_workshop') return;
    const def = getWeaponById(this.workshopWeaponId);
    this.workshopFireDuration =
      def.id === 'm40a5' ? 0.52 : def.id === 'mossberg_500' ? 0.4 : 0.24;
    this.workshopFireTimer = this.workshopFireDuration;
    soundEngine.playMechanicalClick(def.category === 'handgun' ? 680 : 480);
  }

  private equipWorkshopWeapon(weaponId: string): void {
    const def = getWeaponById(weaponId);
    const cfg = this.weaponConfigs[weaponId] ?? {
      weaponId: def.id,
      attachments: def.defaultAttachments,
      finish: def.defaultFinish,
      weathering: 0.15,
    };
    const tier = this.getTextureQualityTier();
    if (this.activeThirdPersonWeapon) {
      this.camCharacter.weaponMount.remove(this.activeThirdPersonWeapon.root);
      this.activeThirdPersonWeapon.dispose();
    }
    this.activeThirdPersonWeapon = buildProceduralWeapon(cfg, tier);
    seatThirdPersonWeaponInMount(
      this.activeThirdPersonWeapon.root,
      this.activeThirdPersonWeapon.gripAnchor.position,
      def.id,
      def.category
    );
    this.activeThirdPersonWeapon.root.visible =
      this.screen !== 'character_workshop' || this.workshopCameraView !== 'face_closeup';
    this.camCharacter.weaponMount.add(this.activeThirdPersonWeapon.root);
  }

  public setGunsmithState(opts: {
    weaponId?: string;
    explodeAmount?: number;
    animMode?: GunsmithAnimMode;
    resetView?: boolean;
  }): void {
    if (opts.weaponId && opts.weaponId !== this.gunsmithWeaponId) {
      this.gunsmithWeaponId = opts.weaponId;
      this.rebuildGunsmithWeapon(opts.weaponId);
      this.gunsmithPivot.rotation.set(0, 0, 0);
      this.gunsmithWeapon?.setMagDrop(0);
      this.gunsmithWeapon?.setBoltCycle(0);
      this.gunsmithWeapon?.setFeedCoverOpen?.(0);
    }
    if (typeof opts.explodeAmount === 'number') {
      this.gunsmithExplodeTarget = opts.explodeAmount;
    }
    if (opts.animMode) {
      this.gunsmithAnimMode = opts.animMode;
      if (opts.animMode === 'idle' || opts.animMode === 'ads_sight') {
        this.gunsmithPivot.rotation.set(0, 0, 0);
        this.gunsmithWeapon?.setMagDrop(0);
        this.gunsmithWeapon?.setBoltCycle(0);
        this.gunsmithWeapon?.setFeedCoverOpen?.(0);
      }
    }
    if (opts.resetView) {
      this.gunsmithYaw = 0.22;
      this.gunsmithPitch = 0.1;
      this.gunsmithDist = 1.05;
    }
  }

  public adjustStudioZoom(delta: number): void {
    if (this.screen === 'character_workshop') {
      this.workshopTransitionActive = false;
      this.workshopDist = THREE.MathUtils.clamp(this.workshopDist + delta, 0.46, 4.2);
    } else if (this.screen === 'gunsmith_studio') {
      this.gunsmithDist = THREE.MathUtils.clamp(this.gunsmithDist + delta, 0.45, 2.2);
    }
  }

  public startOperationRidgeLine(): void {
    this.rangeHitSet.clear();
    this.operation = createInitialOperationState(true);
    this.playerPos.set(0, groundHeightAt(0, 14), 14);
    this.playerYaw = Math.PI;
    this.cameraPitch = -0.05;
    this.posture = 'standing';
    this.paused = false;
    this.setScreen('playing');
    soundEngine.playObjectiveComplete();
  }

  public teleportToLandmark(landmarkId: string): void {
    const lm = WORLD_LANDMARKS.find((l) => l.id === landmarkId);
    if (!lm) return;
    let tx = lm.x;
    let tz = lm.z;
    // Offset slightly in front of doorways/structures so Cam never spawns inside a wall
    if (landmarkId === 'character_studio') tx += 8.2;
    else if (landmarkId === 'gunsmith_workshop') tx -= 8.2;
    else if (landmarkId === 'material_lab') tz += 8.5;
    else if (landmarkId === 'command_tower') tz += 8.5;
    else if (landmarkId === 'pond') tx += 14.5;

    this.playerPos.set(tx, groundHeightAt(tx, tz), tz);
    this.playerVel.set(0, 0, 0);
  }

  public setGuidedTourActive(active: boolean): void {
    this.guidedTourActive = active;
    if (active) this.guidedStepIndex = 0;
  }

  public advanceGuidedStep(): void {
    this.guidedStepIndex++;
    if (this.guidedStepIndex >= 4) {
      this.guidedTourActive = false;
    }
  }

  // --- TOUCH / HUD ACTION HOOKS ---

  public setTouchMove(x: number, y: number, sprint: boolean): void {
    this.touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
    this.touchSprint = sprint;
  }

  public applyTouchLook(dx: number, dy: number): void {
    const sens = 0.0042 * this.controls.lookSensitivity;
    this.playerYaw -= dx * sens;
    const inv = this.controls.invertY ? -1 : 1;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch - dy * sens * inv, -1.15, 1.15);
  }

  public togglePerspective(): void {
    this.perspective = this.perspective === 'third_person' ? 'first_person' : 'third_person';
    if (this.screen === 'playing') {
      this.fpRoot.visible = this.perspective === 'first_person';
      if (this.perspective === 'first_person') {
        const isPistol = getWeaponById(this.getActiveWeaponId()).category === 'handgun';
        this.fpRoot.position.set(isPistol ? 0.135 : 0.215, isPistol ? -0.105 : -0.195, isPistol ? -0.40 : -0.49);
      }
      this.camCharacter.setThirdPersonVisible(this.perspective === 'third_person');
      this.camContactShadow.visible = this.perspective === 'third_person' && this.posture !== 'swimming';
    }
    soundEngine.playMechanicalClick(920);
    if (this.guidedTourActive && this.guidedStepIndex === 0) this.guidedStepIndex = 1;
    this.emitHudSnapshot();
  }

  public cyclePosture(target?: PostureState): void {
    if (this.posture === 'swimming' || this.posture === 'wading') return;
    const prev = this.posture;
    if (target) {
      this.posture = this.posture === target ? 'standing' : target;
    } else {
      const order: PostureState[] = ['standing', 'crouching', 'kneeling', 'prone'];
      const idx = order.indexOf(this.posture);
      this.posture = order[(idx + 1) % order.length];
    }
    if (this.posture !== prev) {
      this.eventBus.emit('posture_changed', { from: prev, to: this.posture });
    }
    soundEngine.playMechanicalClick(520);
  }

  public triggerJump(): void {
    if (this.screen !== 'playing' || this.paused) return;
    if (this.posture === 'prone' || this.posture === 'crouching' || this.posture === 'kneeling') {
      const prev = this.posture;
      this.posture = 'standing';
      this.eventBus.emit('posture_changed', { from: prev, to: 'standing' });
      return;
    }
    if (this.isGrounded && this.posture !== 'swimming') {
      this.playerVel.y = 5.4;
      this.isGrounded = false;
      this.eventBus.emit('footstep', {
        surface: surfaceTypeAt(this.playerPos.x, this.playerPos.z),
        intensity: 0.9,
        isIndoor: this.activeInteriorsCount > 0,
        position: [this.playerPos.x, this.playerPos.y, this.playerPos.z],
      });
    }
  }

  public setFireHeld(held: boolean): void {
    this.fireHeld = held;
    if (held && this.screen === 'playing' && !this.paused) {
      this.tryFireWeapon();
    }
  }

  public setAiming(aiming: boolean): void {
    this.aiming = aiming;
    this.weaponActions.setAiming(aiming);
  }

  public triggerReload(): void {
    if (this.weaponActions.isReloading()) return;
    const cfg = this.getActiveWeaponConfig();
    const metrics = computeWeaponMetrics(cfg);
    if (this.ammoInMag >= metrics.effectiveMagCapacity) return;
    const tactical = this.ammoInMag > 0;
    const started = this.weaponActions.startReload(tactical, () => {
      this.ammoInMag = metrics.effectiveMagCapacity;
      this.reloading = false;
      this.reloadTimer = 0;
      return { ammoAfter: this.ammoInMag, reserveAfter: metrics.effectiveMagCapacity * 4 };
    });
    if (started) {
      this.reloading = true;
      this.reloadTimer = 1.95;
    }
  }

  public switchWeaponSlot(slot: 'primary' | 'secondary' | 'precision'): void {
    if (this.loadout.activeSlot === slot) return;
    this.loadout = { ...this.loadout, activeSlot: slot };
    this.equipActiveSlotWeapon(false);
    soundEngine.playMechanicalClick(840);
  }

  public triggerInteract(): void {
    if (this.screen !== 'playing' || this.paused) return;
    this.interactTimer = 0.45;
    const near = this.findNearestInteractable();
    if (near && near.action) {
      soundEngine.playMechanicalClick(980);
      this.callbacks.onWorldInteract(near.action);
    }
  }

  // --- INTERNAL ENGINE HELPERS ---

  private getActiveWeaponId(): string {
    if (this.loadout.activeSlot === 'secondary') return this.loadout.secondaryWeaponId;
    if (this.loadout.activeSlot === 'precision') return this.loadout.precisionWeaponId;
    return this.loadout.primaryWeaponId;
  }

  private getActiveWeaponConfig(): WeaponConfiguration {
    const id = this.getActiveWeaponId();
    return (
      this.weaponConfigs[id] ?? {
        weaponId: id,
        attachments: getWeaponById(id).defaultAttachments,
        finish: getWeaponById(id).defaultFinish,
        weathering: 0.15,
      }
    );
  }

  private getTextureQualityTier(): TextureQualityTier {
    if (this.resolvedGraphics) return this.resolvedGraphics.textureTier;
    if (this.isSoftwareGl || this.graphics.preset === 'low') return 'low';
    if (this.graphics.preset === 'high') return 'high';
    return 'medium';
  }

  private equipActiveSlotWeapon(instant = true): void {
    const cfg = this.getActiveWeaponConfig();
    const def = getWeaponById(cfg.weaponId);
    const metrics = computeWeaponMetrics(cfg);
    this.ammoInMag = metrics.effectiveMagCapacity;
    this.reloading = false;
    this.weaponActions.equipWeapon(def.id, def.category, instant);
    const tier = this.getTextureQualityTier();

    if (this.activeThirdPersonWeapon) {
      this.camCharacter.weaponMount.remove(this.activeThirdPersonWeapon.root);
      this.activeThirdPersonWeapon.dispose();
    }
    this.activeThirdPersonWeapon = buildProceduralWeapon(cfg, tier);
    seatThirdPersonWeaponInMount(
      this.activeThirdPersonWeapon.root,
      this.activeThirdPersonWeapon.gripAnchor.position,
      def.id,
      def.category
    );
    this.camCharacter.weaponMount.add(this.activeThirdPersonWeapon.root);

    if (this.fpWeapon) {
      this.fpRoot.remove(this.fpWeapon.root);
      this.fpWeapon.dispose();
    }
    this.fpWeapon = buildProceduralWeapon(cfg, tier);
    // Point FP weapon forward (-Z in camera space!)
    this.fpWeapon.root.rotation.set(0, Math.PI, 0);
    this.fpRoot.add(this.fpWeapon.root);
  }

  private rebuildGunsmithWeapon(weaponId: string): void {
    if (this.gunsmithWeapon) {
      this.gunsmithPivot.remove(this.gunsmithWeapon.root);
      this.gunsmithWeapon.dispose();
    }
    const cfg = this.weaponConfigs[weaponId] ?? {
      weaponId,
      attachments: getWeaponById(weaponId).defaultAttachments,
      finish: getWeaponById(weaponId).defaultFinish,
      weathering: 0.15,
    };
    this.gunsmithWeapon = buildProceduralWeapon(cfg, this.getTextureQualityTier());
    // Center horizontally along X for balanced turntable inspection (muzzle pointing left across all 15 models!)
    const def = getWeaponById(weaponId);
    const scale = def.category === 'handgun' ? 2.15 : def.category === 'smg' ? 1.45 : 1.18;
    this.gunsmithWeapon.root.scale.setScalar(scale);
    this.gunsmithWeapon.root.rotation.y = -Math.PI / 2;
    this.gunsmithWeapon.root.position.set(
      (def.category === 'handgun' ? 0.02 : 0.08) * scale,
      -0.02,
      0
    );
    this.gunsmithPivot.add(this.gunsmithWeapon.root);
    this.gunsmithWeapon.setExplode(this.gunsmithExplodeCurrent);
  }

  private applyScreenMode(screen: AppScreen): void {
    this.clearHeldInputs();
    // Isolate gameplay ambience & weapon audio completely while 15s intro video is active
    soundEngine.setCinematicIsolation(screen === 'intro');
    if (screen !== 'playing' && this.weaponActions.isReloading()) {
      this.weaponActions.cancelReload('mode_change');
      this.reloading = false;
    }
    if (screen !== 'playing' && document.pointerLockElement) {
      document.exitPointerLock?.();
    }

    const inStudio = screen === 'character_workshop' || screen === 'gunsmith_studio';
    this.scene.environment = inStudio ? this.studioEnvironment : this.outdoorEnvironment;
    this.scene.environmentIntensity = inStudio
      ? this.resolvedGraphics.environmentIntensityStudio
      : this.resolvedGraphics.environmentIntensityOutdoor;
    this.world.root.visible = !inStudio;
    this.studioStageGroup.visible = inStudio;
    this.fpRoot.visible = screen === 'playing' && this.perspective === 'first_person';
    this.workshopMuzzleFlash.visible = false;
    this.workshopFireTimer = 0;
    if (screen !== 'character_workshop') {
      this.workshopCameraView = 'full_front';
      if (this.activeThirdPersonWeapon) {
        this.activeThirdPersonWeapon.root.visible = true;
      }
    }
    this.particleMesh.visible = screen === 'playing';
    this.tracerMesh.visible = screen === 'playing';
    this.decalPool.forEach((d) => {
      if (screen !== 'playing') d.visible = false;
    });

    if (screen === 'character_workshop') {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      this.camCharacter.root.visible = true;
      this.camCharacter.root.position.set(0, -45, 0);
      this.camCharacter.root.rotation.set(0, 0, 0);
      this.camContactShadow.visible = true;
      this.camContactShadow.position.set(0, -44.98, 0);
      this.gunsmithPivot.visible = false;
      this.equipWorkshopWeapon(this.workshopWeaponId);
      this.applyWorkshopLighting(this.workshopLighting);
    } else if (screen === 'gunsmith_studio') {
      this.camera.fov = 46;
      this.camera.updateProjectionMatrix();
      this.camCharacter.root.visible = false;
      this.camContactShadow.visible = false;
      this.gunsmithPivot.visible = true;
      this.gunsmithYaw = 0.22;
      this.gunsmithPitch = 0.1;
      this.gunsmithDist = 1.05;
      this.rebuildGunsmithWeapon(this.gunsmithWeaponId);
      this.applyWorkshopLighting('studio_neutral');
      // Crisp 3-point anodized-metal & parkerized-steel inspection lighting
      this.sunLight.intensity = 2.65;
      this.hemiLight.intensity = 1.25;
      this.rimLight.intensity = 1.65;
      this.sunLight.position.set(3.4, -39.2, 4.6);
      this.rimLight.position.set(-3.8, -40.2, -3.6);
    } else if (screen === 'menu' || screen === 'intro' || screen === 'settings') {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      this.camCharacter.setSkeletonVisible(false);
      this.equipActiveSlotWeapon(true);
      this.camCharacter.root.visible = true;
      this.camContactShadow.visible = true;
      // Place Cam prominently on the center-left plaza overlook clearing the left menu stack
      const camX = -5.15;
      const camZ = 18.8;
      const gy = groundHeightAt(camX, camZ);
      this.camCharacter.root.position.set(camX, gy, camZ);
      this.camCharacter.root.rotation.set(0, 0.34, 0);
      this.camContactShadow.position.set(camX, gy + 0.02, camZ);
      this.applyMenuSunriseLighting();
      if (screen === 'intro') {
        this.introElapsed = 0;
      } else {
        // Immediately snap camera to Main Menu hero framing so intro flyover never bleeds into Menu!
        this.updateMenuStage(0);
      }
    } else if (screen === 'playing') {
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
      this.camCharacter.setSkeletonVisible(false);
      this.equipActiveSlotWeapon(true);
      this.camCharacter.root.position.copy(this.playerPos);
      this.camCharacter.root.rotation.set(0, this.playerYaw, 0);
      this.applyEnvironment(this.environment);
    }
  }

  private applyMenuSunriseLighting(): void {
    // Cinematic Golden Appalachian Sunrise matching the 15s intro video & Main Menu references!
    const sunriseSky = new THREE.Color(0x9d7a62);
    this.scene.background = sunriseSky;
    this.scene.fog = new THREE.FogExp2(0x8e6f5b, 0.0058);

    // Warm low-angle golden key/back-rim sun breaking over the distant eastern mountain ridge
    this.sunLight.color.setHex(0xffbe73);
    this.sunLight.intensity = 2.1;
    this.sunLight.position.set(22, 19, -58);
    this.sunLight.target.position.set(-4, 1.5, 16);

    // Cool alpine sky top fill + warm earth bounce (balanced so Cam's skull & skin retain sculptural shadow)
    this.hemiLight.color.setHex(0xc8b29b);
    this.hemiLight.groundColor.setHex(0x3a3228);
    this.hemiLight.intensity = 0.82;

    // Front-left key fill calibrated for sculptural contrast on Cam's face, glasses, auburn beard & M4A1
    this.rimLight.color.setHex(0xffe1b8);
    this.rimLight.intensity = 0.78;
    this.rimLight.position.set(-14, 7.2, 26);

    this.world.setSkyColors(0x3a4b63, 0xd49464, 0x3a2e25);
    this.world.sunriseDisc.visible = true;
    this.world.perimeterLights.forEach((pl) => {
      pl.intensity = 1.8;
    });
    this.matLib.setWeatherWetness(0.18);
    this.rainMesh.visible = false;
  }

  private applyWorkshopLighting(preset: WorkshopLightingPreset): void {
    const cfg: Record<
      WorkshopLightingPreset,
      { bg: number; sunCol: number; sunInt: number; hemiSky: number; hemiGnd: number; hemiInt: number; rimCol: number; rimInt: number }
    > = {
      studio_neutral: { bg: 0x15191c, sunCol: 0xfff6e8, sunInt: 1.9, hemiSky: 0xaac4db, hemiGnd: 0x3b3834, hemiInt: 0.85, rimCol: 0x7eb6d9, rimInt: 0.9 },
      appalachian_day: { bg: 0x26343d, sunCol: 0xfff0cc, sunInt: 2.2, hemiSky: 0x99c8f0, hemiGnd: 0x4b543b, hemiInt: 0.9, rimCol: 0x9dc2dc, rimInt: 0.55 },
      golden_ridge: { bg: 0x241d17, sunCol: 0xffb86b, sunInt: 2.3, hemiSky: 0xd99b66, hemiGnd: 0x3b2c20, hemiInt: 0.72, rimCol: 0xffd299, rimInt: 0.85 },
      tactical_night: { bg: 0x0b0f14, sunCol: 0x7aa4d6, sunInt: 1.15, hemiSky: 0x354b6e, hemiGnd: 0x161b21, hemiInt: 0.65, rimCol: 0x52c4a8, rimInt: 1.05 },
      overcast_rain: { bg: 0x1e2429, sunCol: 0xcbd7e0, sunInt: 1.35, hemiSky: 0x8ea0ad, hemiGnd: 0x383d40, hemiInt: 1.0, rimCol: 0xaac0d1, rimInt: 0.65 },
    };
    const c = cfg[preset];
    this.scene.background = new THREE.Color(c.bg);
    this.scene.fog = new THREE.FogExp2(c.bg, 0.02);
    this.sunLight.color.setHex(c.sunCol);
    this.sunLight.intensity = c.sunInt;
    this.sunLight.position.set(4, -39, 5);
    this.sunLight.target.position.set(0, -44, 0);
    this.hemiLight.color.setHex(c.hemiSky);
    this.hemiLight.groundColor.setHex(c.hemiGnd);
    this.hemiLight.intensity = c.hemiInt;
    this.rimLight.color.setHex(c.rimCol);
    this.rimLight.intensity = c.rimInt;
    this.rimLight.position.set(-4, -41, -5);
  }

  private applyEnvironment(env: EnvironmentSettings): void {
    if (this.screen === 'character_workshop' || this.screen === 'gunsmith_studio') return;

    const todMap = {
      dawn: { sky: 0xb78f78, zenith: 0x3b5272, horizon: 0xd99e74, sunCol: 0xffba78, sunInt: 1.35, sunPos: [55, 22, 42], hemiSky: 0xd8a88d, hemiGnd: 0x3e372d, hemiInt: 0.65, lights: 1.2 },
      day: { sky: 0x8eaec7, zenith: 0x386694, horizon: 0xbcd3e4, sunCol: 0xfff1d6, sunInt: 1.85, sunPos: [42, 68, 34], hemiSky: 0x9ec7e8, hemiGnd: 0x4b4636, hemiInt: 0.78, lights: 0 },
      dusk: { sky: 0x625a6c, zenith: 0x262e4a, horizon: 0xc27756, sunCol: 0xf08c54, sunInt: 1.15, sunPos: [-56, 18, 28], hemiSky: 0x8c7788, hemiGnd: 0x2c2824, hemiInt: 0.55, lights: 2.2 },
      night: { sky: 0x101822, zenith: 0x070d16, horizon: 0x182638, sunCol: 0x7498c4, sunInt: 0.55, sunPos: [-30, 52, -25], hemiSky: 0x24364d, hemiGnd: 0x111518, hemiInt: 0.42, lights: 4.5 },
    };

    const t = todMap[env.timeOfDay];
    const skyColor = new THREE.Color(t.sky);
    const zenithColor = new THREE.Color(t.zenith);
    const horizonColor = new THREE.Color(t.horizon);
    let sunIntensity = t.sunInt;
    let fogDensity = 0.0045;

    if (env.weather === 'overcast') {
      skyColor.lerp(new THREE.Color(0x6b767e), 0.55);
      zenithColor.lerp(new THREE.Color(0x525d66), 0.65);
      horizonColor.lerp(new THREE.Color(0x808b93), 0.65);
      sunIntensity *= 0.62;
      fogDensity = 0.0075;
    } else if (env.weather === 'rain') {
      skyColor.lerp(new THREE.Color(0x46525c), 0.68);
      zenithColor.lerp(new THREE.Color(0x323d46), 0.75);
      horizonColor.lerp(new THREE.Color(0x5c6872), 0.72);
      sunIntensity *= 0.48;
      fogDensity = 0.011;
    } else if (env.weather === 'fog') {
      skyColor.lerp(new THREE.Color(0x9da8b0), 0.65);
      zenithColor.lerp(new THREE.Color(0x8896a0), 0.72);
      horizonColor.lerp(new THREE.Color(0xb2bcc4), 0.78);
      sunIntensity *= 0.55;
      fogDensity = 0.024;
    }

    // Respect viewDistance setting via fog scaling
    const distScale = 145 / Math.max(70, this.graphics.viewDistance);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(skyColor.getHex(), fogDensity * distScale);
    this.world.setSkyColors(zenithColor.getHex(), horizonColor.getHex(), t.hemiGnd);

    this.sunLight.color.setHex(t.sunCol);
    this.sunLight.intensity = sunIntensity;
    this.sunLight.position.set(t.sunPos[0], t.sunPos[1], t.sunPos[2]);
    this.sunLight.target.position.set(0, 0, 0);

    this.hemiLight.color.setHex(t.hemiSky);
    this.hemiLight.groundColor.setHex(t.hemiGnd);
    this.hemiLight.intensity = t.hemiInt;

    this.world.sunriseDisc.visible = env.timeOfDay === 'dawn';
    this.world.perimeterLights.forEach((pl) => {
      pl.intensity = t.lights;
    });

    // Wet surface response during rain
    this.matLib.setWeatherWetness(env.weather === 'rain' ? 0.92 : env.weather === 'fog' ? 0.35 : 0);
    this.rainMesh.visible = env.weather === 'rain';
  }

  private applyResolutionScale(): void {
    const baseDpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const scaled = this.isSoftwareGl ? 1 : Math.max(0.55, Math.min(2, baseDpr * this.effectiveResScale));
    this.renderer.setPixelRatio(scaled);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.applyResolutionScale();
    // Render immediately after setSize so viewport resizes never flash black
    this.renderer.render(this.scene, this.camera);
  }

  private clearHeldInputs(): void {
    this.keys.clear();
    this.fireHeld = false;
    this.aiming = false;
    this.pointerDragging = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('touchstart', this.onTouchStart, { passive: true });
    dom.addEventListener('touchmove', this.onTouchMove, { passive: false });
    dom.addEventListener('touchend', this.onTouchEnd, { passive: true });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      this.screen === 'playing' &&
      !this.paused &&
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)
    ) {
      e.preventDefault();
    }

    const firstPress = !this.keys.has(code);
    this.keys.add(code);

    if (this.screen !== 'playing' || this.paused || !firstPress) return;

    if (code === 'KeyV') this.togglePerspective();
    else if (code === 'KeyC') this.cyclePosture('crouching');
    else if (code === 'KeyX') this.cyclePosture('kneeling');
    else if (code === 'KeyZ') this.cyclePosture('prone');
    else if (code === 'Space') this.triggerJump();
    else if (code === 'KeyR') this.triggerReload();
    else if (code === 'KeyE') this.triggerInteract();
    else if (code === 'Digit1') this.switchWeaponSlot('primary');
    else if (code === 'Digit2') this.switchWeaponSlot('secondary');
    else if (code === 'Digit3') this.switchWeaponSlot('precision');
    else if (code === 'KeyQ') this.setAiming(!this.aiming);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.clearHeldInputs();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) this.clearHeldInputs();
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.paused) return;
    if (this.screen === 'character_workshop' || this.screen === 'gunsmith_studio') {
      this.pointerDragging = true;
      this.workshopTransitionActive = false;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      return;
    }

    if (this.screen === 'playing') {
      if (e.button === 2) {
        if (this.controls.adsToggle) this.aiming = !this.aiming;
        else this.aiming = true;
        this.weaponActions.setAiming(this.aiming);
        // Allow smooth right-mouse drag aim look without firing
        this.pointerDragging = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      } else if (e.button === 0) {
        this.pointerDragging = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        if (e.pointerType === 'mouse') {
          this.fireHeld = true;
          this.tryFireWeapon();
        }
      }
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.paused) return;
    const dx = document.pointerLockElement ? e.movementX : e.clientX - this.lastPointerX;
    const dy = document.pointerLockElement ? e.movementY : e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.screen === 'character_workshop' && this.pointerDragging) {
      this.workshopYaw -= dx * 0.008;
      this.workshopPitch = THREE.MathUtils.clamp(this.workshopPitch + dy * 0.006, -0.45, 0.72);
      return;
    }
    if (this.screen === 'gunsmith_studio' && this.pointerDragging) {
      this.gunsmithYaw -= dx * 0.008;
      this.gunsmithPitch = THREE.MathUtils.clamp(this.gunsmithPitch + dy * 0.006, -0.75, 0.85);
      return;
    }
    if (this.screen === 'playing' && (this.pointerDragging || document.pointerLockElement)) {
      const sens = 0.0034 * this.controls.lookSensitivity;
      this.playerYaw -= dx * sens;
      const inv = this.controls.invertY ? -1 : 1;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch - dy * sens * inv, -1.12, 1.12);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.button === 2) {
      if (!this.controls.adsToggle) {
        this.aiming = false;
        this.weaponActions.setAiming(false);
      }
      this.pointerDragging = false;
    }
    if (e.button === 0) {
      this.fireHeld = false;
      this.pointerDragging = false;
    }
  };

  private onTouchStart = (e: TouchEvent): void => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.lastPinchDist = Math.hypot(dx, dy);
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (
      e.touches.length === 2 &&
      (this.screen === 'character_workshop' || this.screen === 'gunsmith_studio')
    ) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (this.lastPinchDist > 0) {
        const delta = (this.lastPinchDist - dist) * (this.screen === 'gunsmith_studio' ? 0.004 : 0.007);
        this.adjustStudioZoom(delta);
      }
      this.lastPinchDist = dist;
    }
  };

  private onTouchEnd = (e: TouchEvent): void => {
    if (e.touches.length < 2) {
      this.lastPinchDist = 0;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.screen === 'character_workshop') {
      e.preventDefault();
      this.adjustStudioZoom(e.deltaY * 0.0022);
    } else if (this.screen === 'gunsmith_studio') {
      e.preventDefault();
      this.adjustStudioZoom(e.deltaY * 0.0014);
    }
  };

  // --- WEAPON FIRING & ABSTRACTED PROJECTILE SIMULATION ---

  private tryFireWeapon(): void {
    if (!this.weaponActions.canFire() || this.fireCooldown > 0 || this.posture === 'swimming') return;
    if (this.ammoInMag <= 0) {
      this.triggerReload();
      return;
    }

    const cfg = this.getActiveWeaponConfig();
    const def = getWeaponById(cfg.weaponId);
    const cal = CALIBER_PROFILES[def.caliberFamily];

    this.ammoInMag--;
    this.fireCooldown = 60 / def.rpmGame;
    const cycleDur =
      def.id === 'm40a5'
        ? 0.55
        : def.id === 'mossberg_500'
          ? 0.42
          : Math.min(0.28, Math.max(0.075, this.fireCooldown * 0.85));
    this.weaponActions.triggerFire(cycleDur);

    const isSuppressed = Boolean(cfg.attachments.muzzle?.includes('suppressor'));
    this.eventBus.emit('weapon_fired', {
      weaponId: def.id,
      category: def.category,
      suppressed: isSuppressed,
      fireMode: def.fireModes[0] ?? 'semi',
      isIndoor: this.activeInteriorsCount > 0,
      ammoAfter: this.ammoInMag,
      position: [this.playerPos.x, this.playerPos.y + 1.45, this.playerPos.z],
    });

    // Weight-scaled recoil & camera trauma
    const metrics = computeWeaponMetrics(cfg);
    const stabScale = 1.35 - metrics.stability * 0.008;
    this.recoilKick = Math.min(1.0, this.recoilKick + 0.48 * stabScale);
    this.cameraTrauma = Math.min(1.0, this.cameraTrauma + 0.16 * stabScale);
    this.cameraPitch = Math.min(1.12, this.cameraPitch + 0.014 * stabScale);

    // Spawn muzzle flash briefly (suppressed while full-aperture magnified scope hides 3D viewmodel)
    this.fpMuzzleFlash.visible = this.perspective === 'first_person' && this.fpRoot.visible;
    this.fpMuzzleFlash.scale.setScalar(isSuppressed ? 0.45 : 1.0);

    // Determine firing origin & aim vector from center camera ray
    this.camera.getWorldPosition(_v1);
    this.camera.getWorldDirection(_dir);
    if (this.perspective === 'third_person') {
      // Advance origin slightly ahead of camera near Cam's shoulder
      _v1.addScaledVector(_dir, 2.2);
    } else {
      _v1.addScaledVector(_dir, 0.55);
    }

    const spreadMult = this.aiming ? 0.35 : 1.0;
    for (let p = 0; p < cal.pelletCount; p++) {
      const sx = (Math.random() - 0.5) * cal.spreadRad * spreadMult;
      const sy = (Math.random() - 0.5) * cal.spreadRad * spreadMult;
      const vx = (_dir.x + sx) * cal.initialSpeedMps;
      const vy = (_dir.y + sy) * cal.initialSpeedMps;
      const vz = (_dir.z + sx) * cal.initialSpeedMps;
      this.projectiles.push({
        id: this.nextProjId++,
        caliber: def.caliberFamily,
        pos: { x: _v1.x, y: _v1.y, z: _v1.z },
        prevPos: { x: _v1.x, y: _v1.y, z: _v1.z },
        vel: { x: vx, y: vy, z: vz },
        origin: { x: _v1.x, y: _v1.y, z: _v1.z },
        distanceTraveled: 0,
        ageSec: 0,
        active: true,
      });
    }

    if (this.operation.active) {
      this.operation.shotsFired++;
    }
    if (this.guidedTourActive && this.guidedStepIndex === 2) {
      this.guidedStepIndex = 3;
    }
  }

  private spawnImpactVfx(pos: THREE.Vector3, normal: THREE.Vector3, material: SurfaceMaterialType, distM: number): void {
    const resp = getMaterialImpactResponse(material);
    const spec = this.matLib.getSpec(material);
    this.eventBus.emit('impact_recorded', {
      surface: material,
      distanceM: distM,
      position: [pos.x, pos.y, pos.z],
      hitTarget: material === 'metal',
    });

    // Pooled impact burst particles
    const count = this.isSoftwareGl ? Math.min(8, resp.particleCount) : resp.particleCount;
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      p.active = true;
      p.pos.copy(pos);
      const speed = 2.0 + Math.random() * 5.2;
      p.vel.set(
        normal.x * speed + (Math.random() - 0.5) * 3.4,
        Math.abs(normal.y) * speed + 1.4 + Math.random() * 3.0,
        normal.z * speed + (Math.random() - 0.5) * 3.4
      );
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.36;
      p.size = material === 'water' ? 1.5 : 0.7 + Math.random() * 0.8;
      p.color.setHex(resp.sparkIntensity > 0.6 && i % 2 === 0 ? 0xffd166 : spec.impactColor);
    }

    // Surface impact decal (skip water)
    if (material !== 'water') {
      const decal = this.decalPool[this.decalCursor];
      this.decalCursor = (this.decalCursor + 1) % this.decalPool.length;
      decal.visible = true;
      decal.position.copy(pos).addScaledVector(normal, 0.025);
      _v3.copy(decal.position).add(normal);
      decal.lookAt(_v3);
      decal.scale.setScalar(resp.decalScale * 5.5);
      (decal.material as THREE.MeshBasicMaterial).color.setHex(resp.decalHex);
    }

    this.lastImpactMaterial = material;
    this.lastImpactDistanceM = Math.round(distM);
  }

  private findNearestInteractable() {
    let best = null;
    let bestDist = 5.4;
    for (const lm of WORLD_LANDMARKS) {
      if (!lm.action) continue;
      const d = Math.hypot(this.playerPos.x - lm.x, this.playerPos.z - lm.z);
      if (d < bestDist) {
        bestDist = d;
        best = lm;
      }
    }
    return best;
  }

  // --- MAIN FRAME LOOP ---

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawMs = now - this.lastTickMs;

    // Optional FPS limiter on non-software GPUs (e.g., 30 FPS Moto G Play budget mode)
    if (!this.isSoftwareGl && this.graphics.fpsLimit > 0) {
      const minMs = 1000 / this.graphics.fpsLimit;
      if (rawMs < minMs - 1) {
        this.frameId = requestAnimationFrame(this.tick);
        return;
      }
    }

    this.lastTickMs = now;
    const dt = Math.min(rawMs / 1000, 0.05);
    this.elapsed += dt;

    // Track real FPS & Frame Time
    if (rawMs > 0) {
      const instFps = 1000 / Math.max(1, rawMs);
      this.smoothedFps = this.smoothedFps * 0.88 + instFps * 0.12;
      this.smoothedFrameMs = this.smoothedFrameMs * 0.88 + rawMs * 0.12;
    }

    // Hysteresis-based dynamic resolution / thermal-aware auto-scaling (hardware GPUs only)
    if (this.resolvedGraphics.dynamicResolutionEnabled) {
      const targetFps = this.resolvedGraphics.fpsLimit > 0 ? this.resolvedGraphics.fpsLimit : 45;
      const resStep = stepAdaptiveResolution(this.adaptiveResState, {
        dtSec: dt,
        smoothedFps: this.smoothedFps,
        targetFps,
        minScale: this.resolvedGraphics.minResolutionScale,
        maxScale: this.resolvedGraphics.maxResolutionScale,
        enabled: true,
      });
      this.adaptiveResState = resStep.nextState;
      if (resStep.changed) {
        this.effectiveResScale = resStep.nextState.currentScale;
        this.applyResolutionScale();
      }
    }

    if (!this.paused) {
      if (this.screen === 'intro') this.updateIntro(dt);
      else if (this.screen === 'menu' || this.screen === 'settings') this.updateMenuStage(dt);
      else if (this.screen === 'playing') this.updateGameplay(dt);
      else if (this.screen === 'character_workshop') this.updateCharacterWorkshop(dt);
      else if (this.screen === 'gunsmith_studio') this.updateGunsmithStudio(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.frameCount++;

    // Throttled HUD & performance updates (<= 10Hz)
    this.hudEmitAccum += dt;
    if (this.screen === 'playing' && this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
    this.perfEmitAccum += dt;
    if (this.perfEmitAccum >= 0.35 || this.frameCount <= 2) {
      this.perfEmitAccum = 0;
      this.emitPerfMetrics();
    }

    // Software WebGL frame pacing via afterDraw() so headless Chromium never stalls!
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateIntro(dt: number): void {
    this.introElapsed += dt;
    const t = Math.min(1, this.introElapsed / 10.5);
    // Smooth cinematic Appalachian ridge-to-compound flyover landing on Cam Jones
    const angle = -0.9 + t * 1.15;
    const radius = THREE.MathUtils.lerp(42, 4.4, t * t * (3 - 2 * t));
    const camY = THREE.MathUtils.lerp(18, 1.85, t * t * (3 - 2 * t));
    this.camera.position.set(
      2.4 + Math.sin(angle) * radius,
      camY,
      15.5 + Math.cos(angle) * radius
    );
    this.camera.lookAt(
      THREE.MathUtils.lerp(0, 1.35, t),
      THREE.MathUtils.lerp(4.0, 1.38, t),
      THREE.MathUtils.lerp(-10, 15.5, t)
    );
    const introDef = getWeaponById(this.getActiveWeaponId());
    this.camCharacter.update(dt, {
      preset: 'weapon_ready',
      moveSpeed: 0,
      strafeSpeed: 0,
      isGrounded: true,
      isAiming: false,
      waterDepth: 0,
      recoilKick: 0,
      interactTimer: 0,
      weatherRain: this.environment.weather === 'rain',
      weaponId: introDef.id,
      weaponCategory: introDef.category,
      foregripAnchorObj: this.activeThirdPersonWeapon?.foregripAnchor ?? null,
    });
    this.activeInteriorsCount = this.world.update(
      dt,
      this.elapsed,
      this.camera.position,
      this.graphics.interiorStreaming,
      this.graphics.viewDistance
    );
    this.updateRain(dt, this.camera.position);
  }

  private updateMenuStage(dt: number): void {
    // Cinematic hero composition matching uploaded menu references:
    // Left 26%: calm dark negative space for tactical vertical menu stack
    // Center-left (34-52%): Cam Jones waist-up hero portrait w/ glasses, layered beard, US flag patch & M4A1
    // Right 45%: Appalachian sunrise over Command Tower w/ Eagle Crest, waving US Flag & orbiting Black Hawk!
    const sway = Math.sin(this.elapsed * 0.36) * 0.1;
    const bob = Math.cos(this.elapsed * 0.45) * 0.025;
    this.camera.position.set(-4.95 + sway, 1.56 + bob, 21.85);
    this.camera.lookAt(-4.65, 1.62, 12.0);

    // Compute menu weapon state & pass live foregripAnchorObj for same-frame 3P mount + 2-bone IK
    const menuDef = getWeaponById(this.getActiveWeaponId());
    if (this.activeThirdPersonWeapon) {
      this.activeThirdPersonWeapon.setBoltCycle(0);
      this.activeThirdPersonWeapon.setMagDrop(0);
    }

    this.camCharacter.update(dt, {
      preset: 'weapon_ready',
      moveSpeed: 0,
      strafeSpeed: 0,
      isGrounded: true,
      isAiming: false,
      waterDepth: 0,
      recoilKick: 0,
      interactTimer: 0,
      weatherRain: false,
      gazeYaw: 0.16 + Math.sin(this.elapsed * 0.55) * 0.08,
      weaponId: menuDef.id,
      weaponCategory: menuDef.category,
      foregripAnchorObj: this.activeThirdPersonWeapon?.foregripAnchor ?? null,
    });
    this.activeInteriorsCount = this.world.update(
      dt,
      this.elapsed,
      this.camera.position,
      this.graphics.interiorStreaming,
      this.graphics.viewDistance
    );
  }

  private updateCharacterWorkshop(dt: number): void {
    if (this.workshopTransitionActive) {
      if (this.isSoftwareGl) {
        this.workshopYaw = this.workshopGoalYaw;
        this.workshopPitch = this.workshopGoalPitch;
        this.workshopDist = this.workshopGoalDist;
        this.workshopTargetY = this.workshopGoalY;
        this.workshopTransitionActive = false;
      } else {
        const k = 16;
        this.workshopYaw = THREE.MathUtils.damp(this.workshopYaw, this.workshopGoalYaw, k, dt);
        this.workshopPitch = THREE.MathUtils.damp(this.workshopPitch, this.workshopGoalPitch, k, dt);
        this.workshopDist = THREE.MathUtils.damp(this.workshopDist, this.workshopGoalDist, k, dt);
        this.workshopTargetY = THREE.MathUtils.damp(this.workshopTargetY, this.workshopGoalY, k, dt);
        if (
          Math.abs(this.workshopYaw - this.workshopGoalYaw) < 0.005 &&
          Math.abs(this.workshopDist - this.workshopGoalDist) < 0.005
        ) {
          this.workshopTransitionActive = false;
        }
      }
    }

    const facePres = resolveWorkshopFaceCloseupPresentation(
      this.workshopCameraView,
      this.workshopAdsPreview,
      this.workshopAnimPreset
    );

    const baseY = -45;
    const isShortLandscape = (this.container.clientHeight || window.innerHeight) <= 520;
    const targetY = baseY + this.workshopTargetY;
    const cx = Math.sin(this.workshopYaw) * Math.cos(this.workshopPitch) * this.workshopDist;
    const cy = targetY + Math.sin(this.workshopPitch) * this.workshopDist;
    const cz = Math.cos(this.workshopYaw) * Math.cos(this.workshopPitch) * this.workshopDist;

    // On short landscape phones, shift aim slightly right so Cam centers cleanly in the left viewport
    const rightX = Math.cos(this.workshopYaw);
    const rightZ = -Math.sin(this.workshopYaw);
    const sideShift = isShortLandscape ? this.workshopDist * facePres.shortLandscapeShiftFactor : 0;

    this.camera.position.set(cx + rightX * sideShift, cy, cz + rightZ * sideShift);
    this.camera.lookAt(rightX * sideShift, targetY, rightZ * sideShift);

    // Subtle portrait-calibrated studio key light in face_closeup for clear eyes & nose/beard modeling
    if (facePres.isFaceCloseup) {
      this.sunLight.position.set(1.8, -42.3, 3.2);
      this.sunLight.target.position.set(0, -43.35, 0);
    } else {
      this.sunLight.position.set(4, -39, 5);
      this.sunLight.target.position.set(0, -44, 0);
    }

    // Sync equipped workshop weapon & Animation Review Harness (play/pause + speed + loop + scrub + reload + independent Fire/ADS previews)
    const workshopDef = getWeaponById(this.workshopWeaponId);
    const workshopReloadStyle = resolveReloadStyle(workshopDef.id, workshopDef.category);
    const reviewPhase =
      this.workshopAnimScrub01 != null
        ? this.workshopAnimScrub01
        : this.workshopAnimLoop
          ? ((this.elapsed * this.workshopAnimSpeed) % 2.1) / 2.1
          : Math.min(1, (this.elapsed * this.workshopAnimSpeed) / 2.1);

    // Independent Fire Preview envelope (auto-resets cleanly, zero campaign side effects)
    let workshopFireRecoil = 0;
    let workshopFireBolt = 0;
    let showWorkshopFlash = false;
    if (this.workshopFireTimer > 0) {
      this.workshopFireTimer = Math.max(0, this.workshopFireTimer - dt);
      const fireAge = this.workshopFireDuration - this.workshopFireTimer;
      const fireNorm = THREE.MathUtils.clamp(fireAge / Math.max(0.05, this.workshopFireDuration), 0, 1);
      workshopFireRecoil = facePres.portraitMode ? 0 : Math.pow(1 - fireNorm, 2.2);
      workshopFireBolt = facePres.portraitMode ? 0 : Math.sin(Math.min(1, fireNorm * 1.4) * Math.PI);
      showWorkshopFlash = facePres.allowMuzzleFlash && fireAge < 0.065;
    }

    if (this.activeThirdPersonWeapon) {
      this.activeThirdPersonWeapon.root.visible = !facePres.hideWeaponAndEquipment;
      if (!facePres.hideWeaponAndEquipment && this.workshopAnimPreset === 'reload') {
        const isTubular =
          workshopReloadStyle === 'shotgun_pump' || workshopReloadStyle === 'shotgun_auto';
        const magOut =
          !isTubular && reviewPhase > 0.16 && reviewPhase < 0.74
            ? Math.sin(((reviewPhase - 0.16) / 0.58) * Math.PI)
            : 0;
        const boltPull =
          reviewPhase > 0.74 && reviewPhase < 0.92
            ? Math.sin(((reviewPhase - 0.74) / 0.18) * Math.PI)
            : 0;
        const coverOpen =
          workshopReloadStyle === 'lmg_belt' && reviewPhase > 0.08 && reviewPhase < 0.84
            ? reviewPhase < 0.22
              ? (reviewPhase - 0.08) / 0.14
              : reviewPhase > 0.72
                ? Math.max(0, 1 - (reviewPhase - 0.72) / 0.12)
                : 1
            : 0;
        this.activeThirdPersonWeapon.setMagDrop(Math.max(0, magOut));
        this.activeThirdPersonWeapon.setBoltCycle(Math.max(boltPull, workshopFireBolt));
        this.activeThirdPersonWeapon.setFeedCoverOpen?.(coverOpen);
      } else {
        this.activeThirdPersonWeapon.setMagDrop(0);
        this.activeThirdPersonWeapon.setBoltCycle(workshopFireBolt);
        this.activeThirdPersonWeapon.setFeedCoverOpen?.(0);
      }
    }

    const effectiveWorkshopAim =
      !facePres.portraitMode &&
      (facePres.effectiveAdsPreview ||
        this.workshopAnimPreset === 'weapon_aim' ||
        this.workshopAnimPreset === 'sniper_stand' ||
        this.workshopAnimPreset === 'sniper_kneel' ||
        this.workshopAnimPreset === 'sniper_prone');

    this.camCharacter.update(dt, {
      preset: facePres.effectiveAnimPreset,
      moveSpeed: 0,
      strafeSpeed: 0,
      isGrounded: true,
      isAiming: effectiveWorkshopAim,
      waterDepth: !facePres.portraitMode && this.workshopAnimPreset === 'swim' ? 1.5 : 0,
      recoilKick: workshopFireRecoil,
      interactTimer: 0,
      weatherRain: this.workshopLighting === 'overcast_rain',
      weaponId: workshopDef.id,
      foregripAnchorObj: facePres.hideWeaponAndEquipment
        ? null
        : (this.activeThirdPersonWeapon?.foregripAnchor ?? null),
      reloadStyle: workshopReloadStyle,
      weaponCategory: workshopDef.category,
      boltCycle01: workshopFireBolt,
      paused: this.workshopAnimPaused,
      manualScrubPhase01: facePres.portraitMode ? null : this.workshopAnimScrub01,
      playbackSpeed: this.workshopAnimSpeed,
      loop: this.workshopAnimLoop,
      portraitMode: facePres.portraitMode,
    });

    if (showWorkshopFlash && this.activeThirdPersonWeapon && !facePres.hideWeaponAndEquipment) {
      this.camCharacter.root.updateMatrixWorld(true);
      this.activeThirdPersonWeapon.muzzleTip.getWorldPosition(_v1);
      this.workshopMuzzleFlash.position.copy(_v1);
      this.workshopMuzzleFlash.scale.setScalar(workshopDef.category === 'handgun' ? 0.75 : 1.05);
      this.workshopMuzzleFlash.visible = true;
    } else {
      this.workshopMuzzleFlash.visible = false;
    }
  }

  private updateGunsmithStudio(dt: number): void {
    const targetExplode = this.gunsmithAnimMode === 'ads_sight' ? 0 : this.gunsmithExplodeTarget;
    this.gunsmithExplodeCurrent = THREE.MathUtils.damp(
      this.gunsmithExplodeCurrent,
      targetExplode,
      8.5,
      dt
    );

    if (this.gunsmithWeapon) {
      this.gunsmithWeapon.setExplode(this.gunsmithExplodeCurrent);
      if (this.gunsmithAnimMode === 'inspect') {
        this.gunsmithPivot.rotation.y = Math.sin(this.elapsed * 0.9) * 0.55;
        this.gunsmithPivot.rotation.z = Math.sin(this.elapsed * 1.4) * 0.14;
        this.gunsmithWeapon.setBoltCycle(0);
        this.gunsmithWeapon.setMagDrop(0);
        this.gunsmithWeapon.setFeedCoverOpen?.(0);
      } else if (this.gunsmithAnimMode === 'recoil') {
        const pulse = Math.pow(Math.max(0, Math.sin(this.elapsed * 9)), 4);
        this.gunsmithWeapon.setBoltCycle(pulse);
        this.gunsmithPivot.rotation.z = pulse * 0.09;
        this.gunsmithPivot.rotation.y = THREE.MathUtils.damp(this.gunsmithPivot.rotation.y, 0, 8, dt);
        this.gunsmithWeapon.setMagDrop(0);
        this.gunsmithWeapon.setFeedCoverOpen?.(0);
      } else if (this.gunsmithAnimMode === 'reload') {
        const phase = (this.elapsed * 0.55) % 1;
        const magOut = phase > 0.18 && phase < 0.68 ? Math.sin(((phase - 0.18) / 0.50) * Math.PI) : 0;
        const boltPull = phase > 0.72 && phase < 0.92 ? Math.sin(((phase - 0.72) / 0.20) * Math.PI) : 0;
        const coverOpen =
          phase > 0.06 && phase < 0.80
            ? phase < 0.20
              ? (phase - 0.06) / 0.14
              : phase > 0.68
                ? Math.max(0, 1 - (phase - 0.68) / 0.12)
                : 1
            : 0;
        this.gunsmithWeapon.setMagDrop(Math.max(0, magOut));
        this.gunsmithWeapon.setBoltCycle(Math.max(0, boltPull));
        this.gunsmithWeapon.setFeedCoverOpen?.(coverOpen);
        this.gunsmithPivot.rotation.z = THREE.MathUtils.damp(this.gunsmithPivot.rotation.z, 0.14, 6, dt);
      } else {
        this.gunsmithPivot.rotation.y = THREE.MathUtils.damp(this.gunsmithPivot.rotation.y, 0, 10, dt);
        this.gunsmithPivot.rotation.z = THREE.MathUtils.damp(this.gunsmithPivot.rotation.z, 0, 10, dt);
        this.gunsmithWeapon.setBoltCycle(0);
        this.gunsmithWeapon.setMagDrop(0);
        this.gunsmithWeapon.setFeedCoverOpen?.(0);
      }
    }

    // Dedicated Gunsmith ADS Sight Test camera: snaps directly behind sightAnchor along exact optical centerline
    if (this.gunsmithAnimMode === 'ads_sight' && this.gunsmithWeapon) {
      this.gunsmithPivot.rotation.set(0, 0, 0);
      this.gunsmithPivot.updateMatrixWorld(true);
      const scale = this.gunsmithWeapon.root.scale.x;
      const eyeRelief = this.gunsmithWeapon.sightMeta.eyeReliefM * scale;

      // sightAnchor in world space; weapon local +Z is forward muzzle direction
      this.gunsmithWeapon.sightAnchor.getWorldPosition(_v1);
      // Forward optical direction in world space (local +Z of gunsmithWeapon.root)
      _v2.set(0, 0, 1).transformDirection(this.gunsmithWeapon.root.matrixWorld).normalize();
      // Place camera eye behind sightAnchor by exact eyeRelief along -forward
      _v3.copy(_v1).addScaledVector(_v2, -eyeRelief);
      this.camera.position.copy(_v3);
      // Look straight down the optical centerline past the muzzle
      _v3.copy(_v1).addScaledVector(_v2, 8.0);
      this.camera.lookAt(_v3);

      const targetAdsFov = Math.max(20, Math.min(52, this.gunsmithWeapon.sightMeta.adsFov));
      this.camera.fov = targetAdsFov;
      this.camera.near = 0.015;
      this.camera.updateProjectionMatrix();
      return;
    }

    if (Math.abs(this.camera.fov - 46) > 0.15 || Math.abs(this.camera.near - 0.035) > 0.002) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 10, dt);
      this.camera.near = 0.035;
      this.camera.updateProjectionMatrix();
    }

    const isShortLandscape = (this.container.clientHeight || window.innerHeight) <= 520;
    const targetY = -45 + 1.05;
    const effDist = isShortLandscape ? this.gunsmithDist * 1.18 : this.gunsmithDist;
    const cx = Math.sin(this.gunsmithYaw) * Math.cos(this.gunsmithPitch) * effDist;
    const cy = targetY + Math.sin(this.gunsmithPitch) * effDist;
    const cz = Math.cos(this.gunsmithYaw) * Math.cos(this.gunsmithPitch) * effDist;

    const rightX = Math.cos(this.gunsmithYaw);
    const rightZ = -Math.sin(this.gunsmithYaw);
    const sideShift = isShortLandscape ? effDist * 0.2 : 0;

    this.camera.position.set(cx + rightX * sideShift, cy, cz + rightZ * sideShift);
    this.camera.lookAt(rightX * sideShift, targetY, rightZ * sideShift);
  }

  private updateGameplay(dt: number): void {
    // Hitstop ticks real-time effects while pausing heavy sim step
    const simDt = this.hitstopTimer > 0 ? 0 : dt;
    if (this.hitstopTimer > 0) this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);

    // Poll Gamepad if connected
    let gpMoveX = 0;
    let gpMoveY = 0;
    let gpLookX = 0;
    let gpLookY = 0;
    const pads = navigator.getGamepads?.();
    if (pads && pads[0]) {
      const gp = pads[0];
      if (Math.abs(gp.axes[0]) > 0.16) gpMoveX = gp.axes[0];
      if (Math.abs(gp.axes[1]) > 0.16) gpMoveY = -gp.axes[1];
      if (Math.abs(gp.axes[2]) > 0.16) gpLookX = gp.axes[2];
      if (Math.abs(gp.axes[3]) > 0.16) gpLookY = gp.axes[3];
      if (gpLookX !== 0 || gpLookY !== 0) {
        this.playerYaw -= gpLookX * dt * 2.4 * this.controls.lookSensitivity;
        this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch - gpLookY * dt * 1.8 * this.controls.lookSensitivity, -1.12, 1.12);
      }
      if (gp.buttons[7]?.pressed) this.tryFireWeapon();
    }

    // Gather movement intent (Keyboard WASD/Arrows + Touch + Gamepad)
    let moveForward = this.touchMoveY + gpMoveY;
    let moveRight = this.touchMoveX + gpMoveX;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    const len = Math.hypot(moveForward, moveRight);
    if (len > 1) {
      moveForward /= len;
      moveRight /= len;
    }

    // Water depth check & wading/swimming posture transitions
    const wDepth = waterDepthAt(this.playerPos.x, this.playerPos.z);
    if (wDepth > 1.15) {
      this.posture = 'swimming';
    } else if (wDepth > 0.18) {
      this.posture = 'wading';
    } else if (this.posture === 'swimming' || this.posture === 'wading') {
      this.posture = 'standing';
    }

    const sprinting =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint) &&
      moveForward > 0.4 &&
      !this.aiming &&
      this.posture === 'standing';

    const maxSpeed =
      this.posture === 'swimming'
        ? 2.4
        : this.posture === 'wading'
          ? 2.6
          : this.posture === 'prone'
            ? 1.4
            : this.posture === 'crouching' || this.posture === 'kneeling'
              ? 2.5
              : this.aiming
                ? 2.7
                : sprinting
                  ? 6.6
                  : 4.1;

    // Forward vector from playerYaw (+sin(yaw), +cos(yaw) is character forward; yaw=PI faces -Z)
    const fwdX = Math.sin(this.playerYaw);
    const fwdZ = Math.cos(this.playerYaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const targetVx = (fwdX * moveForward + rightX * moveRight) * maxSpeed;
    const targetVz = (fwdZ * moveForward + rightZ * moveRight) * maxSpeed;

    const accel = this.isGrounded ? 13 : 4.5;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, targetVx, accel, simDt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, targetVz, accel, simDt);

    // Vertical gravity & buoyancy
    if (this.posture === 'swimming') {
      const targetSwimY = -0.35 - 0.62;
      this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, targetSwimY, 6, simDt);
      this.playerVel.y = 0;
      this.isGrounded = true;
    } else {
      this.playerVel.y -= 15.5 * simDt;
      this.playerPos.y += this.playerVel.y * simDt;
    }

    // Horizontal motion + AABB building collision resolution
    const nextX = this.playerPos.x + this.playerVel.x * simDt;
    const nextZ = this.playerPos.z + this.playerVel.z * simDt;
    const resolved = resolveCircleAabbCollision(nextX, nextZ, 0.42, this.colliders);
    this.playerPos.x = resolved.x;
    this.playerPos.z = resolved.z;

    const groundY = groundHeightAt(this.playerPos.x, this.playerPos.z);
    if (this.posture !== 'swimming' && this.playerPos.y <= groundY) {
      this.playerPos.y = groundY;
      this.playerVel.y = 0;
      this.isGrounded = true;
    }

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const isNowMoving = horizSpeed > 0.35;
    if (isNowMoving && !this.wasMoving) {
      this.wasMoving = true;
      this.eventBus.emit('movement_started', { posture: this.posture, speedMps: horizSpeed });
    } else if (!isNowMoving && this.wasMoving) {
      this.wasMoving = false;
      this.eventBus.emit('movement_stopped', { posture: this.posture });
    }

    // Distance-synced footsteps & water splash particles via GameEventBus
    if (this.isGrounded && horizSpeed > 0.35) {
      this.footstepAccum += horizSpeed * simDt;
      const stepStride = sprinting ? 2.2 : 1.7;
      if (this.footstepAccum >= stepStride) {
        this.footstepAccum = 0;
        const surf = surfaceTypeAt(this.playerPos.x, this.playerPos.z);
        this.eventBus.emit('footstep', {
          surface: surf,
          intensity: sprinting ? 0.92 : this.posture === 'crouching' ? 0.4 : 0.65,
          isIndoor: this.activeInteriorsCount > 0,
          position: [this.playerPos.x, this.playerPos.y, this.playerPos.z],
        });
        if (wDepth > 0.12) {
          this.spawnImpactVfx(_v1.set(this.playerPos.x, groundY + wDepth, this.playerPos.z), _v2.set(0, 1, 0), 'water', 1);
        }
      }
      if (this.guidedTourActive && this.guidedStepIndex === 1) this.guidedStepIndex = 2;
    }

    // Environmental audio updates (indoor/outdoor occlusion, stream/pond proximity, rain & wind)
    this.envAudioTimer += dt;
    if (this.envAudioTimer >= 0.25) {
      this.envAudioTimer = 0;
      const distStream = distanceToStream(this.playerPos.x, this.playerPos.z);
      const waterProx = THREE.MathUtils.clamp(1 - distStream / 24, 0, 1);
      this.eventBus.emit('environment_entered', {
        zone: this.activeInteriorsCount > 0 ? 'indoor' : 'outdoor',
        weather: this.environment.weather,
        waterProximity01: waterProx,
        windSpeed: this.environment.windSpeed,
      });
    }

    // Weapon cooldown, authoritative action state machine, full-auto fire, recoil recovery
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.recoilKick > 0) this.recoilKick = THREE.MathUtils.damp(this.recoilKick, 0, 16, dt);
    if (this.cameraTrauma > 0) this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.9);
    if (this.interactTimer > 0) this.interactTimer = Math.max(0, this.interactTimer - dt);
    if (this.fpMuzzleFlash.visible && this.fireCooldown < 0.04) this.fpMuzzleFlash.visible = false;

    const actionPose = this.weaponActions.update(dt);
    this.reloading = this.weaponActions.isReloading();

    // Synchronize 1P & 3P weapon bolt/slide cycling, magazine detach/insert & M240B hinged feed cover!
    if (this.fpWeapon) {
      this.fpWeapon.setBoltCycle(actionPose.boltCycle01);
      this.fpWeapon.setMagDrop(actionPose.magDrop01);
      this.fpWeapon.setFeedCoverOpen?.(actionPose.feedCoverOpen01);
    }
    if (this.activeThirdPersonWeapon) {
      this.activeThirdPersonWeapon.setBoltCycle(actionPose.boltCycle01);
      this.activeThirdPersonWeapon.setMagDrop(actionPose.magDrop01);
      this.activeThirdPersonWeapon.setFeedCoverOpen?.(actionPose.feedCoverOpen01);
    }

    if (this.fireHeld && this.fireCooldown <= 0 && this.weaponActions.canFire()) {
      const def = getWeaponById(this.getActiveWeaponId());
      if (def.fireModes.includes('auto')) {
        this.tryFireWeapon();
      }
    }

    // Update Cam Jones 3rd-person skeletal rig, 2-bone left-arm IK & reload choreography
    const turnRate = dt > 0.001 ? (this.playerYaw - this.prevPlayerYaw) / dt : 0;
    this.prevPlayerYaw = this.playerYaw;

    this.camCharacter.setThirdPersonVisible(this.perspective === 'third_person');
    this.camCharacter.root.position.copy(this.playerPos);
    this.camCharacter.root.rotation.y = this.playerYaw;
    this.camContactShadow.visible = this.perspective === 'third_person' && this.posture !== 'swimming';
    this.camContactShadow.position.set(this.playerPos.x, groundY + 0.025, this.playerPos.z);

    const activeWeaponDef = getWeaponById(this.getActiveWeaponId());
    let animPreset: CharacterAnimPreset | undefined;
    if (this.posture === 'swimming') animPreset = 'swim';
    else if (this.posture === 'prone') {
      animPreset = activeWeaponDef.category === 'precision' && this.aiming ? 'sniper_prone' : 'prone';
    } else if (this.posture === 'kneeling') {
      animPreset = activeWeaponDef.category === 'precision' && this.aiming ? 'sniper_kneel' : 'kneel';
    } else if (this.posture === 'crouching') animPreset = 'crouch';
    else if (activeWeaponDef.category === 'precision' && this.aiming && horizSpeed < 0.35) {
      animPreset = 'sniper_stand';
    }

    this.camCharacter.update(dt, {
      preset: animPreset,
      moveSpeed: horizSpeed,
      strafeSpeed: moveRight,
      isGrounded: this.isGrounded,
      isAiming: this.aiming,
      waterDepth: wDepth,
      recoilKick: Math.max(this.recoilKick, actionPose.recoilImpulse01),
      interactTimer: this.interactTimer,
      weatherRain: this.environment.weather === 'rain',
      weaponId: activeWeaponDef.id,
      foregripAnchorObj:
        this.perspective === 'third_person'
          ? (this.activeThirdPersonWeapon?.foregripAnchor ?? null)
          : null,
      reloadProgress01: actionPose.reloadProgress01,
      leftHandReloadBlend01: actionPose.leftHandReloadBlend01,
      reloadTilt01: actionPose.reloadTilt01,
      equipOffset01: actionPose.equipOffset01,
      turnRate,
      reloadStyle: actionPose.reloadStyle,
      weaponCategory: activeWeaponDef.category,
      boltCycle01: actionPose.boltCycle01,
    });

    // Camera positioning (First-Person vs Third-Person with smooth damping & wall pull-in)
    const eyeHeight =
      this.posture === 'prone'
        ? 0.42
        : this.posture === 'crouching' || this.posture === 'kneeling'
          ? 1.12
          : this.posture === 'swimming'
            ? 1.02
            : 1.66;

    const shake = this.cameraTrauma * this.cameraTrauma * 0.03;
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;

    // Smoothly damp ADS blend (disables while reloading so sights clear cleanly)
    const targetAds01 = this.aiming && !this.reloading ? 1 : 0;
    this.adsBlend01 = THREE.MathUtils.damp(this.adsBlend01, targetAds01, 18, dt);
    if (this.isSoftwareGl && Math.abs(this.adsBlend01 - targetAds01) < 0.05) {
      this.adsBlend01 = targetAds01;
    }

    const activeSightMeta = this.fpWeapon?.sightMeta;
    const baseFov = sprinting ? 68 : 62;
    const adsTargetFov =
      this.perspective === 'first_person' && activeSightMeta
        ? activeSightMeta.adsFov
        : this.loadout.activeSlot === 'precision'
          ? 32
          : 46;
    const targetFov = THREE.MathUtils.lerp(baseFov, adsTargetFov, this.adsBlend01);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
    this.camera.near = this.perspective === 'first_person' && this.adsBlend01 > 0.3 ? 0.022 : 0.035;
    this.camera.updateProjectionMatrix();

    if (this.perspective === 'first_person') {
      const sightViewingSpec = activeSightMeta
        ? getOpticViewingSpec(activeSightMeta.sightType)
        : null;
      const hideFpForMagnifiedScope = Boolean(
        sightViewingSpec?.isMagnifiedScope &&
          this.adsBlend01 >= sightViewingSpec.fullApertureHandoffBlend
      );
      this.fpRoot.visible = !hideFpForMagnifiedScope;
      const walkBob =
        this.isGrounded && horizSpeed > 0.3
          ? Math.sin(this.elapsed * (sprinting ? 11 : 7.5)) * (0.012 * (1 - this.adsBlend01 * 0.85))
          : 0;
      const swayScale = 1 - this.adsBlend01 * 0.94;
      const idleSwayX = Math.sin(this.elapsed * 1.4) * 0.004 * swayScale;
      const idleSwayY = Math.cos(this.elapsed * 2.0) * 0.0035 * swayScale;
      this.camera.position.set(
        this.playerPos.x + shakeX,
        this.playerPos.y + eyeHeight + walkBob + shakeY,
        this.playerPos.z
      );
      _v1.set(
        this.camera.position.x + Math.sin(this.playerYaw) * Math.cos(this.cameraPitch) * 10,
        this.camera.position.y + Math.sin(this.cameraPitch) * 10,
        this.camera.position.z + Math.cos(this.playerYaw) * Math.cos(this.cameraPitch) * 10
      );
      this.camera.lookAt(_v1);

      // True mathematical 1P ADS optical alignment blended smoothly from hipfire pose
      const isPistol = activeWeaponDef.category === 'handgun';
      const isLmg = activeWeaponDef.category === 'lmg';
      const hipX = isPistol ? 0.135 : isLmg ? 0.235 : 0.215;
      const hipY = isPistol ? -0.105 : isLmg ? -0.215 : -0.195;
      const hipZ = isPistol ? -0.40 : isLmg ? -0.52 : -0.49;

      const adsPos: [number, number, number] = this.fpWeapon
        ? computeAdsFpRootTransform(
            this.fpWeapon.sightAnchor.position,
            this.fpWeapon.sightMeta.eyeReliefM
          ).fpRootPosition
        : [0, isPistol ? -0.068 : -0.115, -0.35];

      const equipFactor = 1 - this.adsBlend01 * 0.92;
      const targetFpX =
        THREE.MathUtils.lerp(hipX, adsPos[0], this.adsBlend01) -
        actionPose.reloadTilt01 * 0.055 +
        idleSwayX;
      const targetFpY =
        THREE.MathUtils.lerp(hipY + walkBob * 0.6, adsPos[1], this.adsBlend01) -
        actionPose.equipOffset01 * 0.24 * equipFactor -
        actionPose.reloadTilt01 * 0.04 +
        idleSwayY;
      const targetFpZ =
        THREE.MathUtils.lerp(hipZ, adsPos[2], this.adsBlend01) +
        this.recoilKick * (0.065 * (1 - this.adsBlend01 * 0.45)) +
        actionPose.reloadTilt01 * 0.04;

      const fpDamp = this.adsBlend01 > 0.5 ? 28 : 18;
      this.fpRoot.position.x = THREE.MathUtils.damp(this.fpRoot.position.x, targetFpX, fpDamp, dt);
      this.fpRoot.position.y = THREE.MathUtils.damp(this.fpRoot.position.y, targetFpY, fpDamp, dt);
      this.fpRoot.position.z = THREE.MathUtils.damp(this.fpRoot.position.z, targetFpZ, fpDamp, dt);
      this.fpRoot.rotation.x =
        this.recoilKick * (0.14 * (1 - this.adsBlend01 * 0.45)) +
        actionPose.reloadTilt01 * 0.22 -
        actionPose.equipOffset01 * 0.55 * equipFactor;
      this.fpRoot.rotation.z = actionPose.reloadTilt01 * 0.42;

      // Update articulated anchor-bound 1P gloved hands & forearms (per-weapon magAnchor + action points!)
      this.fpHandRig.update({
        weapon: this.fpWeapon,
        category: activeWeaponDef.category,
        weaponId: activeWeaponDef.id,
        reloadStyle: actionPose.reloadStyle,
        reloadProgress01: actionPose.reloadProgress01,
        leftHandReloadBlend01: actionPose.leftHandReloadBlend01,
        boltCycle01: actionPose.boltCycle01,
        isAiming: this.aiming,
        magDrop01: actionPose.magDrop01,
        feedCoverOpen01: actionPose.feedCoverOpen01,
      });

      if (this.fpWeapon) {
        _v2.copy(this.fpWeapon.muzzleTip.position)
          .applyQuaternion(this.fpWeapon.root.quaternion)
          .add(this.fpWeapon.root.position);
        this.fpMuzzleFlash.position.copy(_v2);
      } else {
        this.fpMuzzleFlash.position.set(0, 0.04, -0.52);
      }
    } else {
      this.fpRoot.visible = false;
      // Third-person over-the-right-shoulder tactical camera
      const shoulderDist = this.aiming ? 1.85 : 3.35;
      const shoulderRight = this.aiming ? 0.56 : 0.45;
      const anchorX = this.playerPos.x - Math.cos(this.playerYaw) * shoulderRight;
      const anchorY = this.playerPos.y + eyeHeight + 0.08;
      const anchorZ = this.playerPos.z + Math.sin(this.playerYaw) * shoulderRight;

      const desiredX = anchorX - Math.sin(this.playerYaw) * Math.cos(this.cameraPitch) * shoulderDist;
      const desiredY = Math.max(
        groundHeightAt(anchorX, anchorZ) + 0.35,
        anchorY - Math.sin(this.cameraPitch) * shoulderDist + 0.22
      );
      const desiredZ = anchorZ - Math.cos(this.playerYaw) * Math.cos(this.cameraPitch) * shoulderDist;

      // Wall pull-in raycast so camera never clips behind walls
      _v1.set(anchorX, anchorY, anchorZ);
      _v2.set(desiredX - anchorX, desiredY - anchorY, desiredZ - anchorZ);
      const maxD = _v2.length();
      let clampedDist = maxD;
      if (maxD > 0.1) {
        _v2.divideScalar(maxD);
        this.raycaster.set(_v1, _v2);
        this.raycaster.far = maxD;
        const hits = this.raycaster.intersectObjects(this.world.shootables, false);
        if (hits.length > 0 && hits[0].distance < maxD) {
          clampedDist = Math.max(0.75, hits[0].distance - 0.25);
        }
      }

      const finalX = anchorX + _v2.x * clampedDist + shakeX;
      const finalY = anchorY + _v2.y * clampedDist + shakeY;
      const finalZ = anchorZ + _v2.z * clampedDist;

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, finalX, 14, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, finalY, 14, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, finalZ, 14, dt);

      _v3.set(
        anchorX + Math.sin(this.playerYaw) * Math.cos(this.cameraPitch) * 18,
        anchorY + Math.sin(this.cameraPitch) * 18,
        anchorZ + Math.cos(this.playerYaw) * Math.cos(this.cameraPitch) * 18
      );
      this.camera.lookAt(_v3);
    }

    // Update projectiles, particles, world & operation objectives
    this.updateProjectiles(simDt);
    this.updateParticles(dt);
    this.updateRain(dt, this.playerPos);
    this.activeInteriorsCount = this.world.update(
      dt,
      this.elapsed,
      this.playerPos,
      this.graphics.interiorStreaming,
      this.graphics.viewDistance
    );

    if (this.operation.active && !this.operation.completed) {
      this.updateOperationProgress(dt);
    }
  }

  private updateProjectiles(dt: number): void {
    let tracerIdx = 0;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      stepProjectile(p, dt, this.environment);
      if (!p.active) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Segment raycast from prevPos -> pos against world shootables
      _v1.set(p.prevPos.x, p.prevPos.y, p.prevPos.z);
      _v2.set(p.pos.x - p.prevPos.x, p.pos.y - p.prevPos.y, p.pos.z - p.prevPos.z);
      const segLen = _v2.length();
      if (segLen > 0.001) {
        _v2.divideScalar(segLen);
        this.raycaster.set(_v1, _v2);
        this.raycaster.far = segLen;
        const hits = this.raycaster.intersectObjects(this.world.shootables, true);
        if (hits.length > 0) {
          const hit = hits[0];
          const target = this.world.targetsByUuid.get(hit.object.uuid);
          const surfaceMat: SurfaceMaterialType =
            target?.id === 'terrain_ground'
              ? surfaceTypeAt(hit.point.x, hit.point.z)
              : (target?.material ?? 'concrete');

          const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : _v3.set(0, 1, 0);
          const distM = Math.hypot(hit.point.x - p.origin.x, hit.point.y - p.origin.y, hit.point.z - p.origin.z);
          this.spawnImpactVfx(hit.point, n, surfaceMat, distM);

          if (target) {
            target.hitCount++;
            if (target.isRangeTarget) {
              target.hitAnim = 1.0;
              this.hitstopTimer = 0.028;
              if (this.operation.active && !this.rangeHitSet.has(target.id)) {
                this.rangeHitSet.add(target.id);
                this.operation.targetsHit = this.rangeHitSet.size;
                soundEngine.playObjectiveComplete();
              }
            }
            if (target.isMaterialLabPanel && this.operation.active) {
              if (!this.operation.materialsTested.includes(target.material)) {
                this.operation.materialsTested.push(target.material);
              }
            }
          }

          p.active = false;
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Render active tracer streak
      if (tracerIdx < 32) {
        _v1.set(p.pos.x, p.pos.y, p.pos.z);
        _v2.set(p.vel.x, p.vel.y, p.vel.z).normalize();
        _quat.setFromUnitVectors(_v3.set(0, 0, 1), _v2);
        _scale.set(1, 1, 1);
        _mat4.compose(_v1, _quat, _scale);
        this.tracerMesh.setMatrixAt(tracerIdx++, _mat4);
      }
    }

    // Clear unused tracer slots
    _mat4.makeScale(0, 0, 0);
    for (let i = tracerIdx; i < 32; i++) {
      this.tracerMesh.setMatrixAt(i, _mat4);
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyActive = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vel.y -= 11.5 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const s = p.size * (1 - p.life / p.maxLife);
      _quat.identity();
      _scale.set(s, s, s);
      _mat4.compose(p.pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyActive) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateRain(dt: number, anchor: THREE.Vector3): void {
    if (!this.rainMesh.visible) return;
    const windRad = (this.environment.windDirectionDeg * Math.PI) / 180;
    const wx = Math.cos(windRad) * this.environment.windSpeed * 0.45;
    const wz = Math.sin(windRad) * this.environment.windSpeed * 0.45;
    _quat.identity();
    _scale.set(1, 1, 1);

    for (let i = 0; i < this.rainCount; i++) {
      const ix = i * 3;
      this.rainPositions[ix] += wx * dt;
      this.rainPositions[ix + 1] -= 22 * dt;
      this.rainPositions[ix + 2] += wz * dt;

      if (this.rainPositions[ix + 1] < 0) {
        this.rainPositions[ix] = (Math.random() - 0.5) * 32;
        this.rainPositions[ix + 1] = 14 + Math.random() * 6;
        this.rainPositions[ix + 2] = (Math.random() - 0.5) * 32;
      }
      _v1.set(
        anchor.x + this.rainPositions[ix],
        anchor.y + this.rainPositions[ix + 1] - 2,
        anchor.z + this.rainPositions[ix + 2]
      );
      _mat4.compose(_v1, _quat, _scale);
      this.rainMesh.setMatrixAt(i, _mat4);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  private updateOperationProgress(dt: number): void {
    this.operation.elapsedSec += dt;

    // 1. Stream crossing check
    if (!this.operation.crossedStream) {
      const dStream = distanceToStream(this.playerPos.x, this.playerPos.z);
      if (dStream < 4.2 && waterDepthAt(this.playerPos.x, this.playerPos.z) > 0.12) {
        this.operation.crossedStream = true;
        soundEngine.playObjectiveComplete();
      }
    }

    // 4. Overlook check
    if (!this.operation.reachedOverlook) {
      if (Math.hypot(this.playerPos.x - 48, this.playerPos.z - 36) < 6.2) {
        this.operation.reachedOverlook = true;
        soundEngine.playObjectiveComplete();
      }
    }

    const objs = this.operation.objectives;
    objs[0].progress = this.operation.crossedStream ? 1 : 0;
    objs[0].completed = this.operation.crossedStream;

    objs[1].progress = Math.min(3, this.operation.materialsTested.length);
    objs[1].completed = objs[1].progress >= 3;

    objs[2].progress = Math.min(6, this.operation.targetsHit);
    objs[2].completed = objs[2].progress >= 6;

    objs[3].progress = this.operation.reachedOverlook ? 1 : 0;
    objs[3].completed = this.operation.reachedOverlook;

    if (objs.every((o) => o.completed)) {
      this.operation.completed = true;
      this.operation.active = false;
      this.callbacks.onOperationComplete({
        ...this.operation,
        objectives: objs.map((o) => ({ ...o })),
      });
    }
  }

  private emitHudSnapshot(): void {
    const cfg = this.getActiveWeaponConfig();
    const def = getWeaponById(cfg.weaponId);
    const metrics = computeWeaponMetrics(cfg);
    const near = this.findNearestInteractable();
    const heading = ((((this.playerYaw * 180) / Math.PI) % 360) + 360) % 360;

    this.callbacks.onHudUpdate({
      zoneName: zoneNameAt(this.playerPos.x, this.playerPos.z),
      surfaceType: surfaceTypeAt(this.playerPos.x, this.playerPos.z),
      posture: this.posture,
      perspective: this.perspective,
      speedMps: Math.hypot(this.playerVel.x, this.playerVel.z),
      inWaterDepth: waterDepthAt(this.playerPos.x, this.playerPos.z),
      weaponName: def.name,
      caliberLabel: def.caliberLabel,
      ammoInMag: this.ammoInMag,
      magCapacity: metrics.effectiveMagCapacity,
      reloading: this.reloading,
      aiming: this.aiming,
      adsBlend01: Math.round(this.adsBlend01 * 100) / 100,
      activeSlot: this.loadout.activeSlot,
      activeSight: this.fpWeapon?.sightMeta,
      headingDeg: Math.round(heading),
      interactPrompt: near?.interactLabel ?? null,
      interactTargetId: near?.id ?? null,
      lastImpactMaterial: this.lastImpactMaterial,
      lastImpactDistanceM: this.lastImpactDistanceM,
      operation: {
        ...this.operation,
        objectives: this.operation.objectives.map((o) => ({ ...o })),
      },
      guidedStepIndex: this.guidedStepIndex,
      guidedTourActive: this.guidedTourActive,
      playerX: Math.round(this.playerPos.x),
      playerY: Math.round(this.playerPos.y * 10) / 10,
      playerZ: Math.round(this.playerPos.z),
    });
  }

  private emitPerfMetrics(): void {
    const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const heapMb = perfMem ? Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null;
    this.callbacks.onPerfUpdate({
      fps: Math.round(this.smoothedFps),
      frameTimeMs: Math.round(this.smoothedFrameMs * 10) / 10,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      heapMb,
      bootLoadMs: this.bootLoadMs,
      resolutionScale: Math.round(this.effectiveResScale * 100) / 100,
      isSoftwareGl: this.isSoftwareGl,
      activeInteriors: this.activeInteriorsCount,
      weatherActive: this.environment.weather,
      waterMode: 'Stream + Pond',
      lodTier: this.graphics.preset.toUpperCase(),
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('touchstart', this.onTouchStart);
    dom.removeEventListener('touchmove', this.onTouchMove);
    dom.removeEventListener('touchend', this.onTouchEnd);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    soundEngine.detachEventBus();
    this.eventBus.clear();
    this.activeThirdPersonWeapon?.dispose();
    this.fpWeapon?.dispose();
    this.fpHandRig.dispose();
    this.gunsmithWeapon?.dispose();
    this.workshopMuzzleFlash.geometry.dispose();
    (this.workshopMuzzleFlash.material as THREE.Material).dispose();
    this.camCharacter.dispose();
    this.world.dispose();
    this.matLib.dispose();
    this.studioEnvironment.dispose();
    this.outdoorEnvironment.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
