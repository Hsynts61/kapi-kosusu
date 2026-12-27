import * as THREE from "three";
import { soundEngine } from "@/audio/soundEngine";
import type { GamePhase, HudSnapshot, RunSummary } from "@/game/types";
import { ParticleSystem3D } from "./particles3d";
import { drawBadgeCanvas } from "./textures";

export interface KingDefenseConfig {
  levelNumber: number;
  startingGold: number;
  fireRate: number;
  incomeMultiplier: number;
  unitPower: number;
  unitBodyColor: string;
  unitHeadColor: string;
}

export interface King3DCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunComplete: (summary: RunSummary) => void;
}

type EnemyKind = "balloon" | "raider" | "armored" | "boss";
type TowerKind = "ballista" | "mortar";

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
  group: THREE.Group;
  hpFill: THREE.Mesh;
}

interface BuildPad {
  id: number;
  kind: TowerKind;
  x: number;
  z: number;
  level: number; // 0 = unbuilt, 1..3
  maxLevel: number;
  baseCost: number;
  buildProgress: number; // 0..1 while King stands on pad
  fireCooldown: number;
  padMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  towerGroup: THREE.Group;
  turretHead: THREE.Group;
  badgeSprite: THREE.Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeTex: THREE.CanvasTexture;
}

interface ArrowProjectile {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  splashRadius: number;
  isFlame: boolean;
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
const LANE_START_Z = -16.5;
const CASTLE_Z = 10.6;

function createDashedPadTexture(costText: string, affordable: boolean, built: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  drawDashedPadCanvas(canvas, costText, affordable, built);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawDashedPadCanvas(
  canvas: HTMLCanvasElement,
  costText: string,
  affordable: boolean,
  built: boolean
): void {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);

  // Semi-transparent pad fill
  ctx.fillStyle = built
    ? "rgba(15, 23, 42, 0.35)"
    : affordable
    ? "rgba(250, 204, 21, 0.28)"
    : "rgba(30, 41, 59, 0.45)";
  ctx.beginPath();
  ctx.roundRect(18, 18, 220, 220, 28);
  ctx.fill();

  // Dashed white/gold border (Kingshot signature style!)
  ctx.strokeStyle = affordable ? "#fef08a" : "#ffffff";
  ctx.lineWidth = 12;
  ctx.setLineDash([28, 18]);
  ctx.beginPath();
  ctx.roundRect(22, 22, 212, 212, 26);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!built) {
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 72px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 8;
    ctx.fillText(costText, 128, 108);

    // Gold coin icon
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(128, 182, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#b45309";
    ctx.stroke();

    ctx.fillStyle = "#92400e";
    ctx.font = "900 28px system-ui, sans-serif";
    ctx.fillText("★", 128, 184);
  }
}

export class King3DEngine {
  private canvas: HTMLCanvasElement;
  private config: KingDefenseConfig;
  private callbacks: King3DCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private particles: ParticleSystem3D;

  private width = 390;
  private height = 740;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private hudEmitTimer = 0;

  private phase: GamePhase = "ready";
  private runGold = 45;
  private totalGoldCollected = 0;
  private score = 0;
  private ultiCharge = 30;
  private hitVignetteTimer = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;

  // Castle HP & Wave State
  private castleMaxHp = 100;
  private castleHp = 100;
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
  private kingX = -1.8;
  private kingZ = 1.5;
  private kingVx = 0;
  private kingVz = 0;
  private kingFacing = Math.PI * 0.5;
  private kingFireCooldown = 0;

  // Dynamic Entities
  private pads: BuildPad[] = [];
  private enemies: DefenseEnemy[] = [];
  private arrows: ArrowProjectile[] = [];
  private coins: DroppedCoin[] = [];
  private torches: THREE.Mesh[] = [];
  private nextEnemyId = 1;

  // Shared Geometries & Materials
  private arrowGeom = new THREE.BoxGeometry(0.11, 0.11, 0.95);
  private arrowBlueMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  private arrowFlameMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
  private coinGeom = new THREE.CylinderGeometry(0.32, 0.32, 0.1, 14);
  private coinMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    metalness: 0.65,
    roughness: 0.25,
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
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x52a856);
    this.scene.fog = new THREE.Fog(0x52a856, 36, 68);

    this.camera = new THREE.PerspectiveCamera(44, 9 / 16, 0.5, 110);
    this.camera.position.set(-2.2, 23.5, 17.5);
    this.camera.lookAt(0.4, 0, 1.0);

