import * as THREE from "three";
import { soundEngine } from "@/audio/soundEngine";
import type { GamePhase, HudSnapshot, RunSummary } from "@/game/types";
import type { KingDoctrineId } from "@/lib/types";
import {
  attachWebGLContextRecovery,
  FixedTimestepAccumulator,
} from "../core/fsm";
import {
  getEffectiveDpr,
  loadGameSettings,
  type GameSettings,
} from "../core/settings";
import { computeDdaMultiplier, loadDdaHistory } from "../core/balance";
import {
  getKingRouteForLevel,
  type KingRouteProfile,
  type RouteWaypoint,
} from "../core/routes";
import { ParticleSystem3D } from "./particles3d";
import {
  AmbientAtmosphere3D,
  applyProceduralHDRI,
  createContactShadow,
  createProceduralPBRSurface,
  createReflectiveWater,
  createSSSMaterial,
  createVolumetricBeam,
  type PBRSurfaceMaps,
  type SkyPreset,
} from "./pbrPipeline";
import { drawBadgeCanvas } from "./textures";

export interface KingDefenseConfig {
  levelNumber: number;
  startingGold: number;
  castleBonusHp: number;
  towerPower: number;
  heroLevel: number;
  incomeMultiplier: number;
  doctrine: KingDoctrineId;
  unitBodyColor: string;
  unitHeadColor: string;
}

export interface King3DCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunComplete: (summary: RunSummary) => void;
}

type EnemyKind = "balloon" | "raider" | "armored" | "boss";
type TowerKind = "ballista" | "frost" | "mortar";

interface DefenseEnemy {
  id: number;
  kind: EnemyKind;
  x: number;
  z: number;
  speed: number;
  hp: number;
  maxHp: number;
  damageToCastle: number;
  coinDrop: number;
  scoreValue: number;
  radius: number;
  bobPhase: number;
  hitFlash: number;
  slowTimer: number;
  group: THREE.Group;
  hpFill: THREE.Mesh;
  frostAura: THREE.Mesh;
  waypoints: RouteWaypoint[];
  waypointIndex: number;
  groundY: number;
  propellers?: THREE.Mesh[];
  legs?: THREE.Mesh[];
}

interface BuildPad {
  id: number;
  kind: TowerKind;
  x: number;
  z: number;
  level: number; // 0 = unbuilt, 1..3
  maxLevel: number;
  baseCost: number;
  buildProgress: number;
  fireCooldown: number;
  padMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  towerGroup: THREE.Group;
  turretHead: THREE.Group;
  badgeSprite: THREE.Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeTex: THREE.CanvasTexture;
}

interface Projectile3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  damage: number;
  splashRadius: number;
  kind: "arrow" | "frost" | "flame" | "mortar";
  life: number;
  mesh: THREE.Mesh;
}

interface DroppedCoin {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  value: number;
  age: number;
  mesh: THREE.Mesh;
}

const PLATEAU_MIN_X = -6.0;
const PLATEAU_MAX_X = 1.25;
const PLATEAU_MIN_Z = -9.5;
const PLATEAU_MAX_Z = 9.2;
const LANE_X = 4.65;
const LANE_START_Z = -16.8;
const CASTLE_Z = 10.6;

function drawDashedPadCanvas(
  canvas: HTMLCanvasElement,
  costText: string,
  kindLabel: string,
  affordable: boolean,
  built: boolean,
  kind: TowerKind
): void {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);

  const tint =
    kind === "frost"
      ? "rgba(56, 189, 248, 0.30)"
      : kind === "mortar"
      ? "rgba(249, 115, 22, 0.30)"
      : "rgba(250, 204, 21, 0.28)";

  ctx.fillStyle = built
    ? "rgba(15, 23, 42, 0.32)"
    : affordable
    ? tint
    : "rgba(15, 23, 42, 0.5)";
  ctx.beginPath();
  ctx.roundRect(16, 16, 224, 224, 28);
  ctx.fill();

  ctx.strokeStyle = affordable
    ? kind === "frost"
      ? "#7dd3fc"
      : kind === "mortar"
      ? "#fdba74"
      : "#fef08a"
    : "#e2e8f0";
  ctx.lineWidth = 12;
  ctx.setLineDash([28, 18]);
  ctx.beginPath();
  ctx.roundRect(22, 22, 212, 212, 26);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!built) {
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "900 26px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(kindLabel, 128, 56);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 68px system-ui, -apple-system, sans-serif";
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 8;
    ctx.fillText(costText, 128, 122);

    ctx.shadowBlur = 0;
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(128, 190, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#b45309";
    ctx.stroke();

    ctx.fillStyle = "#92400e";
    ctx.font = "900 24px system-ui, sans-serif";
    ctx.fillText("★", 128, 192);
  }
}

export class King3DEngine {
  private canvas: HTMLCanvasElement;
  private config: KingDefenseConfig;
  private callbacks: King3DCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;
  private padRangePreview!: THREE.Mesh;
  private particles: ParticleSystem3D;
  private atmosphere!: AmbientAtmosphere3D;
  private pbrMaps: PBRSurfaceMaps[] = [];
  private reflectiveRiver!: { mesh: THREE.Mesh; update: (dt: number) => void; dispose: () => void };
  private volumetricBeams: THREE.Mesh[] = [];
  private paused = false;
  private timestep = new FixedTimestepAccumulator();
  private dragSensitivity = 1.0;
  private cleanupContextRecovery: (() => void) | null = null;

  private width = 390;
  private height = 740;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private hudEmitTimer = 0;
  private hoofDustTimer = 0;
  private coinPopupAccum = 0;
  private coinPopupTimer = 0;

  private phase: GamePhase = "ready";
  private runGold = 50;
  private totalGoldCollected = 0;
  private score = 0;
  private ultiCharge = 35;
  private hitVignetteTimer = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;

  // Castle HP & Wave State
  private castleMaxHp = 120;
  private castleHp = 120;
  private castleBadge!: {
    sprite: THREE.Sprite;
    canvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
  };
  private totalWaves = 3;
  private currentWave = 1;
  private waveQueue: EnemyKind[] = [];
  private spawnTimer = 0;
  private waveBreakTimer = 0;
  private totalEnemiesInLevel = 1;
  private enemiesDefeated = 0;

  // Mounted King Hero
  private kingGroup: THREE.Group;
  private kingHorseLegs: THREE.Mesh[] = [];
  private kingCape!: THREE.Mesh;
  private kingRangeRing!: THREE.Mesh;
  private kingBow!: THREE.Mesh;
  private kingX = -1.8;
  private kingZ = 1.2;
  private kingFacing = Math.PI * 0.5;
  private kingFireCooldown = 0;
  private kingBowRecoil = 0;

  // Dynamic Entities & Scenery Animators
  private pads: BuildPad[] = [];
  private enemies: DefenseEnemy[] = [];
  private projectiles: Projectile3D[] = [];
  private coins: DroppedCoin[] = [];
  private torches: THREE.Mesh[] = [];
  private flags: THREE.Mesh[] = [];
  private nextEnemyId = 1;
  private route: KingRouteProfile = getKingRouteForLevel(1);
  private routeVisualGroup = new THREE.Group();
  private spawnCounter = 0;

