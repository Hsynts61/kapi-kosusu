import * as THREE from "three";
import { soundEngine } from "@/audio/soundEngine";
import type { MobControlConfig } from "../mobControl/mobEngine";
import type { GamePhase, HudSnapshot, RunSummary } from "../types";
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
  getMobArenaForLevel,
  resolveBarrierSlide,
  type MobArenaProfile,
} from "../core/routes";
import { ParticleSystem3D } from "./particles3d";
import {
  AmbientAtmosphere3D,
  applyProceduralHDRI,
  createContactShadow,
  createProceduralPBRSurface,
  createReflectiveWater,
  createVolumetricBeam,
  type PBRSurfaceMaps,
} from "./pbrPipeline";
import { SoldierPool3D, type SoldierPose } from "./soldierPool";
import {
  createBadgeSprite,
  createGateTexture,
  drawBadgeCanvas,
} from "./textures";

interface MobUnit3D {
  id: number;
  team: "blue" | "red";
  x: number; // world X: -4.2 to +4.2
  z: number; // world Z: -14 (top fortress) to +11 (bottom cannon)
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  isChampion: boolean;
  radius: number;
  passedGates: Set<number>;
  bobPhase: number;
}

interface Gate3D {
  id: number;
  x: number;
  baseX: number;
  z: number;
  width: number;
  op: "mul" | "add";
  value: number;
  moving: boolean;
  moveAmp: number;
  moveSpeed: number;
  movePhase: number;
  flash: number;
  group: THREE.Group;
}

interface MobEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onRunComplete: (summary: RunSummary) => void;
}

const ARENA_HALF_W = 4.6;
const FORTRESS_Z = -13.5;
const DEFENSE_Z = 9.2;
const CANNON_Z = 11.4;
const MAX_BLUE_UNITS = 240;
const MAX_RED_UNITS = 200;

export class Mob3DEngine {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private callbacks: MobEngineCallbacks;

  private bluePool: SoldierPool3D;
  private redPool: SoldierPool3D;
  private yellowChampPool: SoldierPool3D;
  private particles: ParticleSystem3D;

  private worldGroup = new THREE.Group();
  private cannonGroup = new THREE.Group();
  private fortressGroup = new THREE.Group();
  private fortressBadge: {
    sprite: THREE.Sprite;
    canvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
  };
  private chargeBarFill: THREE.Mesh;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private lastHudEmit = 0;
  private width = 390;
  private height = 693;

  private config: MobControlConfig;
  private phase: GamePhase = "ready";

  private cannonX = 0;
  private targetCannonX = 0;
  private fireAccumulator = 0;
  private championCharge = 35;
  private ultiCharge = 35;
  private cannonRecoil = 0;

  private units: MobUnit3D[] = [];
  private gates: Gate3D[] = [];
  private barricades: {
    x: number;
    z: number;
    width: number;
    hp: number;
    destroyed: boolean;
    mesh: THREE.Mesh;
  }[] = [];
  private enemyShells: {
    x: number;
    z: number;
    mesh: THREE.Mesh;
  }[] = [];
  private enemyCannonTimer = 3.8;
  private nextUnitId = 1;

  private fortressHp = 350;
  private fortressMaxHp = 350;
  private fortressHitFlash = 0;
  private enemySpawnTimer = 0.5;
  private enemyChampionTimer = 4.5;
  private waveIndex = 0;

  private runCoins = 0;
  private score = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;

  private pbrMaps: PBRSurfaceMaps[] = [];
  private atmosphere!: AmbientAtmosphere3D;
  private oasisRivers: { mesh: THREE.Mesh; update: (dt: number) => void; dispose: () => void }[] = [];
  private paused = false;
  private timestep = new FixedTimestepAccumulator();
  private dragSensitivity = 1.0;
  private arena: MobArenaProfile = getMobArenaForLevel(1);
  private cleanupContextRecovery: (() => void) | null = null;

  // Input
  private pointerActive = false;
  private pointerStartX = 0;
  private cannonStartX = 0;
  private activeTouchId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private keys = { left: false, right: false };

  constructor(
    canvas: HTMLCanvasElement,
    config: MobControlConfig,
    callbacks: MobEngineCallbacks
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.config = config;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe7c9a9);
    this.scene.fog = new THREE.Fog(0xe7c9a9, 36, 90);

    // High-angle isometric 3D camera (exact Mob Control perspective!)
    this.camera = new THREE.PerspectiveCamera(46, 9 / 16, 0.5, 140);
    this.camera.position.set(0, 23, 21.5);
    this.camera.lookAt(0, 0, -1.5);