    // Bright daylight lighting matching Kingshot vibrant meadow look
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x2d6a36, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.35);
    sun.position.set(-12, 26, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 65;
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    this.scene.add(sun);

    this.particles = new ParticleSystem3D(this.scene);

    this.buildEnvironment();
    this.kingGroup = this.buildMountedKing();
    this.scene.add(this.kingGroup);

    this.handleResize();
    this.bindEvents();
    this.resetForConfig(config);
  }

  private buildEnvironment(): void {
    // 1. Lush Green Highland Plateau (left/center)
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x4ca84f, roughness: 0.92 });
    const plateau = new THREE.Mesh(new THREE.BoxGeometry(16, 2.2, 34), grassMat);
    plateau.position.set(-5.8, -1.1, 0);
    plateau.receiveShadow = true;
    this.scene.add(plateau);

    // 2. Curved Sandy Dirt Path on the Plateau (matching screenshot)
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xe6d5a9, roughness: 0.95 });
    const pathCurvePoints = [
      { x: -4.2, z: -4.5, rx: 4.8, rz: 2.3, rot: -0.2 },
      { x: -1.1, z: -6.2, rx: 4.4, rz: 2.2, rot: 0.15 },
      { x: 1.0, z: -3.2, rx: 2.2, rz: 4.8, rot: -0.1 },
      { x: -2.2, z: 4.0, rx: 3.4, rz: 2.4, rot: 0.35 },
    ];
    for (const seg of pathCurvePoints) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.08, 20), pathMat);
      m.scale.set(seg.rx, 1, seg.rz);
      m.position.set(seg.x, 0.03, seg.z);
      m.rotation.y = seg.rot;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // 3. Stone Cliff Retaining Wall along x = 2.15 (separating plateau from siege lane)
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88 });
    const cliffTrimMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.4, 34), cliffMat);
    cliff.position.set(2.15, -0.95, 0);
    cliff.receiveShadow = true;
    cliff.castShadow = true;
    this.scene.add(cliff);

    const cliffLip = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.25, 34), cliffTrimMat);
    cliffLip.position.set(2.1, 0.2, 0);
    this.scene.add(cliffLip);

    // 4. Lower Siege Lane (where Red Balloons & Raiders advance!)
    const laneFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 36),
      new THREE.MeshStandardMaterial({ color: 0xd9c79b, roughness: 0.95 })
    );
    laneFloor.rotation.x = -Math.PI / 2;
    laneFloor.position.set(5.4, -1.65, 0);
    laneFloor.receiveShadow = true;
    this.scene.add(laneFloor);

    // Outer right canyon grass bank
    const rightBank = new THREE.Mesh(
      new THREE.BoxGeometry(8, 2.4, 36),
      new THREE.MeshStandardMaterial({ color: 0x3f8f44, roughness: 0.92 })
    );
    rightBank.position.set(11.8, -0.9, 0);
    this.scene.add(rightBank);

    // 5. Stylized Low-Poly Pine Trees & Boulders around top/left edges
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7d4a, roughness: 0.85 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });

    const treeSpots: [number, number, number][] = [
      [-5.6, -10.8, 1.15],
      [-3.5, -11.4, 0.95],
      [-0.6, -11.2, 1.05],
      [-6.5, -6.5, 1.0],
      [-6.8, 0.5, 1.1],
      [-6.4, 6.8, 1.05],
      [-4.2, 10.2, 0.95],
      [9.0, -9.0, 1.1],
      [9.2, -2.5, 1.0],
      [9.1, 4.5, 1.15],
    ];
    for (const [tx, tz, sc] of treeSpots) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.9, 7), trunkMat);
      trunk.position.y = 0.45;
      tree.add(trunk);
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.7, 7), leafMat);
      cone1.position.y = 1.5;
      cone1.castShadow = true;
      tree.add(cone1);
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.3, 7), leafMat);
      cone2.position.y = 2.35;
      cone2.castShadow = true;
      tree.add(cone2);
      tree.position.set(tx, 0, tz);
      tree.scale.setScalar(sc);
      this.scene.add(tree);
    }

    const rockSpots: [number, number, number][] = [
      [-4.6, -9.8, 0.85],
      [-2.2, -10.4, 0.65],
      [-5.8, -2.2, 0.75],
      [-5.6, 8.8, 0.8],
    ];
    for (const [rx, rz, sc] of rockSpots) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), rockMat);
      rock.position.set(rx, 0.32 * sc, rz);
      rock.scale.set(sc * 1.2, sc * 0.75, sc);
      rock.rotation.set(0.3, rx, 0.2);
      rock.castShadow = true;
      this.scene.add(rock);
    }

    // Wooden Torches with flickering flames
    const torchSpots: [number, number][] = [
      [-4.6, -4.6],
      [1.2, -7.2],
      [1.2, 8.4],
    ];
    for (const [tx, tz] of torchSpots) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.35, 6), trunkMat);
      pole.position.set(tx, 0.68, tz);
      this.scene.add(pole);

      const flame = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xf97316 })
      );
      flame.position.set(tx, 1.48, tz);
      this.scene.add(flame);
      this.torches.push(flame);
    }

    // 6. Royal Castle Gate at the bottom of the Siege Lane
    const castle = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.75 });
    const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const blueRoofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 });
    const woodGateMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });

    const wall = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.8, 1.4), stoneMat);
    wall.position.y = 1.4;
    wall.castShadow = true;
    castle.add(wall);

    const gate = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.1, 1.5), woodGateMat);
    gate.position.y = 1.05;
    castle.add(gate);

    for (const side of [-2.4, 2.4]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 3.8, 10), stoneMat);
      tower.position.set(side, 1.9, 0);
      tower.castShadow = true;
      castle.add(tower);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.5, 10), blueRoofMat);
      roof.position.set(side, 4.5, 0);
      castle.add(roof);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.22, 10), darkStoneMat);
      band.position.set(side, 3.4, 0);
      castle.add(band);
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
    cSprite.position.set(LANE_X, 3.8, CASTLE_Z);
    cSprite.scale.set(3.4, 1.05, 1);
    this.scene.add(cSprite);
    this.castleBadge = { sprite: cSprite, canvas: cCanvas, texture: cTex };
  }

  private buildMountedKing(): THREE.Group {
    const group = new THREE.Group();

    // Subtle ground attack-range ring around King
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.12, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);
    this.kingRangeRing = ring;

    // White armored warhorse
    const horseMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.7,
      roughness: 0.25,
    });
    const capeMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55 });
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 });

    const horseBody = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.62, 1.35), horseMat);
    horseBody.position.y = 0.78;
    horseBody.castShadow = true;
    group.add(horseBody);

    const horseNeck = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.65, 0.42), horseMat);
    horseNeck.position.set(0, 1.18, 0.58);
    horseNeck.rotation.x = 0.35;
    group.add(horseNeck);

    const horseHead = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.58), goldMat);
    horseHead.position.set(0, 1.42, 0.85);
    group.add(horseHead);

    // 4 Animated Horse Legs
    this.kingHorseLegs = [];
    const legOffsets: [number, number][] = [
      [-0.22, 0.45],
      [0.22, 0.45],
      [-0.22, -0.45],
      [0.22, -0.45],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.56, 0.18), horseMat);
      leg.position.set(lx, 0.32, lz);
      group.add(leg);
      this.kingHorseLegs.push(leg);
    }

    // Saddle
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.58), goldMat);
    saddle.position.set(0, 1.12, -0.02);
    group.add(saddle);

    // King Torso
    const kingTorso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.65, 0.44), armorMat);
    kingTorso.position.set(0, 1.48, -0.05);
    kingTorso.castShadow = true;
    group.add(kingTorso);

    // Flowing Royal Blue Cape
    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.68, 0.1), capeMat);
    cape.position.set(0, 1.38, -0.36);
    cape.rotation.x = 0.32;
    group.add(cape);
    this.kingCape = cape;

    // King Head & Golden Crown
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.7 })
    );
    head.position.set(0, 1.98, -0.02);
    group.add(head);

    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.22, 8), goldMat);
    crownBase.position.set(0, 2.24, -0.02);
    group.add(crownBase);

    // Royal Glowing Bow
    const bow = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.06, 6, 12, Math.PI),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.6,
      })
    );
    bow.position.set(0.38, 1.56, 0.25);
    bow.rotation.y = Math.PI / 2;
    group.add(bow);

    return group;
  }

  private createBallistaModel(level: number, kind: TowerKind): { root: THREE.Group; head: THREE.Group } {
    const root = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
    const trimColor = level >= 3 ? 0xfacc15 : level === 2 ? 0x38bdf8 : 0x2563eb;
    const accentMat = new THREE.MeshStandardMaterial({
      color: trimColor,
      metalness: level >= 3 ? 0.65 : 0.25,
      roughness: 0.35,
    });

    // 4 Wooden Tower Legs
    for (const sx of [-0.52, 0.52]) {
      for (const sz of [-0.52, 0.52]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 1.65, 6), woodMat);
        leg.position.set(sx, 0.82, sz);
        leg.castShadow = true;
        root.add(leg);
      }
    }

    // Wooden Platform
    const platform = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.2, 1.38), woodMat);
    platform.position.y = 1.68;
    platform.castShadow = true;
    root.add(platform);

    // Rotating Turret Head
    const head = new THREE.Group();
    head.position.y = 1.92;

    if (kind === "mortar") {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.46, 1.15, 12),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 })
      );
      barrel.rotation.x = Math.PI * 0.34;
      barrel.position.set(0, 0.32, 0.2);
      head.add(barrel);

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.07, 8, 16), accentMat);
      band.rotation.x = Math.PI * 0.34;
      band.position.set(0, 0.52, 0.35);
      head.add(band);
    } else {
      // Crossbow stock + curved bow arms + royal blue/gold shield plate
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 1.35), woodMat);
      head.add(stock);

      const bowArm = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.16, 0.22), woodMat);
      bowArm.position.set(0, 0.04, 0.42);
      head.add(bowArm);

      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.32, 0.55), accentMat);
      shield.position.set(0, 0.18, 0.12);
      head.add(shield);

      const bolt = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.12, 1.1),
        new THREE.MeshBasicMaterial({ color: level >= 3 ? 0xfb923c : 0xbae6fd })
      );
      bolt.position.set(0, 0.16, 0.45);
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

    for (const e of this.enemies) {
      this.scene.remove(e.group);
    }
    this.enemies = [];

    for (const a of this.arrows) {
      this.scene.remove(a.mesh);
    }
    this.arrows = [];

    for (const c of this.coins) {
      this.scene.remove(c.mesh);
    }
    this.coins = [];
  }

  private buildPadsForLevel(lvl: number): void {
    const costScale = 1 + (lvl - 1) * 0.18;
    const padDefs: { x: number; z: number; baseCost: number; kind: TowerKind }[] = [
      { x: 0.65, z: -1.6, baseCost: Math.round(35 * costScale), kind: "ballista" },
      { x: 0.65, z: 3.4, baseCost: Math.round(50 * costScale), kind: "ballista" },
      { x: 0.65, z: -6.4, baseCost: Math.round(70 * costScale), kind: "ballista" },
      { x: -2.4, z: 4.2, baseCost: Math.round(85 * costScale), kind: "mortar" },
      { x: 0.65, z: 7.4, baseCost: Math.round(100 * costScale), kind: "ballista" },
    ];

    padDefs.forEach((def, idx) => {
      const padTex = createDashedPadTexture(String(def.baseCost), this.runGold >= def.baseCost, false);
      const padMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2.15, 2.15),
        new THREE.MeshBasicMaterial({ map: padTex, transparent: true })
      );
      padMesh.rotation.x = -Math.PI / 2;
      padMesh.position.set(def.x, 0.08, def.z);
      this.scene.add(padMesh);

      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.95, 1.2, 28),
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0,
        })
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.set(def.x, 0.11, def.z);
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
      bSprite.position.set(def.x, 3.1, def.z);
      bSprite.scale.set(2.4, 0.68, 1);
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
      const mat = pad.padMesh.material as THREE.MeshBasicMaterial;
      if (mat.map instanceof THREE.CanvasTexture) {
        const img = mat.map.image as HTMLCanvasElement;
        drawDashedPadCanvas(img, String(nextCost), affordable, pad.level > 0);
        mat.map.needsUpdate = true;
      }

      if (pad.level > 0) {
        pad.badgeSprite.visible = this.phase !== "ready";
        const label =
          pad.level >= pad.maxLevel
            ? pad.kind === "mortar"
              ? "ALEV TOPU MAKS"
              : "BALİSTA MAKS"
            : `Sv.${pad.level} • +${nextCost}🪙`;
        drawBadgeCanvas(
          pad.badgeCanvas,
          label,
          pad.level >= pad.maxLevel ? "#ca8a04" : affordable ? "#059669" : "#334155",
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

    // Rebuild 3D tower mesh for new tier
    while (pad.towerGroup.children.length > 0) {
      pad.towerGroup.remove(pad.towerGroup.children[0]);
    }
    const { root, head } = this.createBallistaModel(pad.level, pad.kind);
    pad.towerGroup.add(root);
    pad.towerGroup.visible = true;
    pad.turretHead = head;

    soundEngine.playUpgrade();
    this.particles.spawnBurst(pad.x, 1.4, pad.z, pad.level >= 3 ? 0xfacc15 : 0x38bdf8, 18, 7);

    if (pad.kind === "mortar") {
      // Mortar bastion also fortifies Castle Gate HP!
      const heal = Math.round(this.castleMaxHp * 0.25);
      this.castleHp = Math.min(this.castleMaxHp, this.castleHp + heal);
      this.updateCastleBadge();
      this.particles.spawnPopup(pad.x, 3.2, pad.z, `ALEV TOPU Sv.${pad.level}! +${heal} KALE`, "#fb923c", 1.1);
    } else {
      this.particles.spawnPopup(
        pad.x,
        3.2,
        pad.z,
        pad.level === 1 ? "BALİSTA KURULDU!" : `BALİSTA Sv.${pad.level}!`,
        "#fde047",
        1.1
      );
    }

    this.score += 120 * pad.level;
    this.refreshPadVisuals();
  }

  private buildWaveQueue(wave: number, lvl: number): EnemyKind[] {
    const q: EnemyKind[] = [];
    const baseCount = Math.min(18, 5 + wave * 2 + Math.floor(lvl * 0.9));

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
    const waveMult = 1 + (this.currentWave - 1) * 0.22;
    const baseHp = Math.round((20 + lvl * 12 + Math.pow(lvl, 1.38) * 5) * waveMult);
    const baseSpeed = Math.min(4.5, 2.0 + (lvl - 1) * 0.14 + (this.currentWave - 1) * 0.12);

    const group = new THREE.Group();
    let hp = baseHp;
    let speed = baseSpeed;
    let damageToCastle = 12 + lvl * 2;
    let coinDrop = Math.round(10 + lvl * 2.5);
    let scoreValue = 45 + lvl * 10;
    let radius = 1.05;

    if (kind === "balloon" || kind === "armored" || kind === "boss") {
      const scale = kind === "boss" ? 1.72 : kind === "armored" ? 1.24 : 1.0;
      const bodyColor =
        kind === "boss" ? 0x991b1b : kind === "armored" ? 0x334155 : 0xef4444;
      const ribColor = kind === "boss" ? 0xfacc15 : 0xfef3c7;

      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.95 * scale, 16, 12),
        new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.45 })
      );
      sphere.position.y = 1.45 * scale;
      sphere.castShadow = true;
      group.add(sphere);

      // Ribbed ropes matching Kingshot iconic red siege balloons!
      const ribMat = new THREE.MeshStandardMaterial({ color: ribColor, roughness: 0.6 });
      for (let r = 0; r < 3; r++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.96 * scale, 0.055 * scale, 6, 20), ribMat);
        rib.position.y = 1.45 * scale;
        rib.rotation.y = (r * Math.PI) / 3;
        group.add(rib);
      }

      // Top cap medallion
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.38 * scale, 0.14 * scale, 12), ribMat);
      cap.position.y = 2.42 * scale;
      group.add(cap);

      // Hanging wooden basket
      const basket = new THREE.Mesh(
        new THREE.BoxGeometry(0.55 * scale, 0.45 * scale, 0.55 * scale),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 })
      );
      basket.position.y = 0.35 * scale;
      group.add(basket);

      if (kind === "armored") {
        hp = Math.round(baseHp * 2.15);
        speed = baseSpeed * 0.78;
        damageToCastle = Math.round(damageToCastle * 1.6);
        coinDrop = Math.round(coinDrop * 1.8);
        scoreValue = Math.round(scoreValue * 2.0);
        radius = 1.25;
      } else if (kind === "boss") {
        hp = Math.round(baseHp * 5.2 + lvl * 40);
        speed = baseSpeed * 0.62;
        damageToCastle = Math.round(this.castleMaxHp * 0.45);
        coinDrop = Math.round(coinDrop * 4.0);
        scoreValue = 450 + lvl * 80;
        radius = 1.75;
      }
    } else {
      // Fast Red Raider
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.36, 0.65, 6, 10),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 })
      );
      body.position.y = 0.7;
      body.castShadow = true;
      group.add(body);

      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, metalness: 0.5, roughness: 0.35 })
      );
      helmet.position.y = 1.32;
      group.add(helmet);

      hp = Math.round(baseHp * 0.72);
      speed = baseSpeed * 1.42;
      damageToCastle = Math.round(damageToCastle * 0.8);
      coinDrop = Math.round(coinDrop * 0.9);
      radius = 0.72;
    }

    // Floating 3D HP Bar above enemy
    const hpY = kind === "boss" ? 4.4 : kind === "raider" ? 2.1 : 3.0;
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(kind === "boss" ? 2.4 : 1.3, 0.22),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    hpBg.position.set(0, hpY, 0);
    hpBg.rotation.x = -0.65;
    group.add(hpBg);

    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(kind === "boss" ? 2.3 : 1.22, 0.15),
      new THREE.MeshBasicMaterial({
        color: kind === "boss" ? 0xfacc15 : 0xef4444,
        side: THREE.DoubleSide,
      })
    );
    hpFill.position.set(0, hpY + 0.01, 0.02);
    hpFill.rotation.x = -0.65;
    group.add(hpFill);

    const laneJitter = (Math.random() - 0.5) * 1.65;
    const ex = LANE_X + laneJitter;
    const ez = LANE_START_Z;
    group.position.set(ex, -1.65, ez);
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
      group,
      hpFill,
    });
  }

  private spawnGoldDrops(fromX: number, fromZ: number, totalValue: number): void {
    const pieces = Math.min(6, Math.max(2, Math.round(totalValue / 5)));
    const perCoin = Math.max(2, Math.round(totalValue / pieces));
    for (let i = 0; i < pieces; i++) {
      // Scatter coins toward the plateau edge so the King can easily sweep & collect them!
      const targetX = Math.max(-2.6, Math.min(1.5, 0.6 - Math.random() * 2.4));
      const targetZ = Math.max(-8.5, Math.min(8.5, fromZ + (Math.random() - 0.5) * 3.2));
      const mesh = new THREE.Mesh(this.coinGeom, this.coinMat);
      mesh.position.set(fromX, 0.8, fromZ);
      mesh.rotation.x = Math.PI / 2;
      this.scene.add(mesh);

      this.coins.push({
        x: fromX,
        y: 0.8,
        z: fromZ,
        vx: (targetX - fromX) * 2.1,
        vy: 5.5 + Math.random() * 2.5,
        vz: (targetZ - fromZ) * 2.1,
        value: perCoin,
        age: 0,
        mesh,
      });
    }
  }

  private fireArrow(
    fromX: number,
    fromY: number,
    fromZ: number,
    target: DefenseEnemy,
    damage: number,
    isFlame: boolean,
    splashRadius: number
  ): void {
    const dx = target.x - fromX;
    const dy = (target.kind === "raider" ? -0.8 : -0.1) - fromY;
    const dz = target.z + target.speed * 0.14 - fromZ;
    const dist = Math.max(0.1, Math.hypot(dx, dy, dz));
    const speed = isFlame ? 22 : 28;

    const mesh = new THREE.Mesh(
      this.arrowGeom,
      isFlame ? this.arrowFlameMat : this.arrowBlueMat
    );
    mesh.position.set(fromX, fromY, fromZ);
    mesh.lookAt(target.x, 0, target.z);
    if (isFlame) mesh.scale.set(1.6, 1.6, 1.3);
    this.scene.add(mesh);

    this.arrows.push({
      x: fromX,
      y: fromY,
      z: fromZ,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      vz: (dz / dist) * speed,
      damage,
      splashRadius,
      isFlame,
      life: 1.4,
      mesh,
    });
  }

  private damageEnemy(enemy: DefenseEnemy, dmg: number, hitX: number, hitZ: number): void {
    if (enemy.hp <= 0) return;
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlash = 0.12;
    const pct = Math.max(0.01, enemy.hp / enemy.maxHp);
    enemy.hpFill.scale.x = pct;

    // Bright cyan starburst hit effect (like the Kingshot screenshot!)
    this.particles.spawnBurst(hitX, 0.3, hitZ, 0x38bdf8, 5, 6);

    if (enemy.hp <= 0) {
      this.enemiesDefeated += 1;
      this.score += enemy.scoreValue;
      this.ultiCharge = Math.min(100, this.ultiCharge + (enemy.kind === "boss" ? 30 : 6));
      soundEngine.playClashPop();
      this.particles.spawnBurst(
        enemy.x,
        0.5,
        enemy.z,
        enemy.kind === "boss" ? 0xfacc15 : 0xef4444,
        enemy.kind === "boss" ? 26 : 12,
        8
      );
      if (enemy.kind === "boss") {
        soundEngine.playExplosion();
        this.triggerShake(0.45, 0.35);
        this.particles.spawnPopup(enemy.x, 2.8, enemy.z, "KUŞATMA BOSS'U YIKILDI!", "#fde047", 1.3);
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

  public resetForConfig(config: KingDefenseConfig): void {
    this.config = config;
    this.clearDynamicEntities();
    this.particles.clear();

    const lvl = Math.max(1, config.levelNumber);
    this.phase = "ready";
    this.runGold = config.startingGold;
    this.totalGoldCollected = 0;
    this.score = 0;
    this.ultiCharge = 35;
    this.hitVignetteTimer = 0;
    this.shakeTime = 0;

    this.castleMaxHp = Math.round(100 + (lvl - 1) * 25);
    this.castleHp = this.castleMaxHp;
    this.updateCastleBadge();
    this.castleBadge.sprite.visible = false;

    this.totalWaves = Math.min(6, 3 + Math.floor((lvl - 1) / 3));
    this.currentWave = 1;
    this.enemiesDefeated = 0;

    // Precompute total enemies in level for accurate progress bar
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
    this.kingVx = 0;
    this.kingVz = 0;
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
    this.particles.spawnPopup(this.kingX, 3.2, this.kingZ, "KULELERİ KUR & SAVUN!", "#fde047", 1.15);
    this.emitHud(true);
  }

  public triggerUltimate(): boolean {
    if (this.ultiCharge < 100 || this.phase !== "running") return false;
    this.ultiCharge = 0;
    soundEngine.playExplosion();
    soundEngine.playPowerUp();
    this.triggerShake(0.45, 0.35);

    const ultiDmg = Math.round((45 + this.config.levelNumber * 18) * this.config.unitPower);
    for (const enemy of this.enemies) {
      if (enemy.hp > 0) {
        this.damageEnemy(enemy, ultiDmg, enemy.x, enemy.z);
        this.particles.spawnExplosion(enemy.x, 0.8, enemy.z);
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.particles.spawnPopup(1.5, 4.2, 0, "KRALİYET OK YAĞMURU!", "#fde047", 1.35);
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
      ? Math.round(70 + lvl * 32 + Math.pow(lvl, 1.42) * 14)
      : Math.round(22 + lvl * 10 + Math.pow(lvl, 1.25) * 3);
    const totalCoinsEarned = Math.max(
      15,
      Math.round((baseReward + Math.round(this.totalGoldCollected * 0.4)) * this.config.incomeMultiplier)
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

    if (this.hitVignetteTimer > 0) this.hitVignetteTimer = Math.max(0, this.hitVignetteTimer - dt);
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    // Flicker torches
    for (let i = 0; i < this.torches.length; i++) {
      const s = 0.9 + Math.sin(this.elapsedTime * 11 + i * 2) * 0.18;
      this.torches[i].scale.setScalar(s);
    }

    if (this.phase === "ready") {
      // Smooth showcase orbit around the plateau & mounted King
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

    // Smooth camera follow + screen shake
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
    // 1. King Movement (Virtual Joystick + Keyboard)
    let moveX = this.joyX;
    let moveZ = this.joyZ;
    if (this.keys.left) moveX -= 1;
    if (this.keys.right) moveX += 1;
    if (this.keys.up) moveZ -= 1;
    if (this.keys.down) moveZ += 1;

    const mag = Math.hypot(moveX, moveZ);
    const kingSpeed = 7.6;
    if (mag > 0.08) {
      const nx = moveX / Math.max(1, mag);
      const nz = moveZ / Math.max(1, mag);
      this.kingVx = nx * kingSpeed;
      this.kingVz = nz * kingSpeed;
      this.kingX = Math.max(PLATEAU_MIN_X, Math.min(PLATEAU_MAX_X, this.kingX + this.kingVx * dt));
      this.kingZ = Math.max(PLATEAU_MIN_Z, Math.min(PLATEAU_MAX_Z, this.kingZ + this.kingVz * dt));
      this.kingFacing = Math.atan2(nx, nz);

      // Gallop leg animation
      const g = this.elapsedTime * 15;
      this.kingHorseLegs[0].rotation.x = Math.sin(g) * 0.55;
      this.kingHorseLegs[1].rotation.x = Math.sin(g + Math.PI) * 0.55;
      this.kingHorseLegs[2].rotation.x = Math.sin(g + Math.PI) * 0.55;
      this.kingHorseLegs[3].rotation.x = Math.sin(g) * 0.55;
      this.kingGroup.position.y = Math.abs(Math.sin(g)) * 0.14;
      this.kingCape.rotation.x = 0.52 + Math.sin(g) * 0.12;
    } else {
      this.kingVx = 0;
      this.kingVz = 0;
      this.kingGroup.position.y *= 0.85;
      this.kingCape.rotation.x = 0.32;
    }

    this.kingGroup.position.x = this.kingX;
    this.kingGroup.position.z = this.kingZ;
    this.kingGroup.rotation.y = this.kingFacing;
    this.kingRangeRing.rotation.z = this.elapsedTime * 1.4;

    // 2. Step-on-Pad Building & Upgrading
    let padVisualDirty = false;
    for (const pad of this.pads) {
      const dist = Math.hypot(this.kingX - pad.x, this.kingZ - pad.z);
      const nextCost = this.getPadNextCost(pad);
      const canAfford = pad.level < pad.maxLevel && this.runGold >= nextCost;

      if (dist < 1.55 && canAfford) {
        pad.buildProgress = Math.min(1, pad.buildProgress + dt * 2.1);
        const rMat = pad.ringMesh.material as THREE.MeshBasicMaterial;
        rMat.opacity = 0.85;
        pad.ringMesh.scale.setScalar(0.65 + pad.buildProgress * 0.5);
        if (pad.buildProgress >= 1) {
          this.upgradePad(pad);
          padVisualDirty = true;
        }
      } else {
        pad.buildProgress = Math.max(0, pad.buildProgress - dt * 3);
        const rMat = pad.ringMesh.material as THREE.MeshBasicMaterial;
        rMat.opacity = pad.buildProgress * 0.7;
      }

      // 3. Active Tower Auto-Targeting & Firing
      if (pad.level > 0) {
        pad.fireCooldown -= dt;
        const range = pad.kind === "mortar" ? 13.5 : 10.5 + pad.level * 1.1;
        const target = this.findClosestEnemy(pad.x, pad.z, range);
        if (target) {
          pad.turretHead.rotation.y = Math.atan2(target.x - pad.x, target.z - pad.z);
          if (pad.fireCooldown <= 0) {
            const isFlame = pad.kind === "mortar" || pad.level >= 3;
            const dmg =
              (pad.kind === "mortar" ? 18 + pad.level * 12 : 9 + pad.level * 6) *
              this.config.unitPower;
            const splash = pad.kind === "mortar" ? 2.4 : pad.level >= 3 ? 1.5 : 0;
            this.fireArrow(pad.x, 2.0, pad.z, target, dmg, isFlame, splash);
            if (pad.kind === "ballista" && pad.level === 2) {
              this.fireArrow(pad.x, 2.15, pad.z + 0.25, target, dmg * 0.7, false, 0);
            }
            pad.fireCooldown =
              pad.kind === "mortar"
                ? Math.max(0.75, 1.45 - pad.level * 0.2)
                : Math.max(0.28, 0.72 - pad.level * 0.13);
          }
        }
      }
    }

    // 4. Mounted King Auto-Shooting at Nearest Threat
    this.kingFireCooldown -= dt;
    const kingTarget = this.findClosestEnemy(this.kingX, this.kingZ, 9.2);
    if (kingTarget) {
      if (mag <= 0.08) {
        this.kingFacing = Math.atan2(kingTarget.x - this.kingX, kingTarget.z - this.kingZ);
        this.kingGroup.rotation.y = this.kingFacing;
      }
      if (this.kingFireCooldown <= 0) {
        const kingDmg = (11 + this.config.levelNumber * 2.5) * this.config.unitPower;
        this.fireArrow(this.kingX, 1.55, this.kingZ, kingTarget, kingDmg, false, 0);
        this.kingFireCooldown = Math.max(0.18, 0.48 / Math.max(1, this.config.fireRate * 0.18));
      }
    }

    // 5. Enemy Wave Spawning
    if (this.waveQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const nextKind = this.waveQueue.shift()!;
        this.spawnEnemy(nextKind);
        const lvl = this.config.levelNumber;
        this.spawnTimer = Math.max(0.48, 1.25 - lvl * 0.045 - (this.currentWave - 1) * 0.08);
      }
    } else if (this.enemies.length === 0) {
      if (this.currentWave < this.totalWaves) {
        this.waveBreakTimer += dt;
        if (this.waveBreakTimer >= 1.35) {
          this.waveBreakTimer = 0;
          this.currentWave += 1;
          this.waveQueue = this.buildWaveQueue(this.currentWave, this.config.levelNumber);
          this.spawnTimer = 0.4;
          soundEngine.playPowerUp();
          this.particles.spawnPopup(
            this.kingX,
            3.3,
            this.kingZ,
            this.currentWave === this.totalWaves
              ? "SON DALGA • BOSS GELİYOR!"
              : `DALGA ${this.currentWave}/${this.totalWaves}!`,
            "#fde047",
            1.25
          );
        }
      } else {
        this.finishRun(true);
        return;
      }
    }

    // 6. Update Enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.enemies.splice(i, 1);
        continue;
      }
      e.z += e.speed * dt;
      e.bobPhase += dt * (e.kind === "raider" ? 11 : 3.2);
      const bobY = e.kind === "raider" ? Math.abs(Math.sin(e.bobPhase)) * 0.2 : Math.sin(e.bobPhase) * 0.25;
      e.group.position.set(e.x, -1.65 + bobY, e.z);

      if (e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - dt);
        const s = 1 + e.hitFlash * 0.8;
        e.group.scale.setScalar(s);
      } else {
        e.group.scale.setScalar(1);
      }

      if (e.z >= CASTLE_Z - 0.9) {
        // Enemy slams Royal Castle Gate!
        this.castleHp = Math.max(0, this.castleHp - e.damageToCastle);
        this.updateCastleBadge();
        this.hitVignetteTimer = 0.28;
        this.triggerShake(0.38, 0.25);
        soundEngine.playExplosion();
        this.particles.spawnExplosion(e.x, 0.5, CASTLE_Z - 0.8);
        this.particles.spawnPopup(LANE_X, 2.8, CASTLE_Z - 1.5, `-${e.damageToCastle} KALE!`, "#fb7185", 1.15);
        this.scene.remove(e.group);
        this.enemies.splice(i, 1);

        if (this.castleHp <= 0) {
          this.finishRun(false);
          return;
        }
      }
    }

    // 7. Update Arrows & Collisions
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.z += a.vz * dt;
      a.life -= dt;
      a.mesh.position.set(a.x, a.y, a.z);

      let hit = false;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const dist = Math.hypot(a.x - e.x, a.z - e.z);
        if (dist <= e.radius + 0.35) {
          hit = true;
          if (a.splashRadius > 0) {
            this.particles.spawnExplosion(a.x, 0.4, a.z);
            for (const other of this.enemies) {
              if (other.hp > 0 && Math.hypot(other.x - a.x, other.z - a.z) <= a.splashRadius) {
                this.damageEnemy(other, a.damage, other.x, other.z);
              }
            }
          } else {
            this.damageEnemy(e, a.damage, a.x, a.z);
          }
          break;
        }
      }

      if (hit || a.life <= 0) {
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
      }
    }

    // 8. Update Dropped Gold Coins + King Magnet Sweep
    let coinCollected = false;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.age += dt;

      if (c.y > 0.32 || c.vy > 0) {
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        c.y += c.vy * dt;
        c.vy -= 18 * dt;
        if (c.y <= 0.32) {
          c.y = 0.32;
          c.vy = 0;
          c.vx = 0;
          c.vz = 0;
        }
      }

      const dx = this.kingX - c.x;
      const dz = this.kingZ - c.z;
      const dist = Math.hypot(dx, dz);

      // Magnet pull when King rides close (or after 4s auto-pull so no coin is wasted)
      if (dist < 4.2 || c.age > 4.5) {
        const pull = dist < 4.2 ? 15 : 9;
        c.x += (dx / Math.max(0.1, dist)) * pull * dt;
        c.z += (dz / Math.max(0.1, dist)) * pull * dt;
        c.y += (1.1 - c.y) * Math.min(1, dt * 8);
      }

      c.mesh.position.set(c.x, c.y, c.z);
      c.mesh.rotation.z += dt * 6;

      if (dist < 1.15) {
        this.runGold += c.value;
        this.totalGoldCollected += c.value;
        this.score += c.value * 4;
        coinCollected = true;
        soundEngine.playCoin();
        this.scene.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }

    if (coinCollected || padVisualDirty) {
      this.refreshPadVisuals();
    }

    this.ultiCharge = Math.min(100, this.ultiCharge + dt * 2.5);
  }

  private findClosestEnemy(x: number, z: number, maxRange: number): DefenseEnemy | null {
    let best: DefenseEnemy | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d <= maxRange) {
        // Prioritize enemies closest to the Castle Gate (highest z)
        const priority = d * 0.4 - e.z * 0.6;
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
      biomeName: `Dalga ${this.currentWave}/${this.totalWaves}`,
      weaponName: `Kule Altını: ${this.runGold}`,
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
    const dx = clientX - this.dragStartX;
    const dy = clientY - this.dragStartY;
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

  private loop = (timestamp: number) => {
    const dt = this.lastTimestamp === 0 ? 0.016 : Math.min(0.05, (timestamp - this.lastTimestamp) / 1000);
    this.lastTimestamp = timestamp;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.rafId = window.requestAnimationFrame(this.loop);
  };

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = 0;
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
    this.clearDynamicEntities();
    this.particles.dispose();
    this.arrowGeom.dispose();
    this.arrowBlueMat.dispose();
    this.arrowFlameMat.dispose();
    this.coinGeom.dispose();
    this.coinMat.dispose();
    this.castleBadge.texture.dispose();
    this.renderer.dispose();
  }
}