  // Shared Geometries & Materials
  private arrowGeom = new THREE.BoxGeometry(0.11, 0.11, 0.95);
  private frostGeom = new THREE.OctahedronGeometry(0.24, 0);
  private mortarGeom = new THREE.SphereGeometry(0.38, 10, 8);
  private arrowBlueMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  private arrowFrostMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
  private arrowFlameMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
  private mortarMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.9,
  });
  private coinGeom = new THREE.CylinderGeometry(0.32, 0.32, 0.1, 14);
  private coinMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    metalness: 0.68,
    roughness: 0.22,
  });

  // Input (Virtual Joystick Drag + WASD/Arrows)
  private dragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private joyX = 0;
  private joyZ = 0;
  private activeTouchId: number | null = null;
  private keys = { up: false, down: false, left: false, right: false };
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    config: KingDefenseConfig,
    callbacks: King3DCallbacks
  ) {
    this.canvas = canvas;
    this.config = config;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x4ba858);
    this.scene.fog = new THREE.Fog(0x4ba858, 38, 72);

    this.camera = new THREE.PerspectiveCamera(44, 9 / 16, 0.5, 115);
    this.camera.position.set(-2.2, 23.5, 17.5);
    this.camera.lookAt(0.4, 0, 1.0);

    // Rich sunlit daylight + warm bounce
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x1e5631, 1.1);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.42);
    sun.position.set(-14, 28, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.04;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 68;
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    this.scene.add(sun);
    this.sunLight = sun;

    applyProceduralHDRI(this.renderer, this.scene, "emerald_day");
    this.atmosphere = new AmbientAtmosphere3D(this.scene, 85, 22, 32, 13, 0xfef3c7);

    const rangePreview = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
      })
    );
    rangePreview.rotation.x = -Math.PI / 2;
    rangePreview.position.y = 0.14;
    rangePreview.visible = false;
    this.scene.add(rangePreview);
    this.padRangePreview = rangePreview;

    const campGlow = new THREE.PointLight(0xf97316, 1.4, 10);
    campGlow.position.set(-4.6, 1.8, -4.4);
    this.scene.add(campGlow);

    this.particles = new ParticleSystem3D(this.scene);

    this.buildEnvironment();
    this.scene.add(this.routeVisualGroup);
    this.kingGroup = this.buildMountedKing();
    this.scene.add(this.kingGroup);

    this.handleResize();
    this.bindEvents();
    this.resetForConfig(config);
  }

  private buildEnvironment(): void {
    // 1-3. Procedural Noise + Sobel Normal Map + Roughness Map Meadow Plateau
    const meadowPbr = createProceduralPBRSurface("meadow", 4, 8);
    this.pbrMaps.push(meadowPbr);
    const grassMat = new THREE.MeshStandardMaterial({
      map: meadowPbr.map,
      normalMap: meadowPbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: meadowPbr.roughnessMap,
      roughness: 0.92,
      metalness: 0.04,
    });
    const plateau = new THREE.Mesh(new THREE.BoxGeometry(16, 2.2, 34), grassMat);
    plateau.position.set(-5.8, -1.1, 0);
    plateau.receiveShadow = true;
    this.scene.add(plateau);

    // 2. Curved Sandy Dirt Path on the Plateau
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xe8d7ad, roughness: 0.94 });
    const pathCurvePoints = [
      { x: -4.2, z: -4.5, rx: 4.8, rz: 2.3, rot: -0.2 },
      { x: -1.1, z: -6.2, rx: 4.4, rz: 2.2, rot: 0.15 },
      { x: 1.0, z: -3.2, rx: 2.2, rz: 4.8, rot: -0.1 },
      { x: -2.2, z: 4.0, rx: 3.4, rz: 2.4, rot: 0.35 },
    ];
    for (const seg of pathCurvePoints) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.08, 22), pathMat);
      m.scale.set(seg.rx, 1, seg.rz);
      m.position.set(seg.x, 0.03, seg.z);
      m.rotation.y = seg.rot;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // 3. Crenelated Stone Fortress Cliff Retaining Wall along x = 2.15
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const stoneTrimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72 });
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.4, 34), cliffMat);
    cliff.position.set(2.15, -0.95, 0);
    cliff.receiveShadow = true;
    cliff.castShadow = true;
    this.scene.add(cliff);

    const cliffLip = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.28, 34), stoneTrimMat);
    cliffLip.position.set(2.12, 0.22, 0);
    this.scene.add(cliffLip);

    for (let z = -11; z <= 9; z += 2.2) {
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.95), stoneTrimMat);
      merlon.position.set(2.38, 0.52, z);
      merlon.castShadow = true;
      this.scene.add(merlon);
    }

    // 4. Textured Lower Siege Road with Normal + Roughness Cart Tracks
    const roadPbr = createProceduralPBRSurface("cobble", 1.5, 7);
    this.pbrMaps.push(roadPbr);
    const laneFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 36),
      new THREE.MeshStandardMaterial({
        map: roadPbr.map,
        normalMap: roadPbr.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: roadPbr.roughnessMap,
        roughness: 0.88,
      })
    );
    laneFloor.rotation.x = -Math.PI / 2;
    laneFloor.position.set(5.4, -1.65, 0);
    laneFloor.receiveShadow = true;
    this.scene.add(laneFloor);

    // Layer 7: Mirror-Reflective Royal Moat River flanking the canyon!
    this.reflectiveRiver = createReflectiveWater(5.8, 38, 0x38bdf8);
    this.reflectiveRiver.mesh.position.set(11.3, -1.52, 0);
    this.scene.add(this.reflectiveRiver.mesh);

    // Layer 10: Volumetric Sunbeams / God-Rays streaming across plateau & castle
    const beamCoords: [number, number, number][] = [
      [-2.5, 7.5, -4.5],
      [1.8, 8.0, 2.5],
      [4.5, 7.2, 8.8],
    ];
    for (const [bx, by, bz] of beamCoords) {
      const beam = createVolumetricBeam(0xfef3c7, 0.7, 3.2, 16, 0.13);
      beam.position.set(bx, by, bz);
      beam.rotation.z = -0.32;
      beam.rotation.x = 0.14;
      this.scene.add(beam);
      this.volumetricBeams.push(beam);
    }

    // 5. Medieval Royal Command Tent & Camp on Left Plateau
    const tentGroup = new THREE.Group();
    const tentRoofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.55 });
    const tentWallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.65, roughness: 0.25 });

    const tentBase = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 1.2, 8), tentWallMat);
    tentBase.position.y = 0.6;
    tentBase.castShadow = true;
    tentGroup.add(tentBase);

    const tentCone = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.35, 8), tentRoofMat);
    tentCone.position.y = 1.85;
    tentCone.castShadow = true;
    tentGroup.add(tentCone);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), goldMat);
    finial.position.y = 2.6;
    tentGroup.add(finial);

    // Supply crates next to tent
    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.65), woodMat);
    crate1.position.set(1.5, 0.28, 0.7);
    crate1.castShadow = true;
    tentGroup.add(crate1);

    tentGroup.position.set(-4.8, 0, -7.2);
    this.scene.add(tentGroup);

    // 6. Stylized Low-Poly Pine Trees & Boulders
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e6b3a, roughness: 0.85 });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x2f854f, roughness: 0.82 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });

    const treeSpots: [number, number, number][] = [
      [-5.9, -10.8, 1.2],
      [-3.4, -11.4, 1.0],
      [-0.6, -11.2, 1.1],
      [-6.5, -3.5, 1.05],
      [-6.8, 1.2, 1.15],
      [-6.4, 6.8, 1.05],
      [-4.2, 10.2, 0.95],
      [9.0, -9.2, 1.15],
      [9.2, -2.5, 1.05],
      [9.1, 4.5, 1.2],
    ];
    for (const [tx, tz, sc] of treeSpots) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.95, 7), woodMat);
      trunk.position.y = 0.48;
      tree.add(trunk);
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.75, 7), leafDarkMat);
      cone1.position.y = 1.5;
      cone1.castShadow = true;
      tree.add(cone1);
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.35, 7), leafLightMat);
      cone2.position.y = 2.4;
      cone2.castShadow = true;
      tree.add(cone2);
      const ao = createContactShadow(1.15, 0.72);
      ao.position.y = 0.04;
      tree.add(ao);
      tree.position.set(tx, 0, tz);
      tree.scale.setScalar(sc);
      this.scene.add(tree);
    }

    const rockSpots: [number, number, number][] = [
      [-4.6, -9.8, 0.85],
      [-2.1, -10.4, 0.7],
      [-5.7, -1.8, 0.8],
      [-5.6, 8.8, 0.85],
    ];
    for (const [rx, rz, sc] of rockSpots) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), rockMat);
      rock.position.set(rx, 0.32 * sc, rz);
      rock.scale.set(sc * 1.25, sc * 0.72, sc);
      rock.rotation.set(0.3, rx, 0.2);
      rock.castShadow = true;
      this.scene.add(rock);
    }

    // Wooden Torches with flickering flames
    const torchSpots: [number, number][] = [
      [-4.6, -4.5],
      [1.35, -7.2],
      [1.35, 8.5],
    ];
    for (const [tx, tz] of torchSpots) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 1.45, 6), woodMat);
      pole.position.set(tx, 0.72, tz);
      this.scene.add(pole);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 0.52, 7),
        new THREE.MeshBasicMaterial({ color: 0xf97316 })
      );
      flame.position.set(tx, 1.62, tz);
      this.scene.add(flame);
      this.torches.push(flame);
    }

    // 7. Detailed 3D Royal Castle Gate at the bottom of the Siege Lane
    const castle = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xdbe4f0, roughness: 0.72 });
    const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const blueRoofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
    });

    const wall = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.0, 1.6), stoneMat);
    wall.position.y = 1.5;
    wall.castShadow = true;
    castle.add(wall);

    // Wall battlements
    for (let bx = -1.6; bx <= 1.6; bx += 0.8) {
      const batt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.45, 0.5), stoneMat);
      batt.position.set(bx, 3.22, -0.55);
      castle.add(batt);
    }

    // Wooden gate with iron portcullis bars
    const gate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 1.68), woodMat);
    gate.position.y = 1.1;
    castle.add(gate);
    for (let gx = -0.75; gx <= 0.75; gx += 0.375) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 1.74), darkStoneMat);
      bar.position.set(gx, 1.1, 0);
      castle.add(bar);
    }

    // Twin Castle Towers + Animated Royal Pennant Flags
    for (const side of [-2.5, 2.5]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 4.1, 12), stoneMat);
      tower.position.set(side, 2.05, 0);
      tower.castShadow = true;
      castle.add(tower);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.18, 1.65, 12), blueRoofMat);
      roof.position.set(side, 4.88, 0);
      castle.add(roof);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.24, 12), goldMat);
      band.position.set(side, 3.7, 0);
      castle.add(band);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 6), goldMat);
      mast.position.set(side, 6.0, 0);
      castle.add(mast);

      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.42), flagMat);
      flag.position.set(side + 0.42, 6.22, 0);
      castle.add(flag);
      this.flags.push(flag);
    }

    castle.position.set(LANE_X, -1.65, CASTLE_Z);
    this.scene.add(castle);

    // Castle HP Floating Badge
    const cCanvas = document.createElement("canvas");
    cCanvas.width = 256;
    cCanvas.height = 80;
    const cTex = new THREE.CanvasTexture(cCanvas);
    cTex.colorSpace = THREE.SRGBColorSpace;
    const cSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: cTex, transparent: true }));
    cSprite.position.set(LANE_X, 4.3, CASTLE_Z);
    cSprite.scale.set(3.5, 1.1, 1);
    this.scene.add(cSprite);
    this.castleBadge = { sprite: cSprite, canvas: cCanvas, texture: cTex };
  }

  private buildMountedKing(): THREE.Group {
    const group = new THREE.Group();

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.98, 1.18, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.07;
    group.add(ring);
    this.kingRangeRing = ring;

    const horseMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const maneMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.75 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.75,
      roughness: 0.22,
    });
    const capeColor =
      this.config.doctrine === "dragon"
        ? 0xdc2626
        : this.config.doctrine === "frost"
        ? 0x06b6d4
        : 0x2563eb;
    const capeMat = new THREE.MeshStandardMaterial({ color: capeColor, roughness: 0.45 });
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.6,
    });

    const horseBody = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.64, 1.4), horseMat);
    horseBody.position.y = 0.8;
    horseBody.castShadow = true;
    group.add(horseBody);

    // Golden barding blanket
    const barding = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.36, 0.82), capeMat);
    barding.position.set(0, 0.84, -0.05);
    group.add(barding);

    const horseNeck = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.68, 0.44), horseMat);
    horseNeck.position.set(0, 1.2, 0.6);
    horseNeck.rotation.x = 0.35;
    group.add(horseNeck);

    const horseHead = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.6), goldMat);
    horseHead.position.set(0, 1.44, 0.88);
    group.add(horseHead);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.22), maneMat);
    tail.position.set(0, 0.74, -0.78);
    tail.rotation.x = 0.35;
    group.add(tail);

    this.kingHorseLegs = [];
    const legOffsets: [number, number][] = [
      [-0.24, 0.48],
      [0.24, 0.48],
      [-0.24, -0.48],
      [0.24, -0.48],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.58, 0.18), horseMat);
      leg.position.set(lx, 0.32, lz);
      group.add(leg);
      this.kingHorseLegs.push(leg);
    }

    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.15, 0.6), goldMat);
    saddle.position.set(0, 1.15, -0.02);
    group.add(saddle);

    const kingTorso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.66, 0.46), armorMat);
    kingTorso.position.set(0, 1.52, -0.05);
    kingTorso.castShadow = true;
    group.add(kingTorso);

    // Golden shoulder pauldrons
    for (const sx of [-0.34, 0.34]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), goldMat);
      pauldron.position.set(sx, 1.72, -0.04);
      group.add(pauldron);
    }

    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.1), capeMat);
    cape.position.set(0, 1.4, -0.38);
    cape.rotation.x = 0.34;
    group.add(cape);
    this.kingCape = cape;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.68 })
    );
    head.position.set(0, 2.02, -0.02);
    group.add(head);

    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.23, 0.24, 8), goldMat);
    crownBase.position.set(0, 2.28, -0.02);
    group.add(crownBase);

    const bowColor =
      this.config.doctrine === "dragon"
        ? 0xf97316
        : this.config.doctrine === "frost"
        ? 0x67e8f9
        : 0x38bdf8;
    const bow = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.065, 8, 14, Math.PI),
      new THREE.MeshStandardMaterial({
        color: bowColor,
        emissive: bowColor,
        emissiveIntensity: 0.65,
      })
    );
    bow.position.set(0.4, 1.58, 0.28);
    bow.rotation.y = Math.PI / 2;
    group.add(bow);
    this.kingBow = bow;

    return group;
  }

  private createTowerModel(level: number, kind: TowerKind): { root: THREE.Group; head: THREE.Group } {
    const root = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.84 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.75 });
    const trimColor =
      kind === "frost"
        ? 0x38bdf8
        : level >= 3
        ? 0xfacc15
        : level === 2
        ? 0x38bdf8
        : 0x2563eb;
    const accentMat = new THREE.MeshStandardMaterial({
      color: trimColor,
      metalness: level >= 3 ? 0.68 : 0.3,
      roughness: 0.3,
    });

    const head = new THREE.Group();

    if (kind === "frost") {
      // Crystalline Frost Spire Tower!
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 1.5, 8), stoneMat);
      pedestal.position.y = 0.75;
      pedestal.castShadow = true;
      root.add(pedestal);

      const iceRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.76, 0.08, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0x67e8f9 })
      );
      iceRing.rotation.x = Math.PI / 2;
      iceRing.position.y = 1.55;
      root.add(iceRing);

      head.position.y = 2.25;
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55 + level * 0.08, 0),
        new THREE.MeshStandardMaterial({
          color: 0x7dd3fc,
          emissive: 0x0284c7,
          emissiveIntensity: 0.75,
          roughness: 0.15,
          metalness: 0.3,
        })
      );
      crystal.scale.set(0.85, 1.45, 0.85);
      crystal.castShadow = true;
      head.add(crystal);
      root.add(head);
      return { root, head };
    }

    // 4 Wooden Tower Legs + cross-bracing
    for (const sx of [-0.54, 0.54]) {
      for (const sz of [-0.54, 0.54]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 1.7, 6), woodMat);
        leg.position.set(sx, 0.85, sz);
        leg.castShadow = true;
        root.add(leg);
      }
    }

    const platform = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.22, 1.44), woodMat);
    platform.position.y = 1.72;
    platform.castShadow = true;
    root.add(platform);

    head.position.y = 1.98;

    if (kind === "mortar") {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.48, 1.25, 12),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.28 })
      );
      barrel.rotation.x = Math.PI * 0.32;
      barrel.position.set(0, 0.36, 0.18);
      head.add(barrel);

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 8, 16), accentMat);
      band.rotation.x = Math.PI * 0.32;
      band.position.set(0, 0.56, 0.34);
      head.add(band);
    } else {
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 1.42), woodMat);
      head.add(stock);

      const bowArm = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.16, 0.24), woodMat);
      bowArm.position.set(0, 0.04, 0.44);
      head.add(bowArm);

      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.34, 0.58), accentMat);
      shield.position.set(0, 0.2, 0.12);
      head.add(shield);

      const bolt = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.12, 1.15),
        new THREE.MeshBasicMaterial({ color: level >= 3 ? 0xfb923c : 0xbae6fd })
      );
      bolt.position.set(0, 0.18, 0.48);
      head.add(bolt);

      if (level >= 2) {
        const bolt2 = bolt.clone();
        bolt2.position.x = 0.22;
        bolt.position.x = -0.22;
        head.add(bolt2);
      }
    }

    root.add(head);
    return { root, head };
  }

  private clearDynamicEntities(): void {
    for (const p of this.pads) {
      this.scene.remove(p.padMesh);
      this.scene.remove(p.ringMesh);
      this.scene.remove(p.towerGroup);
      this.scene.remove(p.badgeSprite);
      p.badgeTex.dispose();
    }
    this.pads = [];

    for (const e of this.enemies) this.scene.remove(e.group);
    this.enemies = [];

    for (const a of this.projectiles) this.scene.remove(a.mesh);
    this.projectiles = [];

    for (const c of this.coins) this.scene.remove(c.mesh);
    this.coins = [];
  }

  private buildPadsForLevel(lvl: number): void {
    const costScale = 1 + (lvl - 1) * 0.17;
    const padDefs: { x: number; z: number; baseCost: number; kind: TowerKind }[] = [
      { x: 0.65, z: -2.0, baseCost: Math.round(35 * costScale), kind: "ballista" },
      { x: 0.65, z: 3.0, baseCost: Math.round(55 * costScale), kind: "frost" },
      { x: 0.65, z: -6.8, baseCost: Math.round(70 * costScale), kind: "ballista" },
      { x: -2.35, z: 4.2, baseCost: Math.round(85 * costScale), kind: "mortar" },
      { x: 0.65, z: 7.4, baseCost: Math.round(95 * costScale), kind: "ballista" },
    ];

    padDefs.forEach((def, idx) => {
      const padCanvas = document.createElement("canvas");
      padCanvas.width = 256;
      padCanvas.height = 256;
      const kindLabel =
        def.kind === "frost" ? "BUZ" : def.kind === "mortar" ? "ALEV" : "BALİSTA";
      drawDashedPadCanvas(
        padCanvas,
        String(def.baseCost),
        kindLabel,
        this.runGold >= def.baseCost,
        false,
        def.kind
      );
      const padTex = new THREE.CanvasTexture(padCanvas);
      padTex.colorSpace = THREE.SRGBColorSpace;

      const padMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 2.2),
        new THREE.MeshBasicMaterial({ map: padTex, transparent: true })
      );
      padMesh.rotation.x = -Math.PI / 2;
      padMesh.position.set(def.x, 0.08, def.z);
      this.scene.add(padMesh);

      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.95, 1.24, 28),
        new THREE.MeshBasicMaterial({
          color: def.kind === "frost" ? 0x38bdf8 : 0x34d399,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0,
        })
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.set(def.x, 0.12, def.z);
      this.scene.add(ringMesh);

      const towerGroup = new THREE.Group();
      towerGroup.position.set(def.x, 0, def.z);
      towerGroup.visible = false;
      this.scene.add(towerGroup);

      const bCanvas = document.createElement("canvas");
      bCanvas.width = 256;
      bCanvas.height = 72;
      const bTex = new THREE.CanvasTexture(bCanvas);
      bTex.colorSpace = THREE.SRGBColorSpace;
      const bSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: bTex, transparent: true }));
      bSprite.position.set(def.x, 3.25, def.z);
      bSprite.scale.set(2.45, 0.7, 1);
      bSprite.visible = false;
      this.scene.add(bSprite);

      this.pads.push({
        id: idx + 1,
        kind: def.kind,
        x: def.x,
        z: def.z,
        level: 0,
        maxLevel: 3,
        baseCost: def.baseCost,
        buildProgress: 0,
        fireCooldown: 0,
        padMesh,
        ringMesh,
        towerGroup,
        turretHead: new THREE.Group(),
        badgeSprite: bSprite,
        badgeCanvas: bCanvas,
        badgeTex: bTex,
      });
    });
  }

  private getPadNextCost(pad: BuildPad): number {
    if (pad.level === 0) return pad.baseCost;
    if (pad.level === 1) return Math.round(pad.baseCost * 1.45);
    if (pad.level === 2) return Math.round(pad.baseCost * 2.1);
    return 0;
  }

  private refreshPadVisuals(): void {
    for (const pad of this.pads) {
      const nextCost = this.getPadNextCost(pad);
      const affordable = pad.level < pad.maxLevel && this.runGold >= nextCost;
      const kindLabel =
        pad.kind === "frost" ? "BUZ" : pad.kind === "mortar" ? "ALEV" : "BALİSTA";
      const mat = pad.padMesh.material as THREE.MeshBasicMaterial;
      if (mat.map instanceof THREE.CanvasTexture) {
        const img = mat.map.image as HTMLCanvasElement;
        drawDashedPadCanvas(img, String(nextCost), kindLabel, affordable, pad.level > 0, pad.kind);
        mat.map.needsUpdate = true;
      }

      if (pad.level > 0) {
        pad.badgeSprite.visible = this.phase !== "ready";
        const name =
          pad.kind === "frost" ? "BUZ" : pad.kind === "mortar" ? "ALEV" : "BALİSTA";
        const label =
          pad.level >= pad.maxLevel
            ? `${name} MAKS`
            : `${name} Sv.${pad.level} • ${nextCost}🪙`;
        drawBadgeCanvas(
          pad.badgeCanvas,
          label,
          pad.level >= pad.maxLevel
            ? "#ca8a04"
            : affordable
            ? "#059669"
            : "#334155",
          "#ffffff"
        );
        pad.badgeTex.needsUpdate = true;
      }
    }
  }

  private upgradePad(pad: BuildPad): void {
    const cost = this.getPadNextCost(pad);
    if (pad.level >= pad.maxLevel || this.runGold < cost) return;

    this.runGold -= cost;
    pad.level += 1;
    pad.buildProgress = 0;

    while (pad.towerGroup.children.length > 0) {
      pad.towerGroup.remove(pad.towerGroup.children[0]);
    }
    const { root, head } = this.createTowerModel(pad.level, pad.kind);
    pad.towerGroup.add(root);
    pad.towerGroup.visible = true;
    pad.turretHead = head;

    soundEngine.playUpgrade();
    const burstCol =
      pad.kind === "frost" ? 0x67e8f9 : pad.level >= 3 ? 0xfacc15 : 0x38bdf8;
    this.particles.spawnBurst(pad.x, 1.5, pad.z, burstCol, 20, 7.5);

    if (pad.kind === "mortar") {
      const heal = Math.round(this.castleMaxHp * 0.25);
      this.castleHp = Math.min(this.castleMaxHp, this.castleHp + heal);
      this.updateCastleBadge();
      this.particles.spawnPopup(
        pad.x,
        3.4,
        pad.z,
        `ALEV TOPU Sv.${pad.level}! +${heal} KALE`,
        "#fb923c",
        1.15
      );
    } else if (pad.kind === "frost") {
      this.particles.spawnPopup(
        pad.x,
        3.4,
        pad.z,
        `BUZ KULESİ Sv.${pad.level}!`,
        "#67e8f9",
        1.15
      );
    } else {
      this.particles.spawnPopup(
        pad.x,
        3.4,
        pad.z,
        pad.level === 1 ? "BALİSTA KURULDU!" : `BALİSTA Sv.${pad.level}!`,
        "#fde047",
        1.15
      );
    }

    this.score += 135 * pad.level;
    this.refreshPadVisuals();
  }

  private buildWaveQueue(wave: number, lvl: number): EnemyKind[] {
    const q: EnemyKind[] = [];
    const baseCount = Math.min(20, 5 + wave * 2 + Math.floor(lvl * 0.95));

    for (let i = 0; i < baseCount; i++) {
      if (lvl >= 2 && wave >= 2 && i % 4 === 3) {
        q.push("armored");
      } else if (wave >= 2 && i % 3 === 1) {
        q.push("raider");
      } else {
        q.push("balloon");
      }
    }

    if (wave === this.totalWaves) {
      q.push("boss");
    }
    return q;
  }

  private spawnEnemy(kind: EnemyKind): void {
    const lvl = this.config.levelNumber;
    const waveMult = 1 + (this.currentWave - 1) * 0.24;
    const ddaMult = computeDdaMultiplier(loadDdaHistory());
    const baseHp = Math.round(
      (22 + lvl * 13 + Math.pow(lvl, 1.4) * 5.5) *
        waveMult *
        this.route.enemyHpScale *
        ddaMult
    );
    const baseSpeed = Math.min(4.6, 2.0 + (lvl - 1) * 0.14 + (this.currentWave - 1) * 0.12);

    const group = new THREE.Group();
    let hp = baseHp;
    let speed = baseSpeed;
    let damageToCastle = 12 + lvl * 2;
    let coinDrop = Math.round(11 + lvl * 2.8);
    let scoreValue = 50 + lvl * 12;
    let radius = 1.05;
    let propellers: THREE.Mesh[] | undefined;
    let legs: THREE.Mesh[] | undefined;

    if (kind === "balloon" || kind === "armored" || kind === "boss") {
      const scale = kind === "boss" ? 1.75 : kind === "armored" ? 1.24 : 1.0;
      const bodyColor =
        kind === "boss" ? 0x991b1b : kind === "armored" ? 0x334155 : 0xef4444;
      const ribColor = kind === "boss" ? 0xfacc15 : 0xfef3c7;

      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.96 * scale, 18, 14),
        kind === "armored"
          ? new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.35, metalness: 0.65 })
          : createSSSMaterial(bodyColor, kind === "boss" ? 0xf97316 : 0xfb7185, 0.32)
      );
      sphere.position.y = 1.5 * scale;
      sphere.castShadow = true;
      group.add(sphere);

      const ribMat = new THREE.MeshStandardMaterial({ color: ribColor, roughness: 0.55 });
      for (let r = 0; r < 4; r++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.97 * scale, 0.055 * scale, 6, 22), ribMat);
        rib.position.y = 1.5 * scale;
        rib.rotation.y = (r * Math.PI) / 4;
        group.add(rib);
      }

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.38 * scale, 0.16 * scale, 12), ribMat);
      cap.position.y = 2.48 * scale;
      group.add(cap);

      const burner = new THREE.Mesh(
        new THREE.SphereGeometry(0.18 * scale, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfb923c })
      );
      burner.position.y = 0.68 * scale;
      group.add(burner);

      const basket = new THREE.Mesh(
        new THREE.BoxGeometry(0.56 * scale, 0.46 * scale, 0.56 * scale),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 })
      );
      basket.position.y = 0.35 * scale;
      group.add(basket);

      if (kind === "boss") {
        propellers = [];
        for (const sx of [-1.75, 1.75]) {
          const prop = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 1.15, 0.22),
            new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 })
          );
          prop.position.set(sx, 1.5 * scale, 0);
          group.add(prop);
          propellers.push(prop);
        }
        hp = Math.round(baseHp * 5.4 + lvl * 45);
        speed = baseSpeed * 0.6;
        damageToCastle = Math.round(this.castleMaxHp * 0.42);
        coinDrop = Math.round(coinDrop * 4.2);
        scoreValue = 480 + lvl * 90;
        radius = 1.8;
      } else if (kind === "armored") {
        hp = Math.round(baseHp * 2.2);
        speed = baseSpeed * 0.78;
        damageToCastle = Math.round(damageToCastle * 1.6);
        coinDrop = Math.round(coinDrop * 1.85);
        scoreValue = Math.round(scoreValue * 2.0);
        radius = 1.25;
      }
    } else {
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.36, 0.62, 6, 10),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 })
      );
      body.position.y = 0.78;
      body.castShadow = true;
      group.add(body);

      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.58, 0.52),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 })
      );
      shield.position.set(-0.38, 0.8, 0.15);
      group.add(shield);

      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, metalness: 0.55, roughness: 0.3 })
      );
      helmet.position.y = 1.38;
      group.add(helmet);

      legs = [];
      for (const lx of [-0.16, 0.16]) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.42, 0.18),
          new THREE.MeshStandardMaterial({ color: 0x1e293b })
        );
        leg.position.set(lx, 0.22, 0);
        group.add(leg);
        legs.push(leg);
      }

      hp = Math.round(baseHp * 0.74);
      speed = baseSpeed * 1.44;
      damageToCastle = Math.round(damageToCastle * 0.8);
      coinDrop = Math.round(coinDrop * 0.92);
      radius = 0.74;
    }

    // Frost Slow Ring Aura (visible when chilled by Frost Tower or Frost King!)
    const frostAura = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.85, radius * 1.15, 22),
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      })
    );
    frostAura.rotation.x = -Math.PI / 2;
    frostAura.position.y = 0.14;
    frostAura.visible = false;
    group.add(frostAura);

    // Floating 3D HP Bar
    const hpY = kind === "boss" ? 4.65 : kind === "raider" ? 2.15 : 3.15;
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(kind === "boss" ? 2.5 : 1.35, 0.24),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    hpBg.position.set(0, hpY, 0);
    hpBg.rotation.x = -0.65;
    group.add(hpBg);

    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(kind === "boss" ? 2.4 : 1.26, 0.16),
      new THREE.MeshBasicMaterial({
        color: kind === "boss" ? 0xfacc15 : 0xef4444,
        side: THREE.DoubleSide,
      })
    );
    hpFill.position.set(0, hpY + 0.01, 0.02);
    hpFill.rotation.x = -0.65;
    group.add(hpFill);

    const lanes = this.route.lanes;
    const laneIdx = kind === "boss" ? 0 : this.spawnCounter % lanes.length;
    this.spawnCounter += 1;
    const chosenLane = lanes[laneIdx] ?? lanes[0];
    const laneJitter = kind === "boss" ? 0 : (Math.random() - 0.5) * 0.85;
    const waypoints: RouteWaypoint[] = chosenLane.map((pt, idx) => ({
      x: idx === chosenLane.length - 1 ? pt.x : pt.x + laneJitter * 0.65,
      z: pt.z,
    }));
    const startPt = waypoints[0] ?? { x: LANE_X, z: LANE_START_Z };
    const ex = startPt.x;
    const ez = startPt.z;
    const startGroundY = ex < 2.2 ? 0.05 : -1.65;
    group.position.set(ex, startGroundY, ez);
    this.scene.add(group);

    this.enemies.push({
      id: this.nextEnemyId++,
      kind,
      x: ex,
      z: ez,
      speed,
      hp,
      maxHp: hp,
      damageToCastle,
      coinDrop,
      scoreValue,
      radius,
      bobPhase: Math.random() * Math.PI * 2,
      hitFlash: 0,
      slowTimer: 0,
      group,
      hpFill,
      frostAura,
      waypoints,
      waypointIndex: 1,
      groundY: startGroundY,
      propellers,
      legs,
    });
  }

  private spawnGoldDrops(fromX: number, fromZ: number, totalValue: number): void {
    const mult = this.config.doctrine === "dragon" ? 1.25 : 1.0;
    const scaledTotal = Math.round(totalValue * mult);
    const pieces = Math.min(6, Math.max(2, Math.round(scaledTotal / 5)));
    const perCoin = Math.max(2, Math.round(scaledTotal / pieces));

    for (let i = 0; i < pieces; i++) {
      const targetX = Math.max(-2.6, Math.min(1.5, 0.65 - Math.random() * 2.5));
      const targetZ = Math.max(-8.5, Math.min(8.5, fromZ + (Math.random() - 0.5) * 3.2));
      const mesh = new THREE.Mesh(this.coinGeom, this.coinMat);
      mesh.position.set(fromX, 0.85, fromZ);
      mesh.rotation.x = Math.PI / 2;
      this.scene.add(mesh);

      this.coins.push({
        x: fromX,
        y: 0.85,
        z: fromZ,
        vx: (targetX - fromX) * 2.1,
        vy: 5.8 + Math.random() * 2.4,
        vz: (targetZ - fromZ) * 2.1,
        value: perCoin,
        age: 0,
        mesh,
      });
    }
  }

  private fireProjectile(
    fromX: number,
    fromY: number,
    fromZ: number,
    target: DefenseEnemy,
    damage: number,
    kind: "arrow" | "frost" | "flame" | "mortar",
    splashRadius: number
  ): void {
    const leadZ = target.z + target.speed * (kind === "mortar" ? 0.42 : 0.14);
    const dx = target.x - fromX;
    const dz = leadZ - fromZ;
    const horizDist = Math.max(0.1, Math.hypot(dx, dz));

    let vx: number;
    let vy: number;
    let vz: number;
    let gravity = 0;

    if (kind === "mortar") {
      const flightTime = Math.max(0.45, Math.min(0.85, horizDist / 14));
      gravity = 24;
      vx = dx / flightTime;
      vz = dz / flightTime;
      vy = (0 - fromY + 0.5 * gravity * flightTime * flightTime) / flightTime;
    } else {
      const dy = (target.kind === "raider" ? -0.75 : -0.1) - fromY;
      const dist = Math.max(0.1, Math.hypot(dx, dy, dz));
      const speed = kind === "frost" ? 24 : kind === "flame" ? 25 : 30;
      vx = (dx / dist) * speed;
      vy = (dy / dist) * speed;
      vz = (dz / dist) * speed;
    }

    const geom =
      kind === "mortar"
        ? this.mortarGeom
        : kind === "frost"
        ? this.frostGeom
        : this.arrowGeom;
    const mat =
      kind === "mortar"
        ? this.mortarMat
        : kind === "frost"
        ? this.arrowFrostMat
        : kind === "flame"
        ? this.arrowFlameMat
        : this.arrowBlueMat;

    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(fromX, fromY, fromZ);
    mesh.lookAt(target.x, 0, leadZ);
    if (kind === "flame") mesh.scale.set(1.5, 1.5, 1.3);
    this.scene.add(mesh);

    this.projectiles.push({
      x: fromX,
      y: fromY,
      z: fromZ,
      vx,
      vy,
      vz,
      gravity,
      damage,
      splashRadius,
      kind,
      life: 1.8,
      mesh,
    });
  }

  private damageEnemy(
    enemy: DefenseEnemy,
    rawDmg: number,
    hitX: number,
    hitZ: number,
    applyFrost = false
  ): void {
    if (enemy.hp <= 0) return;

    const isCrit = Math.random() < 0.16;
    const dmg = Math.round(rawDmg * (isCrit ? 1.65 : 1));
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlash = 0.12;
    if (applyFrost) {
      enemy.slowTimer = Math.max(enemy.slowTimer, 2.6);
      enemy.frostAura.visible = true;
    }

    const pct = Math.max(0.01, enemy.hp / enemy.maxHp);
    enemy.hpFill.scale.x = pct;

    this.particles.spawnBurst(
      hitX,
      0.35,
      hitZ,
      applyFrost ? 0x67e8f9 : isCrit ? 0xfacc15 : 0x38bdf8,
      isCrit ? 8 : 5,
      6.5
    );
    if (isCrit && enemy.hp > 0) {
      this.particles.spawnPopup(hitX, 2.2, hitZ, `KRİTİK -${dmg}!`, "#fde047", 0.82);
    }

    if (enemy.hp <= 0) {
      this.enemiesDefeated += 1;
      this.score += enemy.scoreValue;
      this.ultiCharge = Math.min(100, this.ultiCharge + (enemy.kind === "boss" ? 32 : 6));
      soundEngine.playClashPop();
      this.particles.spawnBurst(
        enemy.x,
        0.55,
        enemy.z,
        enemy.kind === "boss" ? 0xfacc15 : 0xef4444,
        enemy.kind === "boss" ? 30 : 12,
        8.5
      );
      if (enemy.kind === "boss") {
        soundEngine.playExplosion();
        this.triggerShake(0.48, 0.38);
        this.particles.spawnPopup(enemy.x, 3.0, enemy.z, "KUŞATMA BOSS'U YIKILDI!", "#fde047", 1.35);
      }
      this.spawnGoldDrops(enemy.x, enemy.z, enemy.coinDrop);
      this.scene.remove(enemy.group);
    }
  }

  private updateCastleBadge(): void {
    drawBadgeCanvas(
      this.castleBadge.canvas,
      `KALE: ${Math.ceil(this.castleHp)}`,
      this.castleHp < this.castleMaxHp * 0.35 ? "#dc2626" : "#1d4ed8",
      "#ffffff"
    );
    this.castleBadge.texture.needsUpdate = true;
  }

  private buildRouteVisuals(): void {
    while (this.routeVisualGroup.children.length > 0) {
      this.routeVisualGroup.remove(this.routeVisualGroup.children[0]);
    }

    const markerMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.72,
    });
    const markerGeom = new THREE.ConeGeometry(0.28, 0.62, 4);
    markerGeom.rotateX(Math.PI / 2);

    // Draw directional invasion chevrons along every active lane so players can plan tower placements
    for (const lane of this.route.lanes) {
      for (let i = 0; i < lane.length - 1; i++) {
        const a = lane[i];
        const b = lane[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const steps = Math.max(1, Math.floor(dist / 3.8));
        const yaw = Math.atan2(dx, dz);
        for (let s = 1; s <= steps; s++) {
          const t = s / (steps + 1);
          const mx = a.x + dx * t;
          const mz = a.z + dz * t;
          const my = mx < 2.2 ? 0.12 : -1.52;
          const chevron = new THREE.Mesh(markerGeom, markerMat);
          chevron.position.set(mx, my, mz);
          chevron.rotation.y = yaw;
          this.routeVisualGroup.add(chevron);
        }
      }
    }

    // Build 3D Stone & Timber Ambush Bridges when North Flank / Triple Pincer is active!
    if (this.route.hasNorthBridge) {
      const plankMat = new THREE.MeshStandardMaterial({
        color: 0x78350f,
        roughness: 0.85,
      });
      const stoneMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.75,
      });
      const torchMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });

      // North bridge crossing from valley (x=4.5, z=-12) onto plateau (x=0.4, z=-9.8)
      const bridgeN = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.32, 2.2), plankMat);
      bridgeN.position.set(2.4, -0.75, -10.8);
      bridgeN.rotation.z = -0.34;
      bridgeN.rotation.y = 0.42;
      bridgeN.castShadow = true;
      bridgeN.receiveShadow = true;
      this.routeVisualGroup.add(bridgeN);

      // South ramp leading from plateau edge back to castle gate (x=0.4..3.9, z=2.5..8.6)
      const bridgeS = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.32, 2.2), plankMat);
      bridgeS.position.set(2.3, -0.78, 6.4);
      bridgeS.rotation.z = -0.34;
      bridgeS.rotation.y = -0.68;
      bridgeS.castShadow = true;
      bridgeS.receiveShadow = true;
      this.routeVisualGroup.add(bridgeS);

      // Flank warning braziers framing the plateau entry
      for (const bz of [-9.8, -4.0, 2.2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.3, 8), stoneMat);
        post.position.set(1.45, 0.65, bz);
        const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), torchMat);
        flame.position.set(1.45, 1.45, bz);
        this.routeVisualGroup.add(post, flame);
      }
    }
  }

  public resetForConfig(config: KingDefenseConfig): void {
    this.config = config;
    this.clearDynamicEntities();
    this.particles.clear();

    // Rebuild King mesh if doctrine changed
    this.scene.remove(this.kingGroup);
    this.kingGroup = this.buildMountedKing();
    this.scene.add(this.kingGroup);

    const lvl = Math.max(1, config.levelNumber);
    this.route = getKingRouteForLevel(lvl);
    this.spawnCounter = 0;
    this.buildRouteVisuals();
    const chapterIdx = Math.floor((lvl - 1) / 3) % 4;
    const themes: {
      bg: number;
      sun: number;
      intensity: number;
      sky: SkyPreset;
      particleColor: number;
      riseUp: boolean;
    }[] = [
      { bg: 0x4ba858, sun: 0xfffbeb, intensity: 1.42, sky: "emerald_day", particleColor: 0xfef3c7, riseUp: false },
      { bg: 0xc27849, sun: 0xffedd5, intensity: 1.38, sky: "golden_dusk", particleColor: 0xfde68a, riseUp: false },
      { bg: 0x5f8fa8, sun: 0xe0f2fe, intensity: 1.32, sky: "glacial_twilight", particleColor: 0xe0f2fe, riseUp: false },
      { bg: 0x5c3a44, sun: 0xfecaca, intensity: 1.35, sky: "volcanic_night", particleColor: 0xfb923c, riseUp: true },
    ];
    const theme = themes[chapterIdx];
    this.scene.background = new THREE.Color(theme.bg);
    this.scene.fog = new THREE.Fog(theme.bg, 38, 72);
    this.sunLight.color.setHex(theme.sun);
    this.sunLight.intensity = theme.intensity;
    applyProceduralHDRI(this.renderer, this.scene, theme.sky);
    this.atmosphere.setStyle(theme.particleColor, theme.riseUp);
    this.padRangePreview.visible = false;
    this.coinPopupAccum = 0;
    this.coinPopupTimer = 0;

    this.phase = "ready";
    this.runGold = config.startingGold + this.route.bonusStartGold;
    this.totalGoldCollected = 0;
    this.score = 0;
    this.ultiCharge = 35;
    this.hitVignetteTimer = 0;
    this.shakeTime = 0;

    this.castleMaxHp = Math.round(120 + (lvl - 1) * 28 + config.castleBonusHp);
    this.castleHp = this.castleMaxHp;
    this.updateCastleBadge();
    this.castleBadge.sprite.visible = false;

    this.totalWaves = Math.min(6, 3 + Math.floor((lvl - 1) / 3));
    this.currentWave = 1;
    this.enemiesDefeated = 0;

    let total = 0;
    for (let w = 1; w <= this.totalWaves; w++) {
      total += this.buildWaveQueue(w, lvl).length;
    }
    this.totalEnemiesInLevel = Math.max(1, total);
    this.waveQueue = this.buildWaveQueue(1, lvl);
    this.spawnTimer = 0.6;
    this.waveBreakTimer = 0;

    this.kingX = -1.8;
    this.kingZ = 1.2;
    this.kingGroup.position.set(this.kingX, 0, this.kingZ);

    this.buildPadsForLevel(lvl);
    this.refreshPadVisuals();
    this.emitHud(true);
  }

  public updateReadyConfig(config: KingDefenseConfig): void {
    if (this.phase === "ready") {
      this.resetForConfig(config);
    } else {
      this.config = config;
    }
  }

  public startRun(): void {
    if (this.phase !== "ready") return;
    try {
      soundEngine.unlock();
      soundEngine.playStart();
    } catch {
      // ignore
    }
    this.phase = "running";
    this.castleBadge.sprite.visible = true;
    this.refreshPadVisuals();
    this.particles.spawnPopup(this.kingX, 3.3, this.kingZ, "KULELERİ KUR & SAVUN!", "#fde047", 1.15);
    this.emitHud(true);
  }

  public triggerUltimate(): boolean {
    if (this.ultiCharge < 100 || this.phase !== "running") return false;
    this.ultiCharge = 0;
    soundEngine.playExplosion();
    soundEngine.playPowerUp();
    this.triggerShake(0.48, 0.36);

    const ultiDmg = Math.round((50 + this.config.levelNumber * 20) * this.config.towerPower);
    const frostUlti = this.config.doctrine === "frost";
    for (const enemy of this.enemies) {
      if (enemy.hp > 0) {
        this.damageEnemy(enemy, ultiDmg, enemy.x, enemy.z, frostUlti);
        this.particles.spawnExplosion(enemy.x, 0.8, enemy.z);
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.particles.spawnPopup(1.5, 4.3, 0, "KRALİYET OK YAĞMURU!", "#fde047", 1.35);
    this.emitHud(true);
    return true;
  }

  private finishRun(won: boolean): void {
    if (this.phase === "victory" || this.phase === "defeat") return;
    this.phase = won ? "victory" : "defeat";
    const lvl = this.config.levelNumber;

    if (won) {
      soundEngine.playVictory();
      this.particles.spawnBurst(this.kingX, 2.2, this.kingZ, 0xfacc15, 28, 9);
    } else {
      soundEngine.playDefeat();
    }

    const baseReward = won
      ? Math.round(75 + lvl * 34 + Math.pow(lvl, 1.44) * 15)
      : Math.round(24 + lvl * 10 + Math.pow(lvl, 1.25) * 3);
    const totalCoinsEarned = Math.max(
      18,
      Math.round((baseReward + Math.round(this.totalGoldCollected * 0.42)) * this.config.incomeMultiplier)
    );

    const hpRatio = this.castleHp / Math.max(1, this.castleMaxHp);
    const starsEarned = won ? (hpRatio >= 0.8 ? 3 : hpRatio >= 0.4 ? 2 : 1) : 0;

    const summary: RunSummary = {
      won,
      levelNumber: lvl,
      isEndless: lvl > 20,
      survivingSquad: Math.max(0, Math.round(this.castleHp)),
      runCoinsCollected: this.totalGoldCollected,
      levelBaseReward: baseReward,
      bonusMultiplier: won ? Number((1 + hpRatio * 0.5).toFixed(2)) : 1,
      incomeMultiplier: this.config.incomeMultiplier,
      totalCoinsEarned,
      score: Math.round(this.score + (won ? Math.round(this.castleHp * 8) : 0)),
      starsEarned,
    };

    this.emitHud(true);
    this.callbacks.onRunComplete(summary);
  }

  private triggerShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private update(dt: number): void {
    this.elapsedTime += dt;
    this.particles.update(dt);
    this.reflectiveRiver.update(dt);
    this.atmosphere.update(dt, 0);

    if (this.hitVignetteTimer > 0) this.hitVignetteTimer = Math.max(0, this.hitVignetteTimer - dt);
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    for (let i = 0; i < this.torches.length; i++) {
      const s = 0.88 + Math.sin(this.elapsedTime * 12 + i * 2) * 0.2;
      this.torches[i].scale.set(s, s * 1.15, s);
    }
    for (let i = 0; i < this.flags.length; i++) {
      this.flags[i].rotation.y = Math.sin(this.elapsedTime * 4.5 + i) * 0.22;
    }

    if (this.phase === "ready") {
      const angle = Math.sin(this.elapsedTime * 0.45) * 0.25;
      this.camera.position.set(-2.0 + Math.sin(angle) * 3.5, 22.5, 16.5);
      this.camera.lookAt(0.4, 0.2, 0.5);
      this.kingGroup.rotation.y = Math.sin(this.elapsedTime * 0.8) * 0.4 + Math.PI * 0.45;
      this.kingGroup.position.y = Math.sin(this.elapsedTime * 3.2) * 0.08;
      return;
    }

    if (this.phase === "running") {
      this.updateRunning(dt);
    }

    const targetCamX = -2.0 + this.kingX * 0.28;
    const targetCamZ = 16.5 + this.kingZ * 0.32;
    this.camera.position.x += (targetCamX - this.camera.position.x) * Math.min(1, dt * 5);
    this.camera.position.z += (targetCamZ - this.camera.position.z) * Math.min(1, dt * 5);
    this.camera.position.y = 22.8;

    if (this.shakeTime > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.z += (Math.random() - 0.5) * this.shakeIntensity;
    }
    this.camera.lookAt(0.8 + this.kingX * 0.22, 0, this.kingZ * 0.25);

    this.emitHud(false);
  }

  private updateRunning(dt: number): void {
    // 1. King Movement
    let moveX = this.joyX;
    let moveZ = this.joyZ;
    if (this.keys.left) moveX -= 1;
    if (this.keys.right) moveX += 1;
    if (this.keys.up) moveZ -= 1;
    if (this.keys.down) moveZ += 1;

    const mag = Math.hypot(moveX, moveZ);
    const kingSpeed = Math.min(10.2, 7.6 + (this.config.heroLevel - 1) * 0.22);
    if (mag > 0.08) {
      const nx = moveX / Math.max(1, mag);
      const nz = moveZ / Math.max(1, mag);
      this.kingX = Math.max(PLATEAU_MIN_X, Math.min(PLATEAU_MAX_X, this.kingX + nx * kingSpeed * dt));
      this.kingZ = Math.max(PLATEAU_MIN_Z, Math.min(PLATEAU_MAX_Z, this.kingZ + nz * kingSpeed * dt));
      this.kingFacing = Math.atan2(nx, nz);

      const g = this.elapsedTime * 15;
      this.kingHorseLegs[0].rotation.x = Math.sin(g) * 0.55;
      this.kingHorseLegs[1].rotation.x = Math.sin(g + Math.PI) * 0.55;
      this.kingHorseLegs[2].rotation.x = Math.sin(g + Math.PI) * 0.55;
      this.kingHorseLegs[3].rotation.x = Math.sin(g) * 0.55;
      this.kingGroup.position.y = Math.abs(Math.sin(g)) * 0.14;
      this.kingCape.rotation.x = 0.52 + Math.sin(g) * 0.12;

      this.hoofDustTimer += dt;
      if (this.hoofDustTimer >= 0.14) {
        this.hoofDustTimer = 0;
        this.particles.spawnBurst(this.kingX, 0.12, this.kingZ, 0xe6d5a9, 2, 2.2);
      }
    } else {
      this.kingGroup.position.y *= 0.85;
      this.kingCape.rotation.x = 0.34;
    }

    if (this.kingBowRecoil > 0) {
      this.kingBowRecoil = Math.max(0, this.kingBowRecoil - dt * 8);
      this.kingBow.scale.setScalar(1 + this.kingBowRecoil * 0.25);
    }

    this.kingGroup.position.x = this.kingX;
    this.kingGroup.position.z = this.kingZ;
    this.kingGroup.rotation.y = this.kingFacing;
    this.kingRangeRing.rotation.z = this.elapsedTime * 1.4;

    // 2. Step-on-Pad Build & Upgrade + Tower Range Preview + Tower Firing
    let padVisualDirty = false;
    let previewPad: BuildPad | null = null;
    for (const pad of this.pads) {
      const dist = Math.hypot(this.kingX - pad.x, this.kingZ - pad.z);
      if (dist < 2.35 && !previewPad) {
        previewPad = pad;
      }
      const nextCost = this.getPadNextCost(pad);
      const canAfford = pad.level < pad.maxLevel && this.runGold >= nextCost;

      if (dist < 1.55 && canAfford) {
        pad.buildProgress = Math.min(1, pad.buildProgress + dt * 2.2);
        const rMat = pad.ringMesh.material as THREE.MeshBasicMaterial;
        rMat.opacity = 0.88;
        pad.ringMesh.scale.setScalar(0.65 + pad.buildProgress * 0.52);
        if (pad.buildProgress >= 1) {
          this.upgradePad(pad);
          padVisualDirty = true;
        }
      } else {
        pad.buildProgress = Math.max(0, pad.buildProgress - dt * 3);
        const rMat = pad.ringMesh.material as THREE.MeshBasicMaterial;
        rMat.opacity = pad.buildProgress * 0.7;
      }

      if (pad.level > 0) {
        pad.fireCooldown -= dt;
        if (pad.kind === "frost") {
          pad.turretHead.rotation.y += dt * 2.6;
          pad.turretHead.position.y = 2.25 + Math.sin(this.elapsedTime * 4) * 0.12;
        }
        const range = pad.kind === "mortar" ? 14.0 : pad.kind === "frost" ? 11.2 : 10.8 + pad.level * 1.1;
        const target = this.findClosestEnemy(pad.x, pad.z, range);
        if (target) {
          if (pad.kind !== "frost") {
            pad.turretHead.rotation.y = Math.atan2(target.x - pad.x, target.z - pad.z);
          }
          if (pad.fireCooldown <= 0) {
            if (pad.kind === "frost") {
              const dmg = (8 + pad.level * 5) * this.config.towerPower;
              const splash = pad.level >= 2 ? 2.1 : 1.0;
              this.fireProjectile(pad.x, 2.35, pad.z, target, dmg, "frost", splash);
              pad.fireCooldown = Math.max(0.55, 1.05 - pad.level * 0.15);
            } else if (pad.kind === "mortar") {
              const dmg = (22 + pad.level * 14) * this.config.towerPower;
              this.fireProjectile(pad.x, 2.35, pad.z, target, dmg, "mortar", 2.7 + pad.level * 0.35);
              pad.fireCooldown = Math.max(0.8, 1.48 - pad.level * 0.2);
            } else {
              const isFlame = pad.level >= 3;
              const dmg = (10 + pad.level * 7) * this.config.towerPower;
              this.fireProjectile(pad.x, 2.05, pad.z, target, dmg, isFlame ? "flame" : "arrow", isFlame ? 1.5 : 0);
              if (pad.level === 2) {
                this.fireProjectile(pad.x, 2.18, pad.z + 0.28, target, dmg * 0.72, "arrow", 0);
              }
              pad.fireCooldown = Math.max(0.26, 0.7 - pad.level * 0.13);
            }
          }
        }
      }
    }

    // 3. Mounted King Auto-Shooting (with Doctrine Perks!)
    this.kingFireCooldown -= dt;
    const kingTarget = this.findClosestEnemy(this.kingX, this.kingZ, 9.6);
    if (kingTarget) {
      if (mag <= 0.08) {
        this.kingFacing = Math.atan2(kingTarget.x - this.kingX, kingTarget.z - this.kingZ);
        this.kingGroup.rotation.y = this.kingFacing;
      }
      if (this.kingFireCooldown <= 0) {
        const kingDmg = (12 + this.config.levelNumber * 2.5) * this.config.towerPower;
        this.kingBowRecoil = 1;
        if (this.config.doctrine === "dragon") {
          this.fireProjectile(this.kingX, 1.6, this.kingZ - 0.18, kingTarget, kingDmg * 0.85, "flame", 1.1);
          this.fireProjectile(this.kingX, 1.6, this.kingZ + 0.18, kingTarget, kingDmg * 0.85, "flame", 1.1);
        } else if (this.config.doctrine === "frost") {
          this.fireProjectile(this.kingX, 1.6, this.kingZ, kingTarget, kingDmg * 1.05, "frost", 0.9);
        } else {
          this.fireProjectile(this.kingX, 1.6, this.kingZ, kingTarget, kingDmg, "arrow", 0);
        }
        this.kingFireCooldown = Math.max(0.18, 0.44 - (this.config.heroLevel - 1) * 0.032);
      }
    }

    // 4. Wave Spawning & Passive Wave-Clear Castle Repair
    if (this.waveQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const nextKind = this.waveQueue.shift()!;
        this.spawnEnemy(nextKind);
        const lvl = this.config.levelNumber;
        this.spawnTimer = Math.max(0.46, 1.24 - lvl * 0.045 - (this.currentWave - 1) * 0.08);
      }
    } else if (this.enemies.length === 0) {
      if (this.currentWave < this.totalWaves) {
        this.waveBreakTimer += dt;
        if (this.waveBreakTimer >= 1.4) {
          this.waveBreakTimer = 0;
          this.currentWave += 1;
          this.waveQueue = this.buildWaveQueue(this.currentWave, this.config.levelNumber);
          this.spawnTimer = 0.4;

          // Clean wave clear bonus: small castle repair!
          const heal = Math.round(this.castleMaxHp * 0.08);
          this.castleHp = Math.min(this.castleMaxHp, this.castleHp + heal);
          this.updateCastleBadge();

          soundEngine.playPowerUp();
          this.particles.spawnPopup(
            this.kingX,
            3.4,
            this.kingZ,
            this.currentWave === this.totalWaves
              ? "SON DALGA • BOSS GELİYOR!"
              : `DALGA ${this.currentWave}/${this.totalWaves}! (+${heal} KALE)`,
            "#fde047",
            1.25
          );
        }
      } else {
        this.finishRun(true);
        return;
      }
    }

    // 5. Update Enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        e.frostAura.visible = e.slowTimer > 0;
        e.frostAura.rotation.z += dt * 3;
      }
      const speedMult = e.slowTimer > 0 ? 0.55 : 1.0;

      const targetWp = e.waypoints[Math.min(e.waypointIndex, e.waypoints.length - 1)];
      if (targetWp) {
        const dx = targetWp.x - e.x;
        const dz = targetWp.z - e.z;
        const dist = Math.hypot(dx, dz);
        const step = e.speed * speedMult * dt;
        if (dist <= step + 0.15) {
          e.x = targetWp.x;
          e.z = targetWp.z;
          if (e.waypointIndex < e.waypoints.length - 1) {
            e.waypointIndex += 1;
          }
        } else {
          e.x += (dx / dist) * step;
          e.z += (dz / dist) * step;
          e.group.rotation.y = Math.atan2(dx, dz);
        }
      } else {
        e.z += e.speed * speedMult * dt;
      }

      const desiredGroundY = e.x < 2.2 ? 0.05 : -1.65;
      e.groundY += (desiredGroundY - e.groundY) * Math.min(1, dt * 6);

      e.bobPhase += dt * (e.kind === "raider" ? 11 : 3.2) * speedMult;
      const bobY =
        e.kind === "raider"
          ? Math.abs(Math.sin(e.bobPhase)) * 0.22
          : Math.sin(e.bobPhase) * 0.26;
      e.group.position.set(e.x, e.groundY + bobY, e.z);

      if (e.propellers) {
        for (const prop of e.propellers) prop.rotation.x += dt * 16;
      }
      if (e.legs) {
        e.legs[0].rotation.x = Math.sin(e.bobPhase) * 0.65;
        e.legs[1].rotation.x = -Math.sin(e.bobPhase) * 0.65;
      }

      if (e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - dt);
        e.group.scale.setScalar(1 + e.hitFlash * 0.85);
      } else {
        e.group.scale.setScalar(1);
      }

      if (e.z >= CASTLE_Z - 0.9) {
        this.castleHp = Math.max(0, this.castleHp - e.damageToCastle);
        this.updateCastleBadge();
        this.hitVignetteTimer = 0.28;
        this.triggerShake(0.38, 0.25);
        soundEngine.playExplosion();
        this.particles.spawnExplosion(e.x, 0.5, CASTLE_Z - 0.8);
        this.particles.spawnPopup(
          LANE_X,
          3.0,
          CASTLE_Z - 1.5,
          `-${e.damageToCastle} KALE!`,
          "#fb7185",
          1.15
        );
        this.scene.remove(e.group);
        this.enemies.splice(i, 1);

        if (this.castleHp <= 0) {
          this.finishRun(false);
          return;
        }
      }
    }

    // 6. Update Projectiles & Collisions
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const a = this.projectiles[i];
      a.vy -= a.gravity * dt;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.z += a.vz * dt;
      a.life -= dt;
      a.mesh.position.set(a.x, a.y, a.z);
      if (a.kind === "frost") {
        a.mesh.rotation.y += dt * 10;
        a.mesh.rotation.x += dt * 8;
      }

      let hit = a.kind === "mortar" && a.y <= -1.2;
      let directEnemy: DefenseEnemy | null = null;
      if (!hit) {
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          const dist = Math.hypot(a.x - e.x, a.z - e.z);
          if (dist <= e.radius + 0.36 && (a.kind !== "mortar" || a.y < 1.8)) {
            hit = true;
            directEnemy = e;
            break;
          }
        }
      }

      if (hit) {
        const applyFrost = a.kind === "frost";
        if (a.splashRadius > 0) {
          if (a.kind === "mortar") {
            soundEngine.playExplosion();
            this.particles.spawnExplosion(a.x, 0.4, a.z);
            this.triggerShake(0.16, 0.1);
          } else {
            this.particles.spawnBurst(a.x, 0.4, a.z, applyFrost ? 0x67e8f9 : 0xfb923c, 10, 7);
          }
          for (const other of this.enemies) {
            if (other.hp > 0 && Math.hypot(other.x - a.x, other.z - a.z) <= a.splashRadius) {
              this.damageEnemy(other, a.damage, other.x, other.z, applyFrost);
            }
          }
        } else if (directEnemy) {
          this.damageEnemy(directEnemy, a.damage, a.x, a.z, applyFrost);
        }
      }

      if (hit || a.life <= 0) {
        this.scene.remove(a.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 7. Update Dropped Gold Coins + King Magnet Sweep
    let coinCollected = false;
    const magnetRange = Math.min(6.4, 4.3 + (this.config.heroLevel - 1) * 0.25);
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.age += dt;

      if (c.y > 0.34 || c.vy > 0) {
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        c.y += c.vy * dt;
        c.vy -= 18 * dt;
        if (c.y <= 0.34) {
          c.y = 0.34;
          c.vy = 0;
          c.vx = 0;
          c.vz = 0;
        }
      }

      const dx = this.kingX - c.x;
      const dz = this.kingZ - c.z;
      const dist = Math.hypot(dx, dz);

      if (dist < magnetRange || c.age > 4.2) {
        const pull = dist < magnetRange ? 16 : 9.5;
        c.x += (dx / Math.max(0.1, dist)) * pull * dt;
        c.z += (dz / Math.max(0.1, dist)) * pull * dt;
        c.y += (1.1 - c.y) * Math.min(1, dt * 8);
      }

      c.mesh.position.set(c.x, c.y, c.z);
      c.mesh.rotation.z += dt * 6.5;

      if (dist < 1.15) {
        this.runGold += c.value;
        this.totalGoldCollected += c.value;
        this.score += c.value * 4;
        this.coinPopupAccum += c.value;
        coinCollected = true;
        soundEngine.playCoin();
        this.scene.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }

    if (previewPad) {
      const previewRadius =
        previewPad.kind === "mortar"
          ? 14.0
          : previewPad.kind === "frost"
          ? 11.2
          : 10.8 + Math.max(1, previewPad.level) * 1.1;
      this.padRangePreview.visible = true;
      this.padRangePreview.position.set(previewPad.x, 0.14, previewPad.z);
      this.padRangePreview.scale.setScalar(previewRadius);
      (this.padRangePreview.material as THREE.MeshBasicMaterial).color.setHex(
        previewPad.kind === "frost"
          ? 0x67e8f9
          : previewPad.kind === "mortar"
          ? 0xfb923c
          : 0xfacc15
      );
    } else {
      this.padRangePreview.visible = false;
    }

    if (this.coinPopupAccum > 0) {
      this.coinPopupTimer += dt;
      if (this.coinPopupTimer >= 0.35) {
        this.particles.spawnPopup(
          this.kingX,
          2.85,
          this.kingZ,
          `+${this.coinPopupAccum}🪙`,
          "#fde047",
          0.92
        );
        this.coinPopupAccum = 0;
        this.coinPopupTimer = 0;
      }
    }

    if (coinCollected || padVisualDirty) {
      this.refreshPadVisuals();
    }

    this.ultiCharge = Math.min(100, this.ultiCharge + dt * 2.6);
  }

  private findClosestEnemy(x: number, z: number, maxRange: number): DefenseEnemy | null {
    let best: DefenseEnemy | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d <= maxRange) {
        const priority = d * 0.38 - e.z * 0.62;
        if (priority < bestScore) {
          bestScore = priority;
          best = e;
        }
      }
    }
    return best;
  }

  private emitHud(force: boolean): void {
    this.hudEmitTimer += 0.016;
    if (!force && this.hudEmitTimer < 0.08) return;
    this.hudEmitTimer = 0;

    const remainingInWave = this.enemies.length + this.waveQueue.length;
    const progress = Math.max(0, Math.min(1, this.enemiesDefeated / this.totalEnemiesInLevel));
    this.callbacks.onHudUpdate({
      phase: this.phase,
      levelNumber: this.config.levelNumber,
      isEndless: this.config.levelNumber > 20,
      progress,
      squadCount: Math.max(0, Math.round(this.castleHp)),
      runCoins: this.runGold,
      score: Math.round(this.score),
      enemyHp: this.totalWaves - this.currentWave + 1,
      enemyMaxHp: this.totalWaves,
      enemyName: `DALGA ${this.currentWave}/${this.totalWaves}`,
      isBossLevel: this.currentWave === this.totalWaves,
      bonusMultiplier: 1,
      hasShield: false,
      magnetSeconds: 0,
      powerBoostSeconds: 0,
      comboCount: this.pads.filter((p) => p.level > 0).length,
      ultiCharge: Math.floor(this.ultiCharge),
      biomeName:
        this.phase === "running"
          ? `Dalga ${this.currentWave}/${this.totalWaves} • ${remainingInWave}`
          : `Dalga ${this.currentWave}/${this.totalWaves}`,
      weaponName: `Kule Altını: ${this.runGold}`,
      routeName: this.route.nameTr,
      routeNameEn: this.route.nameEn,
      hitVignette: this.hitVignetteTimer > 0,
    });
  }

  public handleResize = (): void => {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const nextW = Math.max(280, Math.round(rect.width || window.innerWidth));
    const nextH = Math.max(460, Math.round(rect.height || window.innerHeight));
    if (this.width === nextW && this.height === nextH) return;
    this.width = nextW;
    this.height = nextH;
    this.renderer.setSize(nextW, nextH, false);
    this.camera.aspect = nextW / nextH;
    this.camera.updateProjectionMatrix();
  };

  private beginDrag(clientX: number, clientY: number): void {
    if (this.phase === "ready") {
      this.startRun();
    }
    this.dragging = true;
    this.dragStartX = clientX;
    this.dragStartY = clientY;
    this.joyX = 0;
    this.joyZ = 0;
  }

  private moveDrag(clientX: number, clientY: number): void {
    if (!this.dragging) return;
    const dx = (clientX - this.dragStartX) * this.dragSensitivity;
    const dy = (clientY - this.dragStartY) * this.dragSensitivity;
    const maxRadius = 46;
    const dist = Math.hypot(dx, dy);
    if (dist > 4) {
      const clamped = Math.min(1, dist / maxRadius);
      this.joyX = (dx / dist) * clamped;
      this.joyZ = (dy / dist) * clamped;
    } else {
      this.joyX = 0;
      this.joyZ = 0;
    }
  }

  private endDrag(): void {
    this.dragging = false;
    this.activeTouchId = null;
    this.joyX = 0;
    this.joyZ = 0;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    this.beginDrag(e.clientX, e.clientY);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    this.moveDrag(e.clientX, e.clientY);
  };

  private onPointerUp = () => {
    this.endDrag();
  };

  private onTouchStart = (e: TouchEvent) => {
    if (e.touches.length === 0) return;
    e.preventDefault();
    const t = e.changedTouches[0] || e.touches[0];
    this.activeTouchId = t.identifier;
    this.beginDrag(t.clientX, t.clientY);
  };

  private onTouchMove = (e: TouchEvent) => {
    if (!this.dragging) return;
    e.preventDefault();
    for (let i = 0; i < e.touches.length; i++) {
      if (e.touches[i].identifier === this.activeTouchId) {
        this.moveDrag(e.touches[i].clientX, e.touches[i].clientY);
        return;
      }
    }
  };

  private onTouchEnd = () => {
    this.endDrag();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.phase === "ready" && (e.key === " " || e.key === "Enter")) {
      this.startRun();
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") this.keys.left = true;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") this.keys.right = true;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") this.keys.up = true;
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") this.keys.down = true;
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") this.keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") this.keys.right = false;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") this.keys.up = false;
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") this.keys.down = false;
  };

  private bindEvents(): void {
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("orientationchange", this.handleResize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);

    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);

    this.canvas.addEventListener("touchstart", this.onTouchStart, { passive: false });
    window.addEventListener("touchmove", this.onTouchMove, { passive: false });
    window.addEventListener("touchend", this.onTouchEnd);
    window.addEventListener("touchcancel", this.onTouchEnd);

    if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  private unbindEvents(): void {
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("orientationchange", this.handleResize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);

    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);

    this.canvas.removeEventListener("touchstart", this.onTouchStart);
    window.removeEventListener("touchmove", this.onTouchMove);
    window.removeEventListener("touchend", this.onTouchEnd);
    window.removeEventListener("touchcancel", this.onTouchEnd);

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.timestep.reset();
  }

  public applySettings(settings: GameSettings): void {
    this.dragSensitivity = settings.dragSensitivity;
    this.renderer.setPixelRatio(getEffectiveDpr(settings.quality));
    this.renderer.shadowMap.enabled = settings.quality !== "low";
    this.sunLight.castShadow = settings.quality !== "low";
  }

  private loop = (timestamp: number) => {
    const rawDt = this.lastTimestamp === 0 ? 1 / 60 : Math.max(0, (timestamp - this.lastTimestamp) / 1000);
    this.lastTimestamp = timestamp;
    if (!this.paused) {
      this.timestep.advance(rawDt, (stepDt) => this.update(stepDt));
    }
    this.renderer.render(this.scene, this.camera);
    this.rafId = window.requestAnimationFrame(this.loop);
  };

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.applySettings(loadGameSettings());
    this.cleanupContextRecovery = attachWebGLContextRecovery(
      this.canvas,
      () => this.setPaused(true),
      () => this.setPaused(false)
    );
    this.lastTimestamp = 0;
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.cleanupContextRecovery?.();
    this.unbindEvents();
    this.clearDynamicEntities();
    this.particles.dispose();
    this.atmosphere.dispose();
    this.reflectiveRiver.dispose();
    for (const m of this.pbrMaps) m.dispose();
    this.arrowGeom.dispose();
    this.frostGeom.dispose();
    this.mortarGeom.dispose();
    this.arrowBlueMat.dispose();
    this.arrowFrostMat.dispose();
    this.arrowFlameMat.dispose();
    this.mortarMat.dispose();
    this.coinGeom.dispose();
    this.coinMat.dispose();
    this.castleBadge.texture.dispose();
    this.renderer.dispose();
  }
}