    const ambient = new THREE.AmbientLight(0xfff7ed, 0.85);
    this.scene.add(ambient);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.38);
    sun.position.set(14, 30, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.04;
    const d = 18;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);

    applyProceduralHDRI(this.renderer, this.scene, "desert_sunset");
    this.atmosphere = new AmbientAtmosphere3D(this.scene, 80, 24, 34, 13, 0xfde68a);

    this.scene.add(this.worldGroup);
    this.scene.add(this.cannonGroup);
    this.scene.add(this.fortressGroup);

    this.bluePool = new SoldierPool3D(
      this.scene,
      MAX_BLUE_UNITS + 10,
      config.unitBodyColor,
      config.unitHeadColor
    );
    this.redPool = new SoldierPool3D(this.scene, MAX_RED_UNITS, 0xdc2626, 0xf87171);
    this.yellowChampPool = new SoldierPool3D(this.scene, 20, 0xfacc15, 0xef4444);
    this.particles = new ParticleSystem3D(this.scene);

    // Fortress HP badge
    this.fortressBadge = createBadgeSprite("KIZIL KALE: 350", "#b91c1c", "#ffffff", 340, 76);
    this.fortressBadge.sprite.position.set(0, 5.2, FORTRESS_Z);
    this.fortressBadge.sprite.scale.set(5.4, 1.2, 1);
    this.scene.add(this.fortressBadge.sprite);

    // Cannon charge gauge fill bar
    this.chargeBarFill = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.2, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );

    this.buildStaticArena();
    this.buildFortress();
    this.rebuildCannonMesh();
    this.resetForConfig(config);
    this.bindEvents();
  }

  private buildStaticArena(): void {
    // Layers 1-3: Procedural Noise + Normal Map + Roughness Map Desert Sand & Cobble Arena
    const sandPbr = createProceduralPBRSurface("sand", 6, 6);
    const roadPbr = createProceduralPBRSurface("cobble", 2, 6);
    this.pbrMaps.push(sandPbr, roadPbr);

    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshStandardMaterial({
        map: sandPbr.map,
        normalMap: sandPbr.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: sandPbr.roughnessMap,
        roughness: 0.92,
      })
    );
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(0, -0.05, 0);
    sand.receiveShadow = true;
    this.scene.add(sand);

    const road = new THREE.Mesh(
      new THREE.BoxGeometry(ARENA_HALF_W * 2, 0.25, 30),
      new THREE.MeshStandardMaterial({
        map: roadPbr.map,
        normalMap: roadPbr.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: roadPbr.roughnessMap,
        roughness: 0.85,
      })
    );
    road.position.set(0, -0.12, -1);
    road.receiveShadow = true;
    this.scene.add(road);

    // Layer 7: Mirror-Reflective Oasis Canals flanking the desert canyon!
    for (const side of [-1, 1]) {
      const river = createReflectiveWater(4.2, 34, 0x0ea5e9);
      river.mesh.position.set(side * (ARENA_HALF_W + 7.2), -0.01, -1);
      this.scene.add(river.mesh);
      this.oasisRivers.push(river);
    }

    // Layer 10: Volumetric Sunbeams + Dramatic Crimson Fortress Spotlight
    const sunBeam = createVolumetricBeam(0xfef3c7, 0.9, 3.8, 18, 0.14);
    sunBeam.position.set(-2.5, 8.2, 2.0);
    sunBeam.rotation.z = 0.28;
    this.scene.add(sunBeam);

    const fortBeam = createVolumetricBeam(0xfb7185, 0.8, 3.4, 14, 0.16);
    fortBeam.position.set(0, 6.8, FORTRESS_Z);
    this.scene.add(fortBeam);

    // Metallic curved canyon side guardrails
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.65,
      roughness: 0.3,
    });
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.75, 30), railMat);
    railL.position.set(-ARENA_HALF_W - 0.22, 0.35, -1);
    const railR = railL.clone();
    railR.position.x = ARENA_HALF_W + 0.22;
    this.scene.add(railL, railR);

    // Yellow-black hazard defense line
    const hazardMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    for (let i = 0; i < 10; i++) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry((ARENA_HALF_W * 2) / 10, 0.08, 0.55),
        i % 2 === 0 ? hazardMat : darkMat
      );
      seg.position.set(-ARENA_HALF_W + (i + 0.5) * ((ARENA_HALF_W * 2) / 10), 0.04, DEFENSE_Z);
      this.scene.add(seg);
    }

    // Desert bushes & rocks with Layer 4 AO contact shadows
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.85 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xa38263, roughness: 0.9 });
    for (let i = 0; i < 20; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (ARENA_HALF_W + 1.6 + (i % 4) * 1.1);
      const z = -15 + i * 1.5;
      const mesh = new THREE.Mesh(
        i % 3 === 0
          ? new THREE.DodecahedronGeometry(0.65, 0)
          : new THREE.SphereGeometry(0.55, 8, 6),
        i % 3 === 0 ? rockMat : bushMat
      );
      mesh.position.set(x, 0.35, z);
      mesh.castShadow = true;
      this.scene.add(mesh);

      const ao = createContactShadow(0.75, 0.65);
      ao.position.set(x, 0.01, z);
      this.scene.add(ao);
    }
  }

  private buildFortress(): void {
    const mainMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.45,
      metalness: 0.25,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xfca5a5,
      roughness: 0.4,
    });

    const wall = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 2.4), mainMat);
    wall.position.set(0, 1.6, FORTRESS_Z);
    wall.castShadow = true;
    this.fortressGroup.add(wall);

    const turretL = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 4.0, 12), mainMat);
    turretL.position.set(-3.3, 2.0, FORTRESS_Z);
    turretL.castShadow = true;
    const turretR = turretL.clone();
    turretR.position.x = 3.3;
    this.fortressGroup.add(turretL, turretR);

    const arch = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 2.0, 2.6),
      new THREE.MeshBasicMaterial({ color: 0x0f172a })
    );
    arch.position.set(0, 1.0, FORTRESS_Z + 0.1);
    this.fortressGroup.add(arch);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.3, 2.5), trimMat);
    crown.position.set(0, 3.25, FORTRESS_Z);
    this.fortressGroup.add(crown);
  }

  private rebuildCannonMesh(): void {
    while (this.cannonGroup.children.length > 0) {
      this.cannonGroup.remove(this.cannonGroup.children[0]);
    }

    const bodyMat = new THREE.MeshStandardMaterial({
      color: this.config.cannonBodyColor,
      metalness: 0.45,
      roughness: 0.3,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: this.config.cannonAccentColor,
      emissive: this.config.cannonAccentColor,
      emissiveIntensity: 0.2,
      roughness: 0.25,
    });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });

    // Wheels
    const wheelGeom = new THREE.CylinderGeometry(0.55, 0.55, 0.4, 12);
    wheelGeom.rotateZ(Math.PI / 2);
    const wL = new THREE.Mesh(wheelGeom, wheelMat);
    wL.position.set(-1.15, 0.55, 0.2);
    const wR = wL.clone();
    wR.position.x = 1.15;
    this.cannonGroup.add(wL, wR);

    // Base chassis
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 1.9), bodyMat);
    base.position.set(0, 0.75, 0.2);
    base.castShadow = true;
    this.cannonGroup.add(base);

    if (this.config.cannonBarrels === 2) {
      for (const ox of [-0.52, 0.52]) {
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.36, 0.44, 2.2, 12),
          accentMat
        );
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(ox, 1.25, -0.5);
        barrel.castShadow = true;
        this.cannonGroup.add(barrel);
      }
    } else {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.62, 2.3, 14),
        accentMat
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 1.3, -0.5);
      barrel.castShadow = true;
      this.cannonGroup.add(barrel);
    }

    // Champion charge bar behind cannon
    const barBg = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.16, 0.34),
      new THREE.MeshBasicMaterial({ color: 0x0f172a })
    );
    barBg.position.set(0, 0.2, 1.45);
    this.cannonGroup.add(barBg);

    this.chargeBarFill.position.set(0, 0.24, 1.45);
    this.cannonGroup.add(this.chargeBarFill);
  }

  private buildGates(lvl: number): void {
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    for (const s of this.enemyShells) this.scene.remove(s.mesh);
    this.enemyShells = [];
    this.barricades = [];
    this.gates = [];
    let gid = 1;

    // Render 3D Tactical Arena Corridor Barriers (Twin Lanes, Center Bastion, S-Baffle, Triple Lanes)
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.55,
      metalness: 0.35,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.5,
    });
    for (const b of this.arena.barriers) {
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(b.halfW * 2, b.height, b.halfD * 2),
        wallMat
      );
      wall.position.set(b.x, b.height * 0.5, b.z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.worldGroup.add(wall);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(b.halfW * 2 + 0.14, 0.18, b.halfD * 2 + 0.14),
        capMat
      );
      cap.position.set(b.x, b.height + 0.06, b.z);
      this.worldGroup.add(cap);
    }

    // Spawn Destructible 3D Barricade only on open/baffle arenas so corridors stay navigable
    if (this.arena.id === "open" || this.arena.id === "staggered_baffles") {
      const barX = this.arena.id === "staggered_baffles" ? 2.1 : -1.9;
      const barZ = this.arena.id === "staggered_baffles" ? -4.2 : -2.0;
      const barMesh = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 1.35, 0.7),
        new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 })
      );
      barMesh.position.set(barX, 0.7, barZ);
      barMesh.castShadow = true;
      this.worldGroup.add(barMesh);
      this.barricades.push({
        x: barX,
        z: barZ,
        width: 2.6,
        hp: Math.round(14 + lvl * 4),
        destroyed: false,
        mesh: barMesh,
      });
    }

    const addGate = (
      x: number,
      z: number,
      width: number,
      op: "mul" | "add",
      value: number,
      kind: "positive" | "purple",
      moving = false,
      moveAmp = 0,
      moveSpeed = 1.2,
      movePhase = 0
    ) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const label = op === "mul" ? `x${value}` : `+${value}`;
      const tex = createGateTexture(label, kind);
      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(width, 2.1, 0.28),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92 })
      );
      pane.position.y = 1.1;
      g.add(pane);

      const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.6, roughness: 0.25 });
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.3, 0.36), postMat);
      pL.position.set(-width / 2, 1.15, 0);
      const pR = pL.clone();
      pR.position.x = width / 2;
      g.add(pL, pR);

      this.worldGroup.add(g);
      this.gates.push({
        id: gid++,
        x,
        baseX: x,
        z,
        width,
        op,
        value,
        moving,
        moveAmp,
        moveSpeed,
        movePhase,
        flash: 0,
        group: g,
      });
    };

    if (this.arena.id === "twin_lanes") {
      // Distinct Left & Right corridor multiplier combos
      addGate(-2.45, 4.6, 2.9, "mul", 2, "purple");
      addGate(2.45, 4.6, 2.9, "add", 3, "positive");
      addGate(-2.45, -1.6, 2.7, "add", 2, "positive");
      addGate(2.45, -1.6, 2.7, "mul", 3, "purple");
    } else if (this.arena.id === "center_island") {
      // Flanking left/right gates around the central bastion + moving upper booster
      addGate(-2.65, 0.2, 2.6, "mul", 2, "purple");
      addGate(2.65, 0.2, 2.6, "mul", 2, "purple");
      addGate(0, 5.2, 3.2, "add", 3, "positive", true, 1.6, 1.25, 0);
      addGate(0, -6.2, 3.0, "mul", 2, "positive", true, 2.0, 1.35, 1.2);
    } else if (this.arena.id === "staggered_baffles") {
      // S-maze corridor boosters
      addGate(-2.35, 4.8, 2.8, "mul", 2, "purple");
      addGate(2.35, -1.5, 2.8, "mul", 3, "purple");
      addGate(-2.15, -6.4, 2.7, "add", 3, "positive");
    } else if (this.arena.id === "triple_lanes") {
      // 3 parallel siege lanes, each with its own tactical multiplier
      addGate(-3.15, 4.5, 2.1, "mul", 2, "purple");
      addGate(0, 4.5, 2.1, "mul", 3, "purple");
      addGate(3.15, 4.5, 2.1, "add", 3, "positive");
      addGate(0, -6.8, 3.2, "mul", 2, "positive", true, 2.1, 1.4, 0.7);
    } else {
      const pattern = lvl % 3;
      if (pattern === 1) {
        addGate(2.0, 4.0, 3.3, "mul", 2, "purple");
        addGate(2.1, -0.2, 3.1, "mul", 3, "purple");
        addGate(-2.1, 3.2, 2.8, "add", 2, "positive");
        addGate(0, -4.6, 3.0, "mul", 2, "positive", true, 2.2, 1.35, 0.5);
      } else if (pattern === 2) {
        addGate(0, 4.2, 3.2, "mul", 2, "positive", true, 2.2, 1.25, 0);
        addGate(0, -0.6, 3.0, "mul", 3, "purple", true, 2.3, 1.5, Math.PI);
        addGate(2.0, -5.0, 2.8, "mul", 4, "purple");
      } else {
        addGate(2.0, 4.6, 3.2, "mul", 2, "purple");
        addGate(2.0, 0.6, 3.0, "mul", 2, "purple");
        addGate(2.1, -3.4, 2.9, "mul", 3, "purple");
        addGate(-2.1, 1.8, 2.8, "add", 3, "positive", true, 0.9, 1.4, 1);
      }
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
  }

  public startLoop(): void {
    this.handleResize();
    this.applySettings(loadGameSettings());
    this.cleanupContextRecovery = attachWebGLContextRecovery(
      this.canvas,
      () => this.setPaused(true),
      () => this.setPaused(false)
    );
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.max(0, (now - this.lastTimestamp) / 1000);
      this.lastTimestamp = now;
      if (!this.paused) {
        this.timestep.advance(rawDt, (stepDt) => this.update(stepDt));
      }
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.cleanupContextRecovery?.();
    this.unbindEvents();
    this.bluePool.dispose();
    this.redPool.dispose();
    this.yellowChampPool.dispose();
    this.particles.dispose();
    this.atmosphere.dispose();
    for (const m of this.pbrMaps) m.dispose();
    for (const r of this.oasisRivers) r.dispose();
    this.renderer.dispose();
  }

  public resetForConfig(config: MobControlConfig): void {
    this.config = config;
    this.bluePool.setColors(config.unitBodyColor, config.unitHeadColor);
    this.rebuildCannonMesh();

    this.phase = "ready";
    this.cannonX = 0;
    this.targetCannonX = 0;
    this.fireAccumulator = 0;
    this.championCharge = 35;
    this.ultiCharge = 35;
    this.cannonRecoil = 0;
    this.units = [];
    this.nextUnitId = 1;
    this.runCoins = 0;
    this.score = 0;
    this.shakeTime = 0;
    this.fortressHitFlash = 0;
    this.enemySpawnTimer = 0.5;
    this.enemyChampionTimer = 4.5;
    this.waveIndex = 0;
    this.particles.clear();

    const lvl = Math.max(1, config.levelNumber);
    this.arena = getMobArenaForLevel(lvl);
    const ddaMult = computeDdaMultiplier(loadDdaHistory());
    this.fortressMaxHp = Math.round(
      (250 + lvl * 135 + Math.pow(lvl, 1.45) * 32) *
        this.arena.fortressHpScale *
        ddaMult
    );
    this.fortressHp = this.fortressMaxHp;
    this.fortressGroup.visible = true;
    this.fortressBadge.sprite.visible = true;
    this.updateFortressBadge();

    this.buildGates(lvl);
    this.spawnEnemyWave(Math.min(20, 6 + Math.floor(lvl * 1.35)));
    this.emitHud(true);
  }

  public updateReadyConfig(config: MobControlConfig): void {
    this.config = config;
    this.bluePool.setColors(config.unitBodyColor, config.unitHeadColor);
    this.rebuildCannonMesh();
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
    this.emitHud(true);
  }

  public triggerUltimate(): boolean {
    if (this.ultiCharge < 100 || this.phase !== "running") return false;
    this.ultiCharge = 0;
    soundEngine.playExplosion();
    soundEngine.playPowerUp();
    this.triggerShake(0.5, 0.35);

    const strikeDamage = Math.max(8, Math.round(12 * this.config.unitPower));
    for (const u of this.units) {
      if (u.team === "red" && u.hp > 0) {
        u.hp = Math.max(0, u.hp - strikeDamage);
        if (u.hp <= 0) {
          this.score += u.isChampion ? 180 : 12;
          this.runCoins += u.isChampion ? 10 : 1;
          this.particles.spawnBurst(u.x, 1, u.z, 0xf97316, 6, 7);
        }
      }
    }

    const fortDmg = Math.max(25, Math.round(this.fortressMaxHp * 0.18));
    this.fortressHp = Math.max(0, this.fortressHp - fortDmg);
    this.fortressHitFlash = 0.25;
    this.updateFortressBadge();
    this.score += 300;

    for (let i = 0; i < 5; i++) {
      this.particles.spawnExplosion((i - 2) * 1.8, 1.5, -8 + (i % 2) * 6);
    }
    this.particles.spawnPopup(0, 4.5, -2, "HAVA SALDIRISI!", "#fde047", 1.35);

    if (this.fortressHp <= 0) {
      this.finishRun(true);
    } else {
      this.emitHud(true);
    }
    return true;
  }

  private updateFortressBadge(): void {
    drawBadgeCanvas(
      this.fortressBadge.canvas,
      `KIZIL KALE: ${Math.ceil(this.fortressHp)}`,
      "#b91c1c",
      "#ffffff"
    );
    this.fortressBadge.texture.needsUpdate = true;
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

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      this.keys.left = true;
      if (this.phase === "ready") this.startRun();
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      this.keys.right = true;
      if (this.phase === "ready") this.startRun();
    }
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") this.keys.left = false;
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") this.keys.right = false;
  };

  private beginDrag(clientX: number): void {
    try {
      soundEngine.unlock();
    } catch {
      // ignore
    }
    this.pointerActive = true;
    this.pointerStartX = clientX;
    this.cannonStartX = this.targetCannonX;
    if (this.phase === "ready") this.startRun();
  }
  private moveDrag(clientX: number): void {
    if (!this.pointerActive) return;
    if (this.phase !== "running" && this.phase !== "ready") return;
    const dx = clientX - this.pointerStartX;
    const nextX =
      this.cannonStartX +
      (dx / Math.max(180, this.width * 0.72)) * 8.2 * this.dragSensitivity;
    this.targetCannonX = Math.max(-3.6, Math.min(3.6, nextX));
    if (this.phase === "ready" && Math.abs(dx) > 4) this.startRun();
  }
  private endDrag(): void {
    this.pointerActive = false;
    this.activeTouchId = null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    this.beginDrag(e.clientX);
  };
  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    this.moveDrag(e.clientX);
  };
  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    this.endDrag();
  };

  private onTouchStart = (e: TouchEvent): void => {
    if (e.touches.length === 0) return;
    e.preventDefault();
    const t = e.touches[0];
    this.activeTouchId = t.identifier;
    this.beginDrag(t.clientX);
  };
  private onTouchMove = (e: TouchEvent): void => {
    if (!this.pointerActive || e.touches.length === 0) return;
    if (this.phase === "running" || this.phase === "ready") e.preventDefault();
    let t = e.touches[0];
    if (this.activeTouchId !== null) {
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === this.activeTouchId) {
          t = e.touches[i];
          break;
        }
      }
    }
    this.moveDrag(t.clientX);
  };
  private onTouchEnd = (): void => {
    this.endDrag();
  };

  private triggerShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private countTeam(team: "blue" | "red"): number {
    let n = 0;
    for (const u of this.units) if (u.team === team) n++;
    return n;
  }

  private spawnBlueUnit(isChampion: boolean, xOffset = 0): void {
    if (!isChampion && this.countTeam("blue") >= MAX_BLUE_UNITS) return;
    const hp = isChampion
      ? Math.round(20 * this.config.unitPower)
      : Math.max(1, Math.round(1.5 * this.config.unitPower));
    this.units.push({
      id: this.nextUnitId++,
      team: "blue",
      x: Math.max(-3.9, Math.min(3.9, this.cannonX + xOffset + (Math.random() - 0.5) * 0.3)),
      z: CANNON_Z - 1.6,
      vx: (Math.random() - 0.5) * 0.4,
      vz: isChampion ? -5.0 : -6.6 - Math.random() * 0.8,
      hp,
      maxHp: hp,
      isChampion,
      radius: isChampion ? 0.95 : 0.45,
      passedGates: new Set<number>(),
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private spawnEnemyWave(count: number): void {
    const existing = this.countTeam("red");
    const toSpawn = Math.min(count, Math.max(0, MAX_RED_UNITS - existing));
    const lanes = this.arena.spawnLaneXs;
    const laneCenter = lanes[this.waveIndex % lanes.length];
    const spread = lanes.length >= 3 ? 1.1 : 1.7;
    for (let i = 0; i < toSpawn; i++) {
      const hp = Math.max(1, Math.round(1.3 + this.config.levelNumber * 0.15));
      this.units.push({
        id: this.nextUnitId++,
        team: "red",
        x: Math.max(-3.8, Math.min(3.8, laneCenter + (Math.random() - 0.5) * spread)),
        z: FORTRESS_Z + 1.8 + Math.random() * 1.4,
        vx: (Math.random() - 0.5) * 0.3,
        vz: 3.1 + Math.random() * 0.7 + Math.min(1.4, this.config.levelNumber * 0.08),
        hp,
        maxHp: hp,
        isChampion: false,
        radius: 0.45,
        passedGates: new Set<number>(),
        bobPhase: Math.random() * Math.PI * 2,
      });
    }
    this.waveIndex++;
  }

  private spawnEnemyChampion(): void {
    const lvl = this.config.levelNumber;
    const lanes = this.arena.spawnLaneXs;
    const laneX = lanes[Math.floor(Math.random() * lanes.length)];
    const hp = Math.round(
      (25 + lvl * 18 + Math.pow(lvl, 1.3) * 4) * this.arena.fortressHpScale
    );
    this.units.push({
      id: this.nextUnitId++,
      team: "red",
      x: Math.max(-3.4, Math.min(3.4, laneX + (Math.random() - 0.5) * 0.8)),
      z: FORTRESS_Z + 2.0,
      vx: 0,
      vz: 2.35 + Math.min(1.6, lvl * 0.08),
      hp,
      maxHp: hp,
      isChampion: true,
      radius: 1.05,
      passedGates: new Set<number>(),
      bobPhase: 0,
    });
  }

  private update(dt: number): void {
    this.elapsedTime += dt;
    this.particles.update(dt);
    this.atmosphere.update(dt, 0);
    for (const r of this.oasisRivers) r.update(dt);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }
    if (this.fortressHitFlash > 0) this.fortressHitFlash = Math.max(0, this.fortressHitFlash - dt);
    if (this.cannonRecoil > 0) this.cannonRecoil = Math.max(0, this.cannonRecoil - dt * 8);

    for (const gate of this.gates) {
      if (gate.moving) {
        gate.x =
          gate.baseX +
          Math.sin(this.elapsedTime * gate.moveSpeed + gate.movePhase) * gate.moveAmp;
        gate.group.position.x = gate.x;
      }
      if (gate.flash > 0) {
        gate.flash = Math.max(0, gate.flash - dt * 5);
        gate.group.scale.setScalar(1 + gate.flash * 0.08);
      }
    }

    if (this.phase === "running") {
      this.updateRunning(dt);
    }

    this.syncMeshes();
    this.emitHud(false);
  }

  private updateRunning(dt: number): void {
    const keySpeed = 7.8;
    if (this.keys.left) this.targetCannonX = Math.max(-3.6, this.targetCannonX - keySpeed * dt);
    if (this.keys.right) this.targetCannonX = Math.min(3.6, this.targetCannonX + keySpeed * dt);
    this.cannonX += (this.targetCannonX - this.cannonX) * Math.min(1, dt * 14);

    const effectiveRate = this.config.fireRate * this.config.cannonFireRateMult;
    this.fireAccumulator += dt * effectiveRate;
    this.ultiCharge = Math.min(100, this.ultiCharge + dt * 6.0);

    while (this.fireAccumulator >= 1) {
      this.fireAccumulator -= 1;
      if (this.config.cannonBarrels === 2) {
        this.spawnBlueUnit(false, -0.5);
        this.spawnBlueUnit(false, 0.5);
      } else {
        this.spawnBlueUnit(false, 0);
      }
      this.cannonRecoil = 1;
      this.championCharge = Math.min(
        100,
        this.championCharge + 3.2 * this.config.championChargeMult
      );

      if (this.championCharge >= 100) {
        this.championCharge = 0;
        this.spawnBlueUnit(true, 0);
        soundEngine.playPowerUp();
        this.particles.spawnBurst(this.cannonX, 1.4, CANNON_Z - 1.5, 0xfacc15, 18, 8);
        this.particles.spawnPopup(this.cannonX, 3.2, CANNON_Z - 2, "DEV ŞAMPİYON!", "#fde047", 1.15);
      }
    }

    this.enemySpawnTimer -= dt;
    if (this.enemySpawnTimer <= 0) {
      this.spawnEnemyWave(Math.min(28, 6 + Math.floor(this.config.levelNumber * 1.4)));
      this.enemySpawnTimer = Math.max(1.65, 3.5 - this.config.levelNumber * 0.1);
    }

    this.enemyChampionTimer -= dt;
    if (this.enemyChampionTimer <= 0) {
      this.spawnEnemyChampion();
      this.enemyChampionTimer = Math.max(4.5, 9.2 - this.config.levelNumber * 0.24);
    }

    // Enemy Counter-Cannon firing red explosive shells from Kızıl Kale!
    this.enemyCannonTimer -= dt;
    if (this.enemyCannonTimer <= 0 && this.fortressHp > 0) {
      this.enemyCannonTimer = Math.max(1.9, 4.4 - this.config.levelNumber * 0.12);
      const sx = (Math.random() - 0.5) * 6.2;
      const shellMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0xef4444,
          emissive: 0xf97316,
          emissiveIntensity: 0.85,
        })
      );
      shellMesh.position.set(sx, 1.0, FORTRESS_Z + 1.5);
      this.scene.add(shellMesh);
      this.enemyShells.push({ x: sx, z: FORTRESS_Z + 1.5, mesh: shellMesh });
    }

    const shellSpeed = 11.5 + Math.min(6, this.config.levelNumber * 0.3);
    for (let i = this.enemyShells.length - 1; i >= 0; i--) {
      const sh = this.enemyShells[i];
      sh.z += shellSpeed * dt;
      sh.mesh.position.z = sh.z;
      let exploded = sh.z > DEFENSE_Z;
      for (const u of this.units) {
        if (u.team === "blue" && u.hp > 0 && Math.abs(u.z - sh.z) < 1.1 && Math.abs(u.x - sh.x) < 1.1) {
          u.hp = Math.max(0, u.hp - 3);
          exploded = true;
        }
      }
      if (exploded) {
        this.particles.spawnExplosion(sh.x, 0.9, sh.z);
        this.scene.remove(sh.mesh);
        this.enemyShells.splice(i, 1);
      }
    }

    // Blue units smashing Destructible 3D Barricades!
    for (const bar of this.barricades) {
      if (bar.destroyed) continue;
      for (const u of this.units) {
        if (
          u.team === "blue" &&
          u.hp > 0 &&
          Math.abs(u.z - bar.z) < 0.9 &&
          Math.abs(u.x - bar.x) < bar.width * 0.52
        ) {
          bar.hp -= u.isChampion ? 5 : 1;
          u.hp = Math.max(0, u.hp - (u.isChampion ? 1 : u.hp));
          this.particles.spawnBurst(u.x, 0.8, bar.z, 0xd97706, 4, 6);
          if (bar.hp <= 0) {
            bar.destroyed = true;
            bar.mesh.visible = false;
            const barGold = Math.round(25 + this.config.levelNumber * 8);
            this.runCoins += barGold;
            this.score += 150 + this.config.levelNumber * 25;
            soundEngine.playExplosion();
            this.particles.spawnExplosion(bar.x, 1.0, bar.z);
            this.particles.spawnPopup(
              bar.x,
              2.8,
              bar.z,
              `BARİKAT YIKILDI! +${barGold}`,
              "#fde047",
              1.1
            );
            break;
          }
        }
      }
    }

    const newlySpawned: MobUnit3D[] = [];
    let currentBlueCount = this.countTeam("blue");

    for (const u of this.units) {
      u.x += u.vx * dt;
      u.z += u.vz * dt;

      if (u.team === "blue" && u.z < -7.5) {
        u.x += (0 - u.x) * dt * 1.8;
      }

      if (this.arena.barriers.length > 0) {
        const slid = resolveBarrierSlide(
          u.x,
          u.z,
          u.radius * 0.75,
          this.arena.barriers,
          ARENA_HALF_W
        );
        u.x = slid.x;
        u.z = slid.z;
      }

      if (u.x < -ARENA_HALF_W + 0.5) {
        u.x = -ARENA_HALF_W + 0.5;
        u.vx = Math.abs(u.vx) * 0.5;
      } else if (u.x > ARENA_HALF_W - 0.5) {
        u.x = ARENA_HALF_W - 0.5;
        u.vx = -Math.abs(u.vx) * 0.5;
      }

      if (u.team === "blue") {
        for (const gate of this.gates) {
          if (u.passedGates.has(gate.id)) continue;
          if (Math.abs(u.z - gate.z) < 0.65 && Math.abs(u.x - gate.x) < gate.width * 0.5) {
            u.passedGates.add(gate.id);
            gate.flash = 1;

            const clones = gate.op === "mul" ? gate.value - 1 : gate.value;
            const allowed = Math.min(clones, Math.max(0, MAX_BLUE_UNITS - currentBlueCount));

            for (let c = 0; c < allowed; c++) {
              currentBlueCount++;
              newlySpawned.push({
                id: this.nextUnitId++,
                team: "blue",
                x: Math.max(-4.0, Math.min(4.0, u.x + (Math.random() - 0.5) * 0.8)),
                z: u.z + (Math.random() - 0.5) * 0.5,
                vx: (Math.random() - 0.5) * 0.5,
                vz: u.vz,
                hp: u.hp,
                maxHp: u.maxHp,
                isChampion: false,
                radius: 0.45,
                passedGates: new Set(u.passedGates),
                bobPhase: Math.random() * Math.PI * 2,
              });
            }
            if (allowed < clones) {
              u.hp += (clones - allowed) * this.config.unitPower;
              u.maxHp = Math.max(u.maxHp, u.hp);
            }
            this.score += clones * 4;
          }
        }
      }
    }

    for (const n of newlySpawned) this.units.push(n);

    // Real-time 3D clashes
    const blues = this.units.filter((u) => u.team === "blue" && u.hp > 0);
    const reds = this.units.filter((u) => u.team === "red" && u.hp > 0);

    for (const b of blues) {
      if (b.hp <= 0) continue;
      for (const r of reds) {
        if (r.hp <= 0) continue;
        const dx = b.x - r.x;
        const dz = b.z - r.z;
        const minDist = b.radius + r.radius;
        if (dx * dx + dz * dz < minDist * minDist) {
          const dRed = Math.min(r.hp, b.hp * 1.05);
          const dBlue = Math.min(b.hp, r.hp);
          r.hp -= dRed;
          b.hp -= dBlue;

          if (r.hp <= 0) {
            const lvl = this.config.levelNumber;
            const champGold = Math.round(14 + lvl * 4);
            this.score += r.isChampion ? 180 + lvl * 25 : 12 + lvl * 2;
            this.runCoins += r.isChampion ? champGold : Math.max(1, Math.round(1 + lvl * 0.35));
            soundEngine.playClashPop();
            this.particles.spawnBurst(
              r.x,
              0.9,
              r.z,
              r.isChampion ? 0xfacc15 : 0xef4444,
              r.isChampion ? 16 : 4,
              7
            );
            if (r.isChampion) {
              this.particles.spawnPopup(
                r.x,
                2.8,
                r.z,
                `DEV ŞAMPİYON! +${champGold}`,
                "#fde047",
                1.05
              );
              this.triggerShake(0.3, 0.2);
            }
          }
          if (b.hp <= 0) {
            this.particles.spawnBurst(b.x, 0.8, b.z, 0x38bdf8, 4, 6);
            break;
          }
        }
      }
    }

    for (const u of this.units) {
      if (u.hp <= 0) continue;
      if (u.team === "blue" && u.z <= FORTRESS_Z + 1.4) {
        const dmg = Math.max(1, Math.round(u.hp * (u.isChampion ? 1.8 : 1.1)));
        this.fortressHp = Math.max(0, this.fortressHp - dmg);
        this.fortressHitFlash = 0.08;
        this.updateFortressBadge();
        this.score += dmg * 8;
        this.runCoins += u.isChampion ? 5 : 1;
        u.hp = 0;
        soundEngine.playClashPop();
        this.particles.spawnBurst(u.x, 1.5, FORTRESS_Z + 1.2, 0x38bdf8, 5, 7);
        this.triggerShake(0.12, 0.06);

        if (this.fortressHp <= 0) {
          this.finishRun(true);
          return;
        }
      } else if (u.team === "red" && u.z >= DEFENSE_Z) {
        this.finishRun(false);
        return;
      }
    }

    this.units = this.units.filter((u) => u.hp > 0);
  }

  private syncMeshes(): void {
    // Cannon position & recoil
    this.cannonGroup.position.set(this.cannonX, 0, CANNON_Z + this.cannonRecoil * 0.35);
    this.chargeBarFill.scale.x = Math.max(0.05, this.championCharge / 100);

    // Fortress hit flash scale & clean lobby badge visibility
    this.fortressGroup.scale.setScalar(this.fortressHitFlash > 0 ? 1.04 : 1.0);
    this.fortressBadge.sprite.visible =
      this.fortressHp > 0 && this.phase !== "ready";

    // Partition units into our 3 InstancedMesh soldier pools!
    const bluePoses: SoldierPose[] = [];
    const redPoses: SoldierPose[] = [];
    const yellowPoses: SoldierPose[] = [];

    for (const u of this.units) {
      const pose: SoldierPose = {
        x: u.x,
        y: 0,
        z: u.z,
        scale: u.isChampion ? 1.95 : 0.78,
        rotY: u.team === "blue" ? 0 : Math.PI,
        leanZ: 0,
        stridePhase: this.elapsedTime * 11 + u.bobPhase,
        hasWeapon: u.team === "blue",
      };
      if (u.team === "blue") bluePoses.push(pose);
      else if (u.isChampion) yellowPoses.push(pose);
      else redPoses.push(pose);
    }

    this.bluePool.updatePoses(bluePoses);
    this.redPool.updatePoses(redPoses);
    this.yellowChampPool.updatePoses(yellowPoses);

    // Camera (Cinematic 3D Hero Orbit on Entry Screen, swoops to Isometric Arena on Start!)
    if (this.phase === "ready") {
      const orbit = Math.sin(this.elapsedTime * 0.42) * 0.55;
      const desiredX = Math.sin(orbit) * 11.5;
      const desiredY = 12.5 + Math.sin(this.elapsedTime * 0.65) * 0.9;
      const desiredZ = 18.5 + Math.cos(orbit) * 3.5;
      this.camera.position.x += (desiredX - this.camera.position.x) * 0.06;
      this.camera.position.y += (desiredY - this.camera.position.y) * 0.06;
      this.camera.position.z += (desiredZ - this.camera.position.z) * 0.06;
      this.camera.lookAt(0, 1.2, 1.5);
    } else {
      const sx =
        this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
      const sy =
        this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
      this.camera.position.x += (sx - this.camera.position.x) * 0.14;
      this.camera.position.y += (23 + sy - this.camera.position.y) * 0.12;
      this.camera.position.z += (21.5 - this.camera.position.z) * 0.12;
      this.camera.lookAt(0, 0, -1.5);
    }
  }

  private finishRun(won: boolean): void {
    if (this.phase === "victory" || this.phase === "defeat") return;
    this.phase = won ? "victory" : "defeat";

    if (won) {
      soundEngine.playVictory();
      this.fortressGroup.visible = false;
      this.fortressBadge.sprite.visible = false;
      this.particles.spawnExplosion(0, 2.0, FORTRESS_Z);
      this.particles.spawnConfetti(0, 3, -4, 80);
      this.triggerShake(0.5, 0.35);
    } else {
      soundEngine.playDefeat();
      this.triggerShake(0.4, 0.3);
    }

    const survivingBlue = this.countTeam("blue");
    const lvl = this.config.levelNumber;
    const baseReward = won
      ? Math.round(65 + lvl * 30 + Math.pow(lvl, 1.42) * 12)
      : Math.round(20 + lvl * 9 + Math.pow(lvl, 1.25) * 3);
    const bonusMultiplier = won
      ? survivingBlue >= 80
        ? 3
        : survivingBlue >= 35
        ? 2
        : 1.5
      : 1;

    const totalCoinsEarned = Math.max(
      this.runCoins,
      Math.round(
        (baseReward + this.runCoins) *
          bonusMultiplier *
          this.config.incomeMultiplier
      )
    );
    const finalScore = Math.round(
      this.score + (won ? 400 + survivingBlue * 15 : 0)
    );
    this.score = finalScore;

    this.emitHud(true);
    this.callbacks.onRunComplete({
      won,
      levelNumber: this.config.levelNumber,
      isEndless: this.config.levelNumber > 20,
      survivingSquad: won ? survivingBlue : 0,
      runCoinsCollected: this.runCoins,
      levelBaseReward: baseReward,
      bonusMultiplier,
      incomeMultiplier: this.config.incomeMultiplier,
      totalCoinsEarned,
      score: finalScore,
    });
  }

  private emitHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 75) return;
    this.lastHudEmit = now;

    const progress = Math.max(
      0,
      Math.min(1, 1 - this.fortressHp / Math.max(1, this.fortressMaxHp))
    );

    this.callbacks.onHudUpdate({
      phase: this.phase,
      levelNumber: this.config.levelNumber,
      isEndless: this.config.levelNumber > 20,
      progress,
      squadCount: this.countTeam("blue"),
      runCoins: this.runCoins,
      score: this.score,
      enemyHp: Math.ceil(this.fortressHp),
      enemyMaxHp: this.fortressMaxHp,
      enemyName: "KIZIL KALE",
      isBossLevel: true,
      bonusMultiplier: 1,
      hasShield: false,
      magnetSeconds: 0,
      powerBoostSeconds: 0,
      comboCount: 0,
      ultiCharge: Math.floor(this.ultiCharge),
      biomeName: "Kanyon Arenası",
      routeName: this.arena.nameTr,
      routeNameEn: this.arena.nameEn,
    });
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
