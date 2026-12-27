import * as THREE from "three";
import { soundEngine } from "@/audio/soundEngine";
import type { GamePhase, HudSnapshot, PlayerConfig, RunSummary } from "../types";
import {
  getBiomeForLevel,
  getWeaponTier,
  type BiomeConfig,
} from "./biomes";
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
  getRunnerRouteForLevel,
  isRunnerSplitGapAt,
  sampleRunnerRoadCenter,
  sampleRunnerRoadHalfWidth,
  type RunnerRouteProfile,
} from "../core/routes";
import { ParticleSystem3D } from "./particles3d";
import {
  AmbientAtmosphere3D,
  applyProceduralHDRI,
  createProceduralPBRSurface,
  createReflectiveWater,
  createVolumetricBeam,
  type PBRSurfaceMaps,
  type SkyPreset,
} from "./pbrPipeline";
import { SoldierPool3D, type SoldierPose } from "./soldierPool";
import {
  createBadgeSprite,
  createCheckeredTexture,
  createGateTexture,
  createRoadTexture,
  drawBadgeCanvas,
  drawGateCanvas,
} from "./textures";

interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onRunComplete: (summary: RunSummary) => void;
}

interface Bullet3D {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  life: number;
  isLaser: boolean;
  color: THREE.Color;
}

interface ShootableGateHalf {
  op: "add" | "mul" | "div" | "mystery";
  value: number; // for "add", negative values represent -X and shooting increases value toward +X!
  mesh: THREE.Mesh;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  hitAccumulator: number;
}

interface GatePair3D {
  z: number; // negative world Z
  baseX: number;
  left: ShootableGateHalf;
  right: ShootableGateHalf;
  group: THREE.Group;
  moving: boolean;
  moveSpeed: number;
  moveAmp: number;
  movePhase: number;
  offsetX: number;
  triggered: boolean;
}

interface Barrel3D {
  kind: "weapon" | "explosive";
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  group: THREE.Group;
  badgeCanvas: HTMLCanvasElement;
  badgeTexture: THREE.CanvasTexture;
}

interface Saw3D {
  x: number;
  baseX: number;
  z: number;
  moving: boolean;
  moveSpeed: number;
  moveAmp: number;
  movePhase: number;
  damage: number;
  hitCooldown: number;
  mesh: THREE.Group;
}

interface Patrol3D {
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  rewardCoins: number;
  defeated: boolean;
  badge: {
    sprite: THREE.Sprite;
    canvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
  };
}

interface SkillPedestal3D {
  z: number;
  baseX: number;
  triggered: boolean;
  leftKind: "rapid" | "shield" | "squad" | "gold";
  rightKind: "rapid" | "shield" | "squad" | "gold";
  group: THREE.Group;
}

interface Orb3D {
  kind: "mystery" | "shield" | "magnet" | "coin";
  x: number;
  z: number;
  value: number;
  collected: boolean;
  bobPhase: number;
  mesh: THREE.Object3D;
}

interface BonusStair3D {
  z: number;
  multiplier: number;
  unitCost: number;
  reached: boolean;
  index: number;
  colorHex: number;
}

interface BossAttackLane {
  laneX: number; // world X center
  halfWidth: number;
  telegraphTimer: number; // counts down from 1.15s to 0, then fires!
  fired: boolean;
  projectileZ: number;
  warningMesh: THREE.Mesh;
  projectileMesh: THREE.Mesh;
}

const ROAD_HALF_W = 4.2;
const MAX_BULLETS = 260;

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Runner3DEngine {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private callbacks: EngineCallbacks;

  private playerPool: SoldierPool3D;
  private enemyPool: SoldierPool3D;
  private particles: ParticleSystem3D;

  // Instanced bullets
  private bulletMesh: THREE.InstancedMesh;
  private bullets: Bullet3D[] = [];
  private bulletCursor = 0;
  private dummy = new THREE.Object3D();

  // Dynamic level group
  private worldGroup = new THREE.Group();
  private heroGroup = new THREE.Group();
  private shieldDome: THREE.Mesh;
  private crowdBadge: {
    sprite: THREE.Sprite;
    canvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
  };

  // Special Hero state
  private heroShieldCharges = 0;
  private heroSkillTimer = 2.2;
  private hitVignetteTimer = 0;

  // Boss 3D object
  private bossGroup: THREE.Group | null = null;
  private bossBadge: {
    sprite: THREE.Sprite;
    canvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
  } | null = null;
  private bossHp = 100;
  private bossMaxHp = 100;
  private bossZ = -180;
  private bossHitFlash = 0;
  private bossAttackTimer = 1.6;
  private bossAttacks: BossAttackLane[] = [];
  private bossPhase2Triggered = false;

  // Entities
  private gates: GatePair3D[] = [];
  private barrels: Barrel3D[] = [];
  private saws: Saw3D[] = [];
  private patrols: Patrol3D[] = [];
  private pedestals: SkillPedestal3D[] = [];
  private orbs: Orb3D[] = [];
  private bonusStairs: BonusStair3D[] = [];

  // Loop & state
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private lastHudEmit = 0;
  private width = 390;
  private height = 693;

  private config: PlayerConfig;
  private biome: BiomeConfig;
  private route: RunnerRouteProfile = getRunnerRouteForLevel(1, 145);
  private splitGapHitCooldown = 0;
  private phase: GamePhase = "ready";
  private trackLength = 170;
  private runSpeed = 12.5;
  private baseReward = 50;

  // Player state
  private playerZ = 0; // goes negative as player runs forward
  private playerX = 0; // -3.4 to +3.4
  private targetX = 0;
  private playerLean = 0;
  private squadCount = 5;
  private weaponTier = 1;
  private fireCooldown = 0;
  private rapidFireTimer = 0;
  private runCoins = 0;
  private score = 0;
  private bonusMultiplier = 1;
  private hasShield = false;
  private magnetTimer = 0;
  private powerBoostTimer = 0;
  private comboCount = 0;
  private ultiCharge = 45;

  // Shake
  private shakeTime = 0;
  private shakeIntensity = 0;

  // Input
  private pointerActive = false;
  private pointerStartX = 0;
  private playerStartX = 0;
  private activeTouchId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private keys = { left: false, right: false };

  // Lights & 12-Layer PBR Pipeline
  private ambientLight: THREE.AmbientLight;
  private dirLight: THREE.DirectionalLight;
  private atmosphere: AmbientAtmosphere3D;
  private roadPbr: PBRSurfaceMaps;
  private sideWaters: { mesh: THREE.Mesh; update: (dt: number) => void; dispose: () => void }[] = [];
  private paused = false;
  private timestep = new FixedTimestepAccumulator();
  private dragSensitivity = 1.0;
  private reducedMotion = false;
  private cleanupContextRecovery: (() => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    config: PlayerConfig,
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.config = config;
    this.biome = getBiomeForLevel(config.levelNumber);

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
    this.camera = new THREE.PerspectiveCamera(52, 9 / 16, 0.5, 220);

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
    this.scene.add(this.ambientLight);

    this.dirLight = new THREE.DirectionalLight(0xfffbeb, 1.38);
    this.dirLight.position.set(12, 26, 16);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.bias = -0.0008;
    this.dirLight.shadow.normalBias = 0.04;
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 90;
    const d = 18;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    this.roadPbr = createProceduralPBRSurface("asphalt", 1, 20);
    this.atmosphere = new AmbientAtmosphere3D(this.scene, 95, 22, 42, 14, 0xfef3c7);

    this.scene.add(this.worldGroup);
    this.scene.add(this.heroGroup);

    // 3D Articulated Soldier Pools
    this.playerPool = new SoldierPool3D(
      this.scene,
      140,
      config.unitBodyColor,
      config.unitHeadColor
    );
    this.enemyPool = new SoldierPool3D(this.scene, 140, 0xdc2626, 0xf87171);
    this.particles = new ParticleSystem3D(this.scene);

    // Instanced Bullet Pool
    const bGeom = new THREE.BoxGeometry(0.16, 0.16, 0.85);
    const bMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.bulletMesh = new THREE.InstancedMesh(bGeom, bMat, MAX_BULLETS);
    this.bulletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulletMesh.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets.push({
        active: false,
        x: 0,
        y: -30,
        z: 0,
        vx: 0,
        vz: -40,
        damage: 1,
        life: 0,
        isLaser: false,
        color: new THREE.Color(0xfde047),
      });
      this.bulletMesh.setMatrixAt(i, zero);
      this.bulletMesh.setColorAt(i, new THREE.Color(0xfde047));
    }
    this.bulletMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.bulletMesh);

    // Protective 3D Shield Dome
    const domeGeom = new THREE.SphereGeometry(2.3, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    this.shieldDome = new THREE.Mesh(domeGeom, domeMat);
    this.shieldDome.visible = false;
    this.scene.add(this.shieldDome);

    // Floating Crowd Count Badge
    this.crowdBadge = createBadgeSprite("5", "#0284c7", "#ffffff", 180, 74);
    this.crowdBadge.sprite.scale.set(2.2, 0.9, 1);
    this.scene.add(this.crowdBadge.sprite);

    this.resetForConfig(config);
    this.bindEvents();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.timestep.reset();
  }

  public applySettings(settings: GameSettings): void {
    this.dragSensitivity = settings.dragSensitivity;
    this.reducedMotion = settings.reducedMotion;
    this.renderer.setPixelRatio(getEffectiveDpr(settings.quality));
    this.renderer.shadowMap.enabled = settings.quality !== "low";
    this.dirLight.castShadow = settings.quality !== "low";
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
    this.clearWorld();
    this.playerPool.dispose();
    this.enemyPool.dispose();
    this.particles.dispose();
    this.atmosphere.dispose();
    this.roadPbr.dispose();
    for (const w of this.sideWaters) w.dispose();
    this.scene.remove(this.bulletMesh);
    this.bulletMesh.geometry.dispose();
    (this.bulletMesh.material as THREE.Material).dispose();
    this.scene.remove(this.shieldDome);
    this.shieldDome.geometry.dispose();
    (this.shieldDome.material as THREE.Material).dispose();
    this.scene.remove(this.crowdBadge.sprite);
    this.crowdBadge.texture.dispose();
    this.crowdBadge.sprite.material.dispose();
    this.renderer.dispose();
  }

  private clearWorld(): void {
    for (const atk of this.bossAttacks) {
      this.scene.remove(atk.warningMesh);
      this.scene.remove(atk.projectileMesh);
    }
    this.bossAttacks = [];

    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
    }
    this.gates = [];
    this.barrels = [];
    this.saws = [];
    this.patrols = [];
    this.pedestals = [];
    this.orbs = [];
    this.bonusStairs = [];
    this.bossGroup = null;
    this.bossBadge = null;

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets[i].active = false;
      this.bulletMesh.setMatrixAt(i, zero);
    }
    this.bulletMesh.instanceMatrix.needsUpdate = true;
  }

  public resetForConfig(config: PlayerConfig): void {
    this.config = config;
    this.biome = getBiomeForLevel(config.levelNumber);
    this.playerPool.setColors(config.unitBodyColor, config.unitHeadColor);

    this.phase = "ready";
    this.playerZ = 0;
    this.playerX = 0;
    this.targetX = 0;
    this.playerLean = 0;
    this.squadCount = config.startingSquad;
    this.weaponTier = 1;
    this.fireCooldown = 0;
    this.rapidFireTimer = 0;
    this.runCoins = 0;
    this.score = 0;
    this.bonusMultiplier = 1;
    this.hasShield = false;
    this.magnetTimer = 0;
    this.powerBoostTimer = 0;
    this.comboCount = 0;
    this.ultiCharge = 45;
    this.shakeTime = 0;
    this.bossHitFlash = 0;
    this.bossPhase2Triggered = false;
    this.hitVignetteTimer = 0;
    this.heroShieldCharges = config.heroId === "tank" || !config.heroId ? 2 : 0;
    this.heroSkillTimer = 2.2;
    this.particles.clear();

    this.rebuildHeroMesh();
    this.buildLevel(config.levelNumber);
    this.updateCrowdBadge();
    this.emitHud(true);
  }

  private rebuildHeroMesh(): void {
    while (this.heroGroup.children.length > 0) {
      this.heroGroup.remove(this.heroGroup.children[0]);
    }
    const hid = this.config.heroId ?? "tank";
    const bodyHex = hid === "rocket" ? 0xdc2626 : hid === "knight" ? 0xca8a04 : 0x0284c7;
    const accentHex = hid === "rocket" ? 0xfb923c : hid === "knight" ? 0xfef08a : 0x7dd3fc;

    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, metalness: 0.35, roughness: 0.35 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.3,
      roughness: 0.25,
    });

    // Heroic oversized armored torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.95, 0.56), bodyMat);
    torso.position.y = 0.95;
    torso.castShadow = true;
    this.heroGroup.add(torso);

    // Shoulder pads
    const padL = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), accentMat);
    padL.position.set(-0.54, 1.25, 0);
    const padR = padL.clone();
    padR.position.x = 0.54;
    this.heroGroup.add(padL, padR);

    // Helmet + glowing visor
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), accentMat);
    head.position.y = 1.68;
    this.heroGroup.add(head);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.16, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    visor.position.set(0, 1.7, -0.32);
    this.heroGroup.add(visor);

    // Legs
    const legMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.5, 0.28), legMat);
    legL.position.set(-0.22, 0.25, 0);
    const legR = legL.clone();
    legR.position.x = 0.22;
    this.heroGroup.add(legL, legR);

    // Signature Hero Gear
    if (hid === "tank") {
      // Giant translucent front energy shield
      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 1.25, 0.12),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })
      );
      shield.position.set(0, 1.0, -0.58);
      this.heroGroup.add(shield);
    } else if (hid === "rocket") {
      // Shoulder-mounted 3D Rocket Launcher
      const launcher = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.22, 1.35, 10),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
      );
      launcher.rotation.x = Math.PI / 2;
      launcher.position.set(0.55, 1.35, -0.35);
      this.heroGroup.add(launcher);
    } else {
      // Golden Energy Greatsword
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 1.4, 0.26),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      blade.position.set(0.65, 1.25, -0.35);
      blade.rotation.x = -0.35;
      this.heroGroup.add(blade);
    }
  }

  public updateReadySquad(config: PlayerConfig): void {
    this.config = config;
    this.playerPool.setColors(config.unitBodyColor, config.unitHeadColor);
    this.rebuildHeroMesh();
    if (this.phase === "ready") {
      this.squadCount = config.startingSquad;
      this.updateCrowdBadge();
      this.emitHud(true);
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
    this.emitHud(true);
  }

  public triggerUltimate(): boolean {
    if (this.ultiCharge < 100) return false;
    if (this.phase !== "running" && this.phase !== "clashing") return false;

    this.ultiCharge = 0;
    soundEngine.playExplosion();
    soundEngine.playPowerUp();
    this.triggerShake(0.45, 0.38);

    // Clear saws, explosive barrels, and patrols up to 50 units ahead
    for (const b of this.barrels) {
      const dist = this.playerZ - b.z;
      if (!b.destroyed && dist >= -2 && dist <= 52) {
        if (b.kind === "weapon") {
          this.destroyBarrel(b);
        } else {
          b.destroyed = true;
          b.group.visible = false;
          this.particles.spawnExplosion(b.x, 1, b.z);
        }
      }
    }
    for (const s of this.saws) {
      const dist = this.playerZ - s.z;
      if (dist >= -2 && dist <= 52) {
        s.hitCooldown = 99;
        s.mesh.visible = false;
        this.particles.spawnExplosion(s.x, 1, s.z);
      }
    }
    for (const p of this.patrols) {
      const dist = this.playerZ - p.z;
      if (!p.defeated && dist >= -2 && dist <= 52) {
        p.defeated = true;
        p.badge.sprite.visible = false;
        this.runCoins += p.rewardCoins;
        this.score += p.maxHp * 20;
        this.particles.spawnExplosion(p.x, 1, p.z);
      }
    }

    // Blast Boss if in boss phase!
    if (this.phase === "clashing" && this.bossHp > 0) {
      const dmg = Math.max(25, Math.round(this.bossMaxHp * 0.25));
      this.bossHp = Math.max(0, this.bossHp - dmg);
      this.bossHitFlash = 0.25;
      this.particles.spawnExplosion(0, 2.5, this.bossZ);
      this.updateBossBadge();
    }

    const reinforce = 12 + Math.floor(this.config.levelNumber * 0.8);
    this.squadCount = Math.min(999, this.squadCount + reinforce);
    this.score += 240;
    this.updateCrowdBadge();

    for (let i = 0; i < 4; i++) {
      this.particles.spawnExplosion(
        (i - 1.5) * 2.2,
        1.5,
        this.playerZ - 10 - i * 4
      );
    }
    this.particles.spawnPopup(
      this.playerX,
      3.5,
      this.playerZ - 4,
      `METEOR YAĞMURU! +${reinforce}`,
      "#fde047",
      1.25
    );
    this.emitHud(true);
    return true;
  }

  private buildLevel(levelNumber: number): void {
    this.clearWorld();
    const lvl = Math.max(1, Math.floor(levelNumber));
    const rng = createRng(lvl * 7919 + 4242);

    this.scene.background = new THREE.Color(this.biome.skyColor);
    this.scene.fog = new THREE.Fog(this.biome.fogColor, 48, 165);
    this.ambientLight.color.setHex(this.biome.ambientColor);
    this.dirLight.color.setHex(this.biome.sunColor);

    const skyPreset: SkyPreset =
      this.biome.id === "ice"
        ? "glacial_twilight"
        : this.biome.id === "lava"
        ? "volcanic_night"
        : this.biome.id === "cyber"
        ? "cyber_neon"
        : "desert_sunset";
    applyProceduralHDRI(this.renderer, this.scene, skyPreset);
    this.atmosphere.setStyle(
      this.biome.id === "ice"
        ? 0xe0f2fe
        : this.biome.id === "lava"
        ? 0xfb923c
        : this.biome.id === "cyber"
        ? 0x22d3ee
        : 0xfde68a,
      this.biome.id === "lava" || this.biome.id === "cyber"
    );

    // Dispose previous reflective side canals
    for (const w of this.sideWaters) w.dispose();
    this.sideWaters = [];

    // Progressive difficulty + generous reward scaling + dynamic route topology
    this.trackLength = Math.min(340, 145 + (lvl - 1) * 10);
    this.route = getRunnerRouteForLevel(lvl, this.trackLength);
    this.splitGapHitCooldown = 0;
    this.runSpeed = Math.min(20.5, 11.2 + (lvl - 1) * 0.38);
    this.baseReward = Math.round(50 + lvl * 26 + Math.pow(lvl, 1.42) * 10);
    this.bossZ = -this.trackLength - 14;

    const totalLen = this.trackLength + 110;

    // 1. Ground Terrain Plane
    const groundGeom = new THREE.PlaneGeometry(140, totalLen + 60);
    const groundMat = new THREE.MeshStandardMaterial({
      color: this.biome.groundColor,
      roughness: 0.92,
    });
    const ground = new THREE.Mesh(groundGeom, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.05, -totalLen * 0.5 + 20);
    ground.receiveShadow = true;
    this.worldGroup.add(ground);

    // 2. Textured 3D Highway Deck (Classic straight OR dynamic curved / narrowing / split twin bridges!)
    const roadTex = createRoadTexture(
      this.biome.roadBase,
      this.biome.roadStripe,
      this.biome.id === "cyber"
    );
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      normalMap: this.roadPbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.roadPbr.roughnessMap,
      roughness: this.biome.slippery ? 0.16 : 0.82,
      metalness: this.biome.slippery ? 0.35 : 0.08,
    });

    const railMat = new THREE.MeshStandardMaterial({
      color: this.biome.railColor,
      emissive:
        this.biome.id === "cyber" || this.biome.id === "lava"
          ? this.biome.railColor
          : 0x000000,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });

    if (this.route.id === "classic") {
      roadTex.repeat.set(1, Math.round(totalLen / 12));
      this.roadPbr.normalMap.repeat.set(1, Math.round(totalLen / 10));
      this.roadPbr.roughnessMap.repeat.set(1, Math.round(totalLen / 10));
      const roadGeom = new THREE.BoxGeometry(ROAD_HALF_W * 2, 0.3, totalLen);
      const road = new THREE.Mesh(roadGeom, roadMat);
      road.position.set(0, -0.15, -totalLen * 0.5 + 15);
      road.receiveShadow = true;
      this.worldGroup.add(road);

      const railGeom = new THREE.BoxGeometry(0.35, 0.55, totalLen);
      const railL = new THREE.Mesh(railGeom, railMat);
      railL.position.set(-ROAD_HALF_W - 0.18, 0.22, -totalLen * 0.5 + 15);
      const railR = railL.clone();
      railR.position.x = ROAD_HALF_W + 0.18;
      this.worldGroup.add(railL, railR);
    } else {
      // Dynamic segmented highway following curve, narrowing chokepoints, and split twin bridges
      roadTex.repeat.set(1, 1);
      this.roadPbr.normalMap.repeat.set(1, 1);
      this.roadPbr.roughnessMap.repeat.set(1, 1);

      const segLen = 4.0;
      const zStart = 14;
      const zEnd = -this.trackLength - 92;
      const unitDeckGeom = new THREE.BoxGeometry(1, 0.3, segLen + 0.35);
      const unitRailGeom = new THREE.BoxGeometry(0.32, 0.55, segLen + 0.35);
      const chasmMat = new THREE.MeshBasicMaterial({
        color: this.biome.id === "lava" ? 0xf97316 : 0x0284c7,
        transparent: true,
        opacity: 0.78,
      });

      for (let z = zStart; z > zEnd; z -= segLen) {
        const zMid = z - segLen * 0.5;
        const cxPrev = sampleRunnerRoadCenter(this.route, z, this.trackLength);
        const cxMid = sampleRunnerRoadCenter(this.route, zMid, this.trackLength);
        const cxNext = sampleRunnerRoadCenter(this.route, z - segLen, this.trackLength);
        const hw = sampleRunnerRoadHalfWidth(this.route, zMid, this.trackLength);
        const yaw = Math.atan2(cxNext - cxPrev, -segLen);

        if (isRunnerSplitGapAt(this.route, zMid)) {
          const gapW = this.route.gapHalfWidth;
          const bridgeW = Math.max(1.8, hw - gapW);
          const leftCx = cxMid - gapW - bridgeW * 0.5;
          const rightCx = cxMid + gapW + bridgeW * 0.5;

          const deckL = new THREE.Mesh(unitDeckGeom, roadMat);
          deckL.scale.set(bridgeW, 1, 1);
          deckL.position.set(leftCx, -0.15, zMid);
          deckL.rotation.y = yaw;
          deckL.receiveShadow = true;

          const deckR = new THREE.Mesh(unitDeckGeom, roadMat);
          deckR.scale.set(bridgeW, 1, 1);
          deckR.position.set(rightCx, -0.15, zMid);
          deckR.rotation.y = yaw;
          deckR.receiveShadow = true;

          const chasm = new THREE.Mesh(
            new THREE.PlaneGeometry(gapW * 1.9, segLen + 0.3),
            chasmMat
          );
          chasm.rotation.x = -Math.PI / 2;
          chasm.position.set(cxMid, -0.02, zMid);

          // Inner warning curbs framing the chasm
          const innerL = new THREE.Mesh(unitRailGeom, railMat);
          innerL.scale.set(0.6, 0.55, 1);
          innerL.position.set(cxMid - gapW + 0.08, 0.14, zMid);
          innerL.rotation.y = yaw;
          const innerR = innerL.clone();
          innerR.position.x = cxMid + gapW - 0.08;

          this.worldGroup.add(deckL, deckR, chasm, innerL, innerR);
        } else {
          const deck = new THREE.Mesh(unitDeckGeom, roadMat);
          deck.scale.set(hw * 2, 1, 1);
          deck.position.set(cxMid, -0.15, zMid);
          deck.rotation.y = yaw;
          deck.receiveShadow = true;
          this.worldGroup.add(deck);
        }

        const railL = new THREE.Mesh(unitRailGeom, railMat);
        railL.position.set(cxMid - hw - 0.16, 0.22, zMid);
        railL.rotation.y = yaw;
        const railR = new THREE.Mesh(unitRailGeom, railMat);
        railR.position.set(cxMid + hw + 0.16, 0.22, zMid);
        railR.rotation.y = yaw;
        this.worldGroup.add(railL, railR);
      }
    }

    // Layer 7: Mirror-Reflective Side Canals / Glacial Ice Lakes flanking the highway!
    const waterTint =
      this.biome.id === "lava"
        ? 0xf97316
        : this.biome.id === "cyber"
        ? 0x06b6d4
        : 0x38bdf8;
    const canalOffset = ROAD_HALF_W + 2.8 + this.route.curveAmp;
    for (const side of [-1, 1]) {
      const canal = createReflectiveWater(4.6, totalLen, waterTint);
      canal.mesh.position.set(side * canalOffset, -0.02, -totalLen * 0.5 + 15);
      this.worldGroup.add(canal.mesh);
      this.sideWaters.push(canal);
    }

    // Layer 10: Dramatic Volumetric Spotlight over the Boss Arena
    const bossSpot = createVolumetricBeam(
      this.biome.id === "cyber" ? 0x22d3ee : 0xfde047,
      1.2,
      5.2,
      20,
      0.16
    );
    bossSpot.position.set(0, 9.5, this.bossZ);
    this.worldGroup.add(bossSpot);

    // 4. Roadside 3D Biome Scenery (Trees/Cacti, Ice Spires, Lava Pillars, Cyber Towers)
    const propPrimaryMat = new THREE.MeshStandardMaterial({
      color: this.biome.propPrimary,
      roughness: 0.6,
      emissive: this.biome.id === "cyber" || this.biome.id === "lava" ? this.biome.propPrimary : 0x000000,
      emissiveIntensity: 0.35,
    });
    const propSecMat = new THREE.MeshStandardMaterial({
      color: this.biome.propSecondary,
      roughness: 0.5,
    });

    for (let z = 6; z > -totalLen + 10; z -= 11) {
      const roadCx = sampleRunnerRoadCenter(this.route, z, this.trackLength);
      const roadHw = sampleRunnerRoadHalfWidth(this.route, z, this.trackLength);
      for (const side of [-1, 1]) {
        const px = roadCx + side * (roadHw + 2.4 + rng() * 5.5);
        const pz = z + (rng() - 0.5) * 4;
        const propGroup = new THREE.Group();
        propGroup.position.set(px, 0, pz);

        if (this.biome.id === "desert") {
          const trunk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.35, 0.42, 2.8, 7),
            propPrimaryMat
          );
          trunk.position.y = 1.4;
          trunk.castShadow = true;
          propGroup.add(trunk);
          const arm = new THREE.Mesh(
            new THREE.CylinderGeometry(0.22, 0.25, 1.3, 6),
            propPrimaryMat
          );
          arm.position.set(side * -0.5, 1.8, 0);
          arm.rotation.z = side * 0.65;
          propGroup.add(arm);
        } else if (this.biome.id === "ice") {
          const spire = new THREE.Mesh(
            new THREE.ConeGeometry(0.9 + rng() * 0.5, 3.8 + rng() * 2.5, 5),
            propPrimaryMat
          );
          spire.position.y = 2.0;
          spire.castShadow = true;
          propGroup.add(spire);
        } else if (this.biome.id === "lava") {
          const rock = new THREE.Mesh(
            new THREE.DodecahedronGeometry(1.1 + rng() * 0.6, 0),
            propSecMat
          );
          rock.position.y = 0.8;
          propGroup.add(rock);
          const magma = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 0.6, 2.5 + rng() * 2, 6),
            propPrimaryMat
          );
          magma.position.y = 1.4;
          propGroup.add(magma);
        } else {
          // Cyber neon tower
          const h = 4 + rng() * 5;
          const tower = new THREE.Mesh(
            new THREE.BoxGeometry(1.6, h, 1.6),
            new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
          );
          tower.position.y = h * 0.5;
          propGroup.add(tower);
          const strip = new THREE.Mesh(
            new THREE.BoxGeometry(1.7, 0.25, 1.7),
            propPrimaryMat
          );
          strip.position.y = h - 0.6;
          propGroup.add(strip);
        }
        this.worldGroup.add(propGroup);
      }
    }

    // 5. Checkered Finish Line before Boss Arena
    const checkMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF_W * 2, 2.6),
      new THREE.MeshBasicMaterial({ map: createCheckeredTexture() })
    );
    checkMesh.rotation.x = -Math.PI / 2;
    checkMesh.position.set(0, 0.03, -this.trackLength + 3);
    this.worldGroup.add(checkMesh);

    // 6. Generate Shootable Math Gates, Weapon Barrels, Saws, Patrols, Skill Pedestals & Orbs
    const gateSpacing = 28;
    const midPedestalZ = -Math.round(this.trackLength * 0.52);
    let pedestalPlaced = false;
    let gateIdx = 0;

    for (let z = -24; z > -this.trackLength + 20; z -= gateSpacing) {
      // Mid-level Seamless 3D Skill Pedestals!
      if (!pedestalPlaced && z <= midPedestalZ) {
        pedestalPlaced = true;
        this.spawnSkillPedestal(z, rng);
        continue;
      }

      this.spawnGatePair(z, lvl, gateIdx, rng);

      const midZ = z - gateSpacing * 0.5;
      if (midZ > -this.trackLength + 14) {
        const midCx = sampleRunnerRoadCenter(this.route, midZ, this.trackLength);
        const midHw = sampleRunnerRoadHalfWidth(this.route, midZ, this.trackLength);
        const safeSpan = Math.max(1.4, midHw - 1.15);
        const pickLaneX = (zAt: number, preferSide?: -1 | 1): number => {
          const cxAt = sampleRunnerRoadCenter(this.route, zAt, this.trackLength);
          const hwAt = sampleRunnerRoadHalfWidth(this.route, zAt, this.trackLength);
          if (isRunnerSplitGapAt(this.route, zAt)) {
            const side = preferSide ?? (rng() < 0.5 ? -1 : 1);
            const laneMid = this.route.gapHalfWidth + (hwAt - this.route.gapHalfWidth) * 0.5;
            return cxAt + side * laneMid;
          }
          const span = Math.max(1.2, hwAt - 1.2);
          return cxAt + (preferSide ? preferSide * (0.45 + rng() * 0.45) * span : (rng() - 0.5) * 2 * span);
        };

        // Golden Weapon Upgrade Barrel cleanly separated from gates
        if (gateIdx === 0 || gateIdx === 2 || rng() < 0.34) {
          const bx = pickLaneX(midZ, rng() < 0.5 ? -1 : 1);
          this.spawnBarrel("weapon", bx, midZ, Math.round(10 + lvl * 3.8));
        }

        // Round 3D Golden ? Mystery Orb
        if (gateIdx === 1 || rng() < 0.35) {
          this.spawnOrb("mystery", pickLaneX(midZ - 3.5), midZ - 3.5, 0);
        } else if (rng() < 0.3) {
          this.spawnOrb(rng() < 0.55 ? "shield" : "magnet", pickLaneX(midZ - 3.5), midZ - 3.5, 0);
        }

        // Hazard cleanly spaced away from weapon barrel
        const hazRoll = rng();
        if (hazRoll < 0.35) {
          const ex = pickLaneX(midZ - 5.5);
          this.spawnBarrel("explosive", ex, midZ - 5.5, Math.round(8 + lvl * 2.8));
        } else if (hazRoll < 0.68) {
          this.spawnSaw(midZ - 5.5, lvl, rng);
        } else {
          const px = pickLaneX(midZ - 5.5, rng() < 0.5 ? -1 : 1);
          this.spawnPatrol(
            px,
            midZ - 5.5,
            Math.round(
              (6 + lvl * 2.8 + Math.pow(lvl, 1.2) * 0.8) * this.route.enemyHpScale
            )
          );
        }

        // Coin line (follows dynamic road center & bridge lanes!)
        const coinSide: -1 | 1 = rng() < 0.5 ? -1 : 1;
        const localCoinOffset = isRunnerSplitGapAt(this.route, z - 8)
          ? coinSide * (this.route.gapHalfWidth + (midHw - this.route.gapHalfWidth) * 0.5)
          : (rng() - 0.5) * 1.7 * safeSpan;
        const coinVal = Math.round(3 + lvl * 1.4);
        for (let c = 0; c < 4; c++) {
          const cz = z - 5 - c * 2.4;
          const coinCx = sampleRunnerRoadCenter(this.route, cz, this.trackLength);
          this.spawnOrb("coin", coinCx + localCoinOffset, cz, coinVal);
        }
        void midCx;
      }

      gateIdx++;
    }

    // 7. Build Giant 3D Horned Boss at end of track
    this.buildBoss(lvl);

    // 8. Build Colorful 3D Bonus Multiplier Stairs past Boss
    const stairDefs = [
      { mult: 1.5, label: "x1.5", hex: 0x22c55e, css: "#22c55e" },
      { mult: 2, label: "x2", hex: 0x06b6d4, css: "#06b6d4" },
      { mult: 3, label: "x3", hex: 0xf59e0b, css: "#f59e0b" },
      { mult: 5, label: "x5", hex: 0xf43f5e, css: "#f43f5e" },
    ];
    stairDefs.forEach((s, idx) => {
      const sz = this.bossZ - 14 - idx * 11;
      const plat = new THREE.Mesh(
        new THREE.BoxGeometry(ROAD_HALF_W * 2, 0.5 + idx * 0.25, 9),
        new THREE.MeshStandardMaterial({ color: s.hex, roughness: 0.4 })
      );
      plat.position.set(0, idx * 0.12, sz);
      this.worldGroup.add(plat);

      const badge = createBadgeSprite(`BONUS ${s.label}`, s.css, "#ffffff", 260, 74);
      badge.sprite.position.set(0, 2.2 + idx * 0.2, sz);
      badge.sprite.scale.set(3.8, 1.0, 1);
      this.worldGroup.add(badge.sprite);

      this.bonusStairs.push({
        z: sz,
        multiplier: s.mult,
        unitCost: Math.max(3, Math.round((idx + 1) * (3 + lvl * 0.45))),
        reached: false,
        index: idx,
        colorHex: s.hex,
      });
    });
  }

  private spawnGatePair(
    z: number,
    lvl: number,
    idx: number,
    rng: () => number
  ): void {
    const roadCx = sampleRunnerRoadCenter(this.route, z, this.trackLength);
    const group = new THREE.Group();
    group.position.set(roadCx, 0, z);

    const makeHalf = (
      side: -1 | 1,
      op: "add" | "mul" | "div" | "mystery",
      value: number
    ): ShootableGateHalf => {
      const label =
        op === "mystery"
          ? "?"
          : op === "mul"
          ? `x${value}`
          : op === "div"
          ? `÷${value}`
          : value >= 0
          ? `+${value}`
          : `${value}`;
      const kind =
        op === "mystery"
          ? "mystery"
          : op === "div" || (op === "add" && value < 0)
          ? "negative"
          : "positive";
      const sub =
        kind === "negative" ? "ATEŞ ET!" : op === "add" ? "VUR +ARTIR" : undefined;

      const tex = createGateTexture(label, kind, sub);
      const canvas = tex.image as HTMLCanvasElement;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        side: THREE.DoubleSide,
      });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.75, 2.75), mat);
      panel.position.set(side * 2.02, 1.5, 0);
      group.add(panel);

      // Metallic pillars
      const pillarMat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        metalness: 0.6,
        roughness: 0.3,
      });
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.0, 0.24), pillarMat);
      p1.position.set(side * 0.14, 1.5, 0);
      const p2 = p1.clone();
      p2.position.x = side * 3.9;
      group.add(p1, p2);

      return { op, value, mesh: panel, canvas, texture: tex, hitAccumulator: 0 };
    };

    const leftGood = rng() < 0.5;
    let goodOp: "add" | "mul" = rng() < 0.34 && idx > 0 ? "mul" : "add";
    let goodVal = goodOp === "mul" ? 2 : 6 + Math.floor(lvl * 1.3 + rng() * 6);

    // Classic Last War feel: one negative red gate you can SHOOT to flip positive!
    let badOp: "add" | "div" | "mystery" = "add";
    let badVal = -Math.round(6 + lvl * 1.8 + Math.pow(lvl, 1.15) * 0.6 + rng() * 6);
    if (idx === 0 && lvl === 1) {
      goodOp = "add";
      goodVal = 8;
      badOp = "add";
      badVal = -6;
    } else if (lvl >= 3 && rng() < 0.22) {
      badOp = "mystery";
      badVal = 0;
    }

    const left = makeHalf(-1, leftGood ? goodOp : badOp, leftGood ? goodVal : badVal);
    const right = makeHalf(1, leftGood ? badOp : goodOp, leftGood ? badVal : goodVal);

    this.worldGroup.add(group);
    const moving = lvl >= 3 && idx > 0 && rng() < Math.min(0.75, 0.25 + lvl * 0.03);
    this.gates.push({
      z,
      baseX: roadCx,
      left,
      right,
      group,
      moving,
      moveSpeed: 1.2 + Math.min(1.6, lvl * 0.07) + rng() * 0.7,
      moveAmp: moving ? 0.95 : 0,
      movePhase: rng() * Math.PI * 2,
      offsetX: 0,
      triggered: false,
    });
  }

  private refreshGateHalfTexture(half: ShootableGateHalf): void {
    const label =
      half.op === "mystery"
        ? "?"
        : half.op === "mul"
        ? `x${half.value}`
        : half.op === "div"
        ? `÷${half.value}`
        : half.value >= 0
        ? `+${half.value}`
        : `${half.value}`;
    const kind =
      half.op === "mystery"
        ? "mystery"
        : half.op === "div" || (half.op === "add" && half.value < 0)
        ? "negative"
        : "positive";
    const sub =
      kind === "negative" ? "ATEŞ ET!" : half.op === "add" ? "VUR +ARTIR" : undefined;
    drawGateCanvas(half.canvas, label, kind, sub);
    half.texture.needsUpdate = true;
  }

  private spawnBarrel(
    kind: "weapon" | "explosive",
    x: number,
    z: number,
    hp: number
  ): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const bodyColor = kind === "weapon" ? 0xf59e0b : 0xdc2626;
    const bandColor = kind === "weapon" ? 0xfef08a : 0x1e293b;

    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 1.65, 14),
      new THREE.MeshStandardMaterial({
        color: bodyColor,
        roughness: 0.35,
        metalness: 0.35,
      })
    );
    cyl.position.y = 0.85;
    cyl.castShadow = true;
    group.add(cyl);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.76, 0.35, 14),
      new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.4 })
    );
    band.position.y = 0.85;
    group.add(band);

    const label = kind === "weapon" ? `SİLAH ${hp}` : `BOMBA ${hp}`;
    const badge = createBadgeSprite(
      label,
      kind === "weapon" ? "#d97706" : "#b91c1c",
      "#ffffff",
      220,
      68
    );
    badge.sprite.position.set(0, 2.3, 0);
    badge.sprite.scale.set(2.4, 0.75, 1);
    group.add(badge.sprite);

    this.worldGroup.add(group);
    this.barrels.push({
      kind,
      x,
      z,
      hp,
      maxHp: hp,
      destroyed: false,
      group,
      badgeCanvas: badge.canvas,
      badgeTexture: badge.texture,
    });
  }

  private spawnSaw(z: number, lvl: number, rng: () => number): void {
    const group = new THREE.Group();
    const roadCx = sampleRunnerRoadCenter(this.route, z, this.trackLength);
    const moving = lvl >= 2 && rng() < 0.65 && !isRunnerSplitGapAt(this.route, z);
    const baseX = roadCx + (moving ? 0 : rng() < 0.5 ? -2.0 : 2.0);
    group.position.set(baseX, 0.6, z);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 0.18, 12),
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.8,
        roughness: 0.25,
      })
    );
    disc.rotation.x = Math.PI / 2;
    group.add(disc);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 0.26, 10),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 })
    );
    hub.rotation.x = Math.PI / 2;
    group.add(hub);

    this.worldGroup.add(group);
    this.saws.push({
      x: baseX,
      baseX,
      z,
      moving,
      moveSpeed: 1.5 + Math.min(2.0, lvl * 0.08) + rng() * 0.8,
      moveAmp: moving ? 2.55 : 0,
      movePhase: rng() * Math.PI * 2,
      damage: Math.max(4, Math.round(4 + lvl * 1.25)),
      hitCooldown: 0,
      mesh: group,
    });
  }

  private spawnPatrol(x: number, z: number, count: number): void {
    const badge = createBadgeSprite(`${count}`, "#be123c", "#ffffff", 160, 68);
    badge.sprite.position.set(x, 2.5, z);
    badge.sprite.scale.set(1.9, 0.8, 1);
    this.worldGroup.add(badge.sprite);
    this.patrols.push({
      x,
      z,
      hp: count,
      maxHp: count,
      rewardCoins: Math.round(12 + this.config.levelNumber * 4.5 + count),
      defeated: false,
      badge,
    });
  }

  private spawnSkillPedestal(z: number, rng: () => number): void {
    const roadCx = sampleRunnerRoadCenter(this.route, z, this.trackLength);
    const group = new THREE.Group();
    group.position.set(roadCx, 0, z);

    const pool: ("rapid" | "shield" | "squad" | "gold")[] = [
      "rapid",
      "shield",
      "squad",
      "gold",
    ];
    const i1 = Math.floor(rng() * pool.length);
    const i2 = (i1 + 1 + Math.floor(rng() * (pool.length - 1))) % pool.length;
    const leftKind = pool[i1];
    const rightKind = pool[i2];

    const labels: Record<typeof leftKind, { text: string; color: string; hex: number }> = {
      rapid: { text: "HIZLI ATEŞ", color: "#ea580c", hex: 0xf97316 },
      shield: { text: "DEV KALKAN", color: "#0284c7", hex: 0x38bdf8 },
      squad: { text: "+15 ASKER", color: "#059669", hex: 0x22c55e },
      gold: { text: "ALTIN +60", color: "#ca8a04", hex: 0xfacc15 },
    };

    const addSide = (side: -1 | 1, kind: typeof leftKind) => {
      const info = labels[kind];
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.3, 1.5, 0.45, 16),
        new THREE.MeshStandardMaterial({
          color: info.hex,
          emissive: info.hex,
          emissiveIntensity: 0.4,
          roughness: 0.3,
        })
      );
      base.position.set(side * 2.1, 0.25, 0);
      group.add(base);

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.65, 0),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: info.hex,
          emissiveIntensity: 0.65,
        })
      );
      crystal.position.set(side * 2.1, 1.3, 0);
      group.add(crystal);

      const badge = createBadgeSprite(info.text, info.color, "#ffffff", 240, 70);
      badge.sprite.position.set(side * 2.1, 2.55, 0);
      badge.sprite.scale.set(2.8, 0.82, 1);
      group.add(badge.sprite);
    };

    addSide(-1, leftKind);
    addSide(1, rightKind);
    this.worldGroup.add(group);

    this.pedestals.push({
      z,
      baseX: roadCx,
      triggered: false,
      leftKind,
      rightKind,
      group,
    });
  }

  private spawnOrb(
    kind: "mystery" | "shield" | "magnet" | "coin",
    x: number,
    z: number,
    value: number
  ): void {
    let mesh: THREE.Object3D;
    if (kind === "coin") {
      const coin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.14, 14),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          metalness: 0.7,
          roughness: 0.25,
          emissive: 0xd97706,
          emissiveIntensity: 0.2,
        })
      );
      coin.rotation.x = Math.PI / 2;
      coin.position.set(x, 0.8, z);
      mesh = coin;
    } else {
      // Round 3D glowing sphere! (Mystery ? golden orb, Shield cyan orb, Magnet amber-pink orb)
      const g = new THREE.Group();
      g.position.set(x, 1.0, z);
      const col =
        kind === "mystery" ? 0xfbbf24 : kind === "shield" ? 0x38bdf8 : 0xf43f5e;
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.7, 16, 12),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.45,
          roughness: 0.2,
          metalness: 0.4,
        })
      );
      g.add(sphere);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.08, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      ring.rotation.x = Math.PI / 2;
      g.add(ring);

      const sym = kind === "mystery" ? "?" : kind === "shield" ? "🛡️" : "🧲";
      const badge = createBadgeSprite(
        sym,
        kind === "mystery" ? "#d97706" : kind === "shield" ? "#0284c7" : "#db2777",
        "#ffffff",
        96,
        96
      );
      badge.sprite.position.set(0, 1.35, 0);
      badge.sprite.scale.set(1.1, 1.1, 1);
      g.add(badge.sprite);
      mesh = g;
    }

    this.worldGroup.add(mesh);
    this.orbs.push({
      kind,
      x,
      z,
      value,
      collected: false,
      bobPhase: Math.random() * Math.PI * 2,
      mesh,
    });
  }

  private buildBoss(lvl: number): void {
    const ddaMult = computeDdaMultiplier(loadDdaHistory());
    this.bossMaxHp = Math.round(
      (60 + lvl * 28 + Math.pow(lvl, 1.52) * 18) * this.route.enemyHpScale * ddaMult
    );
    this.bossHp = this.bossMaxHp;

    const g = new THREE.Group();
    g.position.set(0, 0, this.bossZ);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: this.biome.bossColor,
      roughness: 0.4,
      metalness: 0.3,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: this.biome.bossAccent,
      emissive: this.biome.bossAccent,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });

    // Legs
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.9), bodyMat);
    legL.position.set(-0.9, 0.9, 0);
    const legR = legL.clone();
    legR.position.x = 0.9;
    g.add(legL, legR);

    // Armored Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.9, 2.0), bodyMat);
    torso.position.y = 3.1;
    torso.castShadow = true;
    g.add(torso);

    // Shoulder Pauldrons
    const shL = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), accentMat);
    shL.position.set(-2.0, 4.1, 0);
    const shR = shL.clone();
    shR.position.x = 2.0;
    g.add(shL, shR);

    // Head + Horns
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.5, 1.5), bodyMat);
    head.position.y = 5.2;
    g.add(head);

    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.3, 6), accentMat);
    hornL.position.set(-0.85, 6.2, 0);
    hornL.rotation.z = 0.45;
    const hornR = hornL.clone();
    hornR.position.x = 0.85;
    hornR.rotation.z = -0.45;
    g.add(hornL, hornR);

    // Glowing Eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), eyeMat);
    eyeL.position.set(-0.38, 5.3, 0.78);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.38;
    g.add(eyeL, eyeR);

    this.worldGroup.add(g);
    this.bossGroup = g;

    const badge = createBadgeSprite(
      `${this.biome.bossName} ${this.bossHp}`,
      "#b91c1c",
      "#ffffff",
      360,
      78
    );
    badge.sprite.position.set(0, 7.6, this.bossZ);
    badge.sprite.scale.set(5.2, 1.12, 1);
    this.worldGroup.add(badge.sprite);
    this.bossBadge = badge;
  }

  private updateBossBadge(): void {
    if (!this.bossBadge) return;
    drawBadgeCanvas(
      this.bossBadge.canvas,
      `${this.biome.bossName} ${Math.ceil(this.bossHp)}`,
      this.bossPhase2Triggered ? "#991b1b" : "#dc2626",
      "#ffffff"
    );
    this.bossBadge.texture.needsUpdate = true;
  }

  private updateCrowdBadge(): void {
    drawBadgeCanvas(
      this.crowdBadge.canvas,
      `${this.squadCount}`,
      this.hasShield ? "#0ea5e9" : "#0284c7",
      "#ffffff"
    );
    this.crowdBadge.texture.needsUpdate = true;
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
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      this.keys.left = false;
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      this.keys.right = false;
    }
  };

  private beginDrag(clientX: number): void {
    try {
      soundEngine.unlock();
    } catch {
      // ignore
    }
    this.pointerActive = true;
    this.pointerStartX = clientX;
    this.playerStartX = this.targetX;
    if (this.phase === "ready") this.startRun();
  }

  private moveDrag(clientX: number): void {
    if (!this.pointerActive) return;
    if (this.phase !== "running" && this.phase !== "clashing" && this.phase !== "ready") return;
    const dx = (clientX - this.pointerStartX) * this.dragSensitivity;
    const nextX = this.playerStartX + (dx / Math.max(140, this.width * 0.45)) * 4.0;
    this.targetX = Math.max(-3.35, Math.min(3.35, nextX));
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
    if (this.phase === "running" || this.phase === "clashing" || this.phase === "ready") {
      e.preventDefault();
    }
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

  private fireVolley(): void {
    const weapon = getWeaponTier(this.weaponTier);
    const activePower =
      this.config.unitPower * (this.powerBoostTimer > 0 ? 2 : 1) * weapon.damage;
    const shooters = Math.min(5, Math.max(1, Math.ceil(Math.sqrt(this.squadCount) * 0.7)));
    const dmgPerBullet = (activePower * Math.max(1, Math.sqrt(this.squadCount) * 0.55)) / shooters;
    const col = new THREE.Color(weapon.bulletColor);

    for (let s = 0; s < shooters; s++) {
      const ox = shooters === 1 ? 0 : ((s / (shooters - 1)) - 0.5) * Math.min(2.6, 0.7 + Math.sqrt(this.squadCount) * 0.24);
      for (let p = 0; p < weapon.projectiles; p++) {
        const b = this.bullets[this.bulletCursor];
        const idx = this.bulletCursor;
        this.bulletCursor = (this.bulletCursor + 1) % MAX_BULLETS;

        const spread =
          weapon.projectiles === 1
            ? 0
            : ((p / (weapon.projectiles - 1)) - 0.5) * 2 * weapon.spreadAngle;

        b.active = true;
        b.x = this.playerX + ox;
        b.y = 0.85;
        b.z = this.playerZ - 1.0;
        b.vx = Math.sin(spread) * 44;
        b.vz = -Math.cos(spread) * 46;
        b.damage = dmgPerBullet;
        b.life = 0;
        b.isLaser = weapon.isLaser;
        b.color.copy(col);
        this.bulletMesh.setColorAt(idx, col);
      }
    }
    if (this.bulletMesh.instanceColor) this.bulletMesh.instanceColor.needsUpdate = true;
    soundEngine.playShoot(weapon.isLaser);
  }

  private destroyBarrel(b: Barrel3D): void {
    if (b.destroyed) return;
    b.destroyed = true;
    b.group.visible = false;
    soundEngine.playExplosion();
    this.particles.spawnExplosion(b.x, 1.0, b.z);
    this.triggerShake(0.28, 0.2);

    if (b.kind === "weapon") {
      if (this.weaponTier < 4) {
        this.weaponTier++;
        const w = getWeaponTier(this.weaponTier);
        soundEngine.playUpgrade();
        this.particles.spawnPopup(
          b.x,
          2.6,
          b.z,
          `${w.name.toUpperCase()}!`,
          "#fde047",
          1.2
        );
      } else {
        this.squadCount = Math.min(999, this.squadCount + 12);
        this.updateCrowdBadge();
        this.particles.spawnPopup(b.x, 2.6, b.z, "+12 ELİT ASKER!", "#38bdf8", 1.15);
      }
      this.score += 150;
    } else {
      // Explosive barrel destroyed by gunfire -> damages nearby patrols!
      this.score += 80;
      for (const p of this.patrols) {
        if (!p.defeated && Math.abs(p.z - b.z) < 7 && Math.abs(p.x - b.x) < 4) {
          p.hp = Math.max(0, p.hp - 8);
          if (p.hp <= 0) {
            p.defeated = true;
            p.badge.sprite.visible = false;
            this.runCoins += p.rewardCoins;
          }
        }
      }
    }
  }

  private updateBullets(dt: number): void {
    let changed = false;
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      changed = true;
      b.life += dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;

      let hit = b.life > 1.25 || Math.abs(b.x) > ROAD_HALF_W + this.route.curveAmp + 2.5;

      // 1. Hit Shootable Math Gates -> evolve negative red gates into positive blue gates!
      if (!hit) {
        for (const gate of this.gates) {
          if (gate.triggered) continue;
          if (Math.abs(b.z - gate.z) < 1.1) {
            const relX = b.x - (gate.baseX + gate.offsetX);
            const half = relX < 0 ? gate.left : gate.right;
            if (half.op === "add") {
              half.hitAccumulator += b.damage;
              if (half.hitAccumulator >= 2.2) {
                const gain = Math.floor(half.hitAccumulator / 2.2);
                half.hitAccumulator -= gain * 2.2;
                const wasNeg = half.value < 0;
                half.value = Math.min(40, half.value + gain);
                this.refreshGateHalfTexture(half);
                if (wasNeg && half.value >= 0) {
                  soundEngine.playGatePositive();
                  this.particles.spawnBurst(b.x, 1.5, gate.z, 0x38bdf8, 12, 7);
                }
              }
              this.particles.spawnBurst(b.x, 1.2, gate.z, 0xfef08a, 3, 4);
              hit = true;
              break;
            }
          }
        }
      }

      // 2. Hit Weapon & Explosive Barrels
      if (!hit) {
        for (const bar of this.barrels) {
          if (bar.destroyed) continue;
          if (Math.abs(b.z - bar.z) < 1.2 && Math.abs(b.x - bar.x) < 1.1) {
            bar.hp = Math.max(0, bar.hp - b.damage);
            this.particles.spawnBurst(b.x, 1.0, bar.z, 0xfacc15, 4, 5);
            if (bar.hp <= 0) {
              this.destroyBarrel(bar);
            } else {
              const lbl =
                bar.kind === "weapon"
                  ? `SİLAH ${Math.ceil(bar.hp)}`
                  : `BOMBA ${Math.ceil(bar.hp)}`;
              drawBadgeCanvas(
                bar.badgeCanvas,
                lbl,
                bar.kind === "weapon" ? "#d97706" : "#b91c1c"
              );
              bar.badgeTexture.needsUpdate = true;
            }
            hit = true;
            break;
          }
        }
      }

      // 3. Hit Mid-track Enemy Patrols
      if (!hit) {
        for (const pat of this.patrols) {
          if (pat.defeated) continue;
          if (Math.abs(b.z - pat.z) < 1.5 && Math.abs(b.x - pat.x) < 1.6) {
            pat.hp = Math.max(0, pat.hp - b.damage);
            this.particles.spawnBurst(b.x, 0.9, pat.z, 0xef4444, 4, 5);
            if (pat.hp <= 0) {
              pat.defeated = true;
              pat.badge.sprite.visible = false;
              this.runCoins += pat.rewardCoins;
              this.score += pat.maxHp * 18;
              soundEngine.playClashPop();
              this.particles.spawnPopup(
                pat.x,
                2.2,
                pat.z,
                `+${pat.rewardCoins} ALTIN`,
                "#fde047",
                0.95
              );
            } else {
              drawBadgeCanvas(pat.badge.canvas, `${Math.ceil(pat.hp)}`, "#be123c");
              pat.badge.texture.needsUpdate = true;
            }
            hit = !b.isLaser;
            if (hit) break;
          }
        }
      }

      // 4. Hit Giant 3D Boss!
      if (!hit && this.bossHp > 0 && Math.abs(b.z - this.bossZ) < 2.2 && Math.abs(b.x) < 2.6) {
        this.bossHp = Math.max(0, this.bossHp - b.damage);
        this.bossHitFlash = 0.06;
        this.score += Math.round(b.damage * 14);
        this.particles.spawnBurst(b.x, 2.0, this.bossZ + 1.2, 0xf97316, 4, 6);
        this.updateBossBadge();

        if (!this.bossPhase2Triggered && this.bossHp <= this.bossMaxHp * 0.5 && this.bossHp > 0) {
          this.bossPhase2Triggered = true;
          this.particles.spawnPopup(0, 5.5, this.bossZ, "BOSS ÖFKELENDİ!", "#fb7185", 1.25);
          this.triggerShake(0.35, 0.25);
        }

        if (this.bossHp <= 0) {
          this.onBossDefeated();
        }
        hit = true;
      }

      if (hit) {
        b.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.bulletMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        this.dummy.position.set(b.x, b.y, b.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(
          b.isLaser ? 1.4 : 1,
          b.isLaser ? 1.4 : 1,
          b.isLaser ? 2.4 : 1.1
        );
        this.dummy.updateMatrix();
        this.bulletMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
    if (changed) this.bulletMesh.instanceMatrix.needsUpdate = true;
  }

  private onBossDefeated(): void {
    if (this.bossGroup) this.bossGroup.visible = false;
    if (this.bossBadge) this.bossBadge.sprite.visible = false;
    for (const atk of this.bossAttacks) {
      this.scene.remove(atk.warningMesh);
      this.scene.remove(atk.projectileMesh);
    }
    this.bossAttacks = [];

    soundEngine.playExplosion();
    this.particles.spawnExplosion(0, 2.5, this.bossZ);
    this.particles.spawnPopup(0, 4.5, this.bossZ, "BOSS YENİLDİ!", "#fde047", 1.4);
    this.triggerShake(0.5, 0.4);
    this.score += 350 + this.config.levelNumber * 75;
    this.phase = "bonus";
    this.targetX = 0;
    this.emitHud(true);
  }

  private update(dt: number): void {
    this.elapsedTime += dt;
    this.particles.update(dt);
    this.atmosphere.update(dt, this.playerZ - 14);
    for (const w of this.sideWaters) w.update(dt);

    // Layer 11: Dynamic FOV motion-blur speed feel (disabled if reducedMotion)
    const targetFov =
      !this.reducedMotion && this.phase === "running"
        ? this.powerBoostTimer > 0
          ? 58
          : 52 + Math.min(4, (this.runSpeed - 11.2) * 0.4)
        : 52;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }
    if (this.hitVignetteTimer > 0) this.hitVignetteTimer = Math.max(0, this.hitVignetteTimer - dt);
    if (this.bossHitFlash > 0) this.bossHitFlash = Math.max(0, this.bossHitFlash - dt);

    // Special Hero Passive & Active Skills!
    const heroId = this.config.heroId ?? "tank";
    if (heroId === "knight" && this.phase === "running") {
      this.magnetTimer = Math.max(this.magnetTimer, 0.5);
    }
    if ((this.phase === "running" || this.phase === "clashing") && this.squadCount > 0) {
      this.heroSkillTimer -= dt;
      if (this.heroSkillTimer <= 0) {
        if (heroId === "rocket") {
          this.heroSkillTimer = 2.5;
          // Fire high-damage explosive 3D Rocket!
          const b = this.bullets[this.bulletCursor];
          const idx = this.bulletCursor;
          this.bulletCursor = (this.bulletCursor + 1) % MAX_BULLETS;
          const col = new THREE.Color(0xf97316);
          b.active = true;
          b.x = this.playerX;
          b.y = 1.25;
          b.z = this.playerZ - 1.8;
          b.vx = 0;
          b.vz = -38;
          b.damage = 7.5 * this.config.unitPower;
          b.life = 0;
          b.isLaser = true;
          b.color.copy(col);
          this.bulletMesh.setColorAt(idx, col);
          if (this.bulletMesh.instanceColor) this.bulletMesh.instanceColor.needsUpdate = true;
          soundEngine.playExplosion();
          this.particles.spawnBurst(this.playerX, 1.3, this.playerZ - 1.8, 0xfb923c, 10, 6);
        } else if (heroId === "knight") {
          this.heroSkillTimer = 4.0;
          // Golden Shockwave: damages nearby patrols & Boss!
          soundEngine.playPowerUp();
          this.particles.spawnBurst(this.playerX, 0.8, this.playerZ - 1.5, 0xfef08a, 22, 9);
          for (const pat of this.patrols) {
            if (!pat.defeated && Math.abs(pat.z - this.playerZ) < 12) {
              pat.hp = Math.max(0, pat.hp - 6 * this.config.unitPower);
              if (pat.hp <= 0) {
                pat.defeated = true;
                pat.badge.sprite.visible = false;
                this.runCoins += pat.rewardCoins;
              }
            }
          }
          if (this.phase === "clashing" && this.bossHp > 0) {
            this.bossHp = Math.max(0, this.bossHp - 10 * this.config.unitPower);
            this.bossHitFlash = 0.15;
            this.updateBossBadge();
            if (this.bossHp <= 0) this.onBossDefeated();
          }
        } else {
          this.heroSkillTimer = 99;
        }
      }
    }
    if (this.magnetTimer > 0 && this.phase === "running") {
      this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    }
    if (this.rapidFireTimer > 0) {
      this.rapidFireTimer = Math.max(0, this.rapidFireTimer - dt);
    }
    if (this.powerBoostTimer > 0 && (this.phase === "running" || this.phase === "clashing")) {
      this.powerBoostTimer = Math.max(0, this.powerBoostTimer - dt);
    }

    // Animate moving gates, saws, and bobbing orbs
    for (const gate of this.gates) {
      if (gate.moving) {
        gate.offsetX =
          Math.sin(this.elapsedTime * gate.moveSpeed + gate.movePhase) * gate.moveAmp;
        gate.group.position.x = gate.baseX + gate.offsetX;
      }
    }
    if (this.splitGapHitCooldown > 0) {
      this.splitGapHitCooldown = Math.max(0, this.splitGapHitCooldown - dt);
    }
    for (const saw of this.saws) {
      saw.mesh.rotation.z += dt * 7.5;
      if (saw.moving) {
        saw.x =
          saw.baseX +
          Math.sin(this.elapsedTime * saw.moveSpeed + saw.movePhase) * saw.moveAmp;
        saw.mesh.position.x = saw.x;
      }
      if (saw.hitCooldown > 0) saw.hitCooldown = Math.max(0, saw.hitCooldown - dt);
    }
    for (const orb of this.orbs) {
      if (orb.collected) continue;
      orb.mesh.rotation.y += dt * 2.5;
      orb.mesh.position.y =
        (orb.kind === "coin" ? 0.75 : 1.05) +
        Math.sin(this.elapsedTime * 4 + orb.bobPhase) * 0.22;
    }

    // Lateral steering (follows dynamic road centerline & narrowing chokepoint width!)
    if (this.phase === "running" || this.phase === "clashing") {
      const roadCx =
        this.phase === "running"
          ? sampleRunnerRoadCenter(this.route, this.playerZ, this.trackLength)
          : 0;
      const roadHw =
        this.phase === "running"
          ? sampleRunnerRoadHalfWidth(this.route, this.playerZ, this.trackLength)
          : ROAD_HALF_W;
      const maxLocalX = Math.max(1.5, roadHw - 0.78);

      const keySpeed = 7.2;
      if (this.keys.left) this.targetX = Math.max(-maxLocalX, this.targetX - keySpeed * dt);
      if (this.keys.right) this.targetX = Math.min(maxLocalX, this.targetX + keySpeed * dt);
      const clampedLocalTarget = Math.max(-maxLocalX, Math.min(maxLocalX, this.targetX));

      // Split-bridge chasm gentle nudge & fair penalty if player rides right over the central gap
      if (this.phase === "running" && isRunnerSplitGapAt(this.route, this.playerZ)) {
        const localRel = this.playerX - roadCx;
        if (Math.abs(localRel) < this.route.gapHalfWidth * 0.92) {
          const pushDir = localRel >= 0 ? 1 : -1;
          const safeEdge = pushDir * (this.route.gapHalfWidth + 0.55);
          this.targetX += (safeEdge - this.targetX) * Math.min(1, dt * 7);
          if (this.splitGapHitCooldown <= 0 && this.squadCount > 1) {
            this.splitGapHitCooldown = 0.7;
            const loss = Math.max(1, Math.min(3, Math.ceil(this.squadCount * 0.08)));
            this.applyHazardHit(loss, this.playerX, this.playerZ, "KÖPRÜ BOŞLUĞU!");
          }
        }
      }

      const desiredWorldX = roadCx + clampedLocalTarget;
      const followRate = this.biome.slippery ? 5.2 : 13.0;
      const prevX = this.playerX;
      this.playerX += (desiredWorldX - this.playerX) * Math.min(1, dt * followRate);
      const vx = (this.playerX - prevX) / Math.max(0.001, dt);
      this.playerLean += (Math.max(-0.32, Math.min(0.32, -vx * 0.04)) - this.playerLean) * Math.min(1, dt * 10);

      // Auto-shooting!
      const weapon = getWeaponTier(this.weaponTier);
      const interval = this.rapidFireTimer > 0 ? weapon.fireInterval * 0.58 : weapon.fireInterval;
      this.fireCooldown -= dt;
      if (this.fireCooldown <= 0 && this.squadCount > 0) {
        this.fireCooldown = interval;
        this.fireVolley();
      }
    }

    if (this.phase === "running") {
      this.updateRunning(dt);
    } else if (this.phase === "clashing") {
      this.updateBossFight(dt);
    } else if (this.phase === "bonus") {
      this.updateBonus(dt);
    }

    this.updateBullets(dt);
    this.syncSoldiersAndCamera(dt);
    this.emitHud(false);
  }

  private updateRunning(dt: number): void {
    const prevZ = this.playerZ;
    this.playerZ -= this.runSpeed * dt;
    this.score += Math.round(dt * 14 + this.squadCount * dt * 0.25);
    this.ultiCharge = Math.min(100, this.ultiCharge + dt * 7.8);

    // 1. Gates
    for (const gate of this.gates) {
      if (gate.triggered) continue;
      if (prevZ >= gate.z && this.playerZ <= gate.z + 0.6) {
        gate.triggered = true;
        const side = this.playerX - (gate.baseX + gate.offsetX) < 0 ? gate.left : gate.right;
        side.mesh.visible = false;
        this.applyGate(side);
      }
    }

    // 2. Seamless 3D Skill Pedestals
    for (const ped of this.pedestals) {
      if (ped.triggered) continue;
      if (prevZ >= ped.z && this.playerZ <= ped.z + 1.0) {
        ped.triggered = true;
        ped.group.visible = false;
        const picked = this.playerX - ped.baseX < 0 ? ped.leftKind : ped.rightKind;
        soundEngine.playPowerUp();
        this.particles.spawnBurst(this.playerX, 1.2, ped.z, 0xfacc15, 22, 8);

        if (picked === "rapid") {
          this.rapidFireTimer = 9;
          this.particles.spawnPopup(this.playerX, 3.0, ped.z, "HIZLI ATEŞ 9sn!", "#fb923c", 1.2);
        } else if (picked === "shield") {
          this.hasShield = true;
          this.updateCrowdBadge();
          this.particles.spawnPopup(this.playerX, 3.0, ped.z, "DEV KALKAN!", "#38bdf8", 1.2);
        } else if (picked === "squad") {
          this.squadCount = Math.min(999, this.squadCount + 15);
          this.updateCrowdBadge();
          this.particles.spawnPopup(this.playerX, 3.0, ped.z, "+15 ASKER!", "#4ade80", 1.2);
        } else {
          this.runCoins += 60;
          this.particles.spawnPopup(this.playerX, 3.0, ped.z, "+60 ALTIN!", "#fde047", 1.2);
        }
      }
    }

    // 3. Orbs & Coins
    for (const orb of this.orbs) {
      if (orb.collected) continue;
      if (orb.kind === "coin" && this.magnetTimer > 0 && Math.abs(orb.z - this.playerZ) < 16) {
        orb.x += (this.playerX - orb.x) * Math.min(1, dt * 10);
        orb.z += (this.playerZ - orb.z) * Math.min(1, dt * 8);
        orb.mesh.position.x = orb.x;
        orb.mesh.position.z = orb.z;
      }

      if (Math.abs(orb.z - this.playerZ) < 1.8 && Math.abs(orb.x - this.playerX) < 1.9) {
        orb.collected = true;
        orb.mesh.visible = false;
        if (orb.kind === "coin") {
          this.runCoins += orb.value;
          this.score += orb.value * 6;
          soundEngine.playCoin();
          this.particles.spawnBurst(orb.x, 1, orb.z, 0xfacc15, 6, 5);
        } else if (orb.kind === "shield") {
          this.hasShield = true;
          this.updateCrowdBadge();
          soundEngine.playPowerUp();
          this.particles.spawnPopup(orb.x, 2.8, orb.z, "KALKAN AKTİF!", "#38bdf8", 1.1);
        } else if (orb.kind === "magnet") {
          this.magnetTimer = 7;
          soundEngine.playPowerUp();
          this.particles.spawnPopup(orb.x, 2.8, orb.z, "ALTIN MIKNATISI!", "#fde047", 1.1);
        } else {
          // Round Golden ? Mystery Orb!
          soundEngine.playGateMystery();
          this.particles.spawnBurst(orb.x, 1.2, orb.z, 0xfbbf24, 24, 8);
          const r = Math.random();
          if (r < 0.25) {
            this.powerBoostTimer = 8.5;
            this.particles.spawnPopup(orb.x, 3, orb.z, "2x GÜÇ PATLAMASI!", "#fb7185", 1.2);
          } else if (r < 0.5) {
            const add = 14 + this.config.levelNumber;
            this.squadCount = Math.min(999, this.squadCount + add);
            this.updateCrowdBadge();
            this.particles.spawnPopup(orb.x, 3, orb.z, `SÜRPRİZ +${add}!`, "#38bdf8", 1.2);
          } else if (r < 0.75) {
            const gold = 35 + this.config.levelNumber * 5;
            this.runCoins += gold;
            this.particles.spawnPopup(orb.x, 3, orb.z, `ALTIN +${gold}!`, "#fde047", 1.2);
          } else {
            this.hasShield = true;
            this.updateCrowdBadge();
            this.particles.spawnPopup(orb.x, 3, orb.z, "SÜRPRİZ KALKAN!", "#7dd3fc", 1.2);
          }
        }
      }
    }

    // 4. Colliding with Barrels, Saws, Patrols
    for (const bar of this.barrels) {
      if (bar.destroyed) continue;
      if (Math.abs(bar.z - this.playerZ) < 1.5 && Math.abs(bar.x - this.playerX) < 1.45) {
        if (bar.kind === "weapon") {
          this.destroyBarrel(bar);
        } else {
          bar.destroyed = true;
          bar.group.visible = false;
          this.applyHazardHit(Math.round(5 + this.config.levelNumber), bar.x, bar.z, "BOM!");
        }
      }
    }

    for (const saw of this.saws) {
      if (saw.hitCooldown > 0 || !saw.mesh.visible) continue;
      if (Math.abs(saw.z - this.playerZ) < 1.5 && Math.abs(saw.x - this.playerX) < 1.7) {
        saw.hitCooldown = 0.65;
        this.applyHazardHit(saw.damage, saw.x, saw.z, "");
      }
    }

    for (const pat of this.patrols) {
      if (pat.defeated) continue;
      if (Math.abs(pat.z - this.playerZ) < 1.7 && Math.abs(pat.x - this.playerX) < 1.7) {
        pat.defeated = true;
        pat.badge.sprite.visible = false;
        this.runCoins += pat.rewardCoins;
        this.applyHazardHit(Math.ceil(pat.hp * 0.7), pat.x, pat.z, "");
      }
    }

    // 5. Enter Active Dodgeable 3D Boss Battle!
    if (this.playerZ <= this.bossZ + 17) {
      this.phase = "clashing";
      this.bossAttackTimer = 1.1;
      this.particles.spawnPopup(0, 4.2, this.bossZ + 4, "BOSS SALDIRILARDAN KAÇ!", "#fde047", 1.2);
      this.emitHud(true);
    }
  }

  private applyGate(half: ShootableGateHalf): void {
    const prev = this.squadCount;
    let next = prev;
    let positive = true;
    let label = "";

    if (half.op === "mystery") {
      soundEngine.playGateMystery();
      const add = 12 + this.config.levelNumber * 2;
      next = prev + add;
      label = `SÜRPRİZ +${add}!`;
    } else if (half.op === "mul") {
      next = prev * half.value;
      label = `x${half.value}!`;
    } else if (half.op === "div") {
      positive = false;
      next = Math.max(1, Math.floor(prev / half.value));
      label = `÷${half.value}`;
    } else {
      next = prev + half.value;
      positive = half.value >= 0;
      label = half.value >= 0 ? `+${half.value}!` : `${half.value}`;
    }

    this.squadCount = Math.min(999, Math.max(0, Math.round(next)));
    this.updateCrowdBadge();

    if (positive) {
      this.comboCount++;
      soundEngine.playGatePositive();
      this.particles.spawnBurst(this.playerX, 1.5, this.playerZ, 0x38bdf8, 18, 7);
      this.particles.spawnPopup(this.playerX, 3.0, this.playerZ, label, "#38bdf8", 1.18);
    } else {
      this.comboCount = 0;
      soundEngine.playGateNegative();
      this.triggerShake(0.25, 0.18);
      this.particles.spawnBurst(this.playerX, 1.5, this.playerZ, 0xf43f5e, 16, 7);
      this.particles.spawnPopup(this.playerX, 3.0, this.playerZ, label, "#fb7185", 1.1);
    }

    if (this.squadCount <= 0) this.finishRun(false);
  }

  private applyHazardHit(loss: number, x: number, z: number, suffix: string): void {
    if (this.hasShield) {
      this.hasShield = false;
      this.updateCrowdBadge();
      soundEngine.playShieldBlock();
      this.particles.spawnBurst(x, 1.2, z, 0x38bdf8, 22, 8);
      this.particles.spawnPopup(x, 2.8, z, "KALKAN KORUDU!", "#7dd3fc", 1.15);
      return;
    }
    if (this.heroShieldCharges > 0) {
      this.heroShieldCharges--;
      soundEngine.playShieldBlock();
      this.particles.spawnBurst(x, 1.2, z, 0x7dd3fc, 22, 8);
      this.particles.spawnPopup(x, 2.8, z, "TANK KALKANI!", "#38bdf8", 1.15);
      return;
    }

    const actual = Math.min(this.squadCount, Math.max(1, loss));
    this.squadCount = Math.max(0, this.squadCount - actual);
    this.comboCount = 0;
    this.hitVignetteTimer = 0.28;
    this.updateCrowdBadge();
    soundEngine.playHit();
    this.triggerShake(0.32, 0.22);
    this.particles.spawnExplosion(x, 1.0, z);
    this.particles.spawnPopup(x, 2.8, z, `-${actual}${suffix ? " " + suffix : ""}`, "#fb7185", 1.1);

    if (this.squadCount <= 0) this.finishRun(false);
  }

  private updateBossFight(dt: number): void {
    // Keep squad positioned at optimal firing range in front of Boss
    const combatZ = this.bossZ + 15.5;
    this.playerZ += (combatZ - this.playerZ) * Math.min(1, dt * 5);
    this.ultiCharge = Math.min(100, this.ultiCharge + dt * 9);

    if (this.bossGroup) {
      this.bossGroup.position.y = Math.abs(Math.sin(this.elapsedTime * 3.5)) * 0.45;
      this.bossGroup.scale.setScalar(this.bossHitFlash > 0 ? 1.05 : 1.0);
    }

    // Spawn telegraphed red warning lanes (faster & tougher at higher levels!)
    const lvl = this.config.levelNumber;
    this.bossAttackTimer -= dt;
    if (this.bossAttackTimer <= 0 && this.bossHp > 0) {
      const lanes = [-2.5, 0, 2.5];
      const count = this.bossPhase2Triggered ? 2 : 1;
      const chosenIndices = new Set<number>();
      while (chosenIndices.size < count) {
        chosenIndices.add(Math.floor(Math.random() * lanes.length));
      }
      for (const idx of chosenIndices) {
        this.spawnBossAttackLane(lanes[idx]);
      }
      this.bossAttackTimer = this.bossPhase2Triggered
        ? Math.max(1.15, 2.1 - lvl * 0.045)
        : Math.max(1.45, 2.6 - lvl * 0.05);
    }

    // Update active boss attacks
    const projSpeed = 25 + Math.min(14, lvl * 0.65);
    for (let i = this.bossAttacks.length - 1; i >= 0; i--) {
      const atk = this.bossAttacks[i];
      if (!atk.fired) {
        atk.telegraphTimer -= dt;
        const pulse = 0.28 + Math.abs(Math.sin(this.elapsedTime * 16)) * 0.35;
        (atk.warningMesh.material as THREE.MeshBasicMaterial).opacity = pulse;
        if (atk.telegraphTimer <= 0) {
          atk.fired = true;
          atk.warningMesh.visible = false;
          atk.projectileMesh.visible = true;
          soundEngine.playExplosion();
        }
      } else {
        atk.projectileZ += projSpeed * dt;
        atk.projectileMesh.position.z = atk.projectileZ;
        atk.projectileMesh.rotation.x += dt * 8;

        // Check if projectile hits player squad!
        if (
          Math.abs(atk.projectileZ - this.playerZ) < 1.6 &&
          Math.abs(atk.laneX - this.playerX) < atk.halfWidth + 0.9
        ) {
          const dmg = Math.max(4, Math.round(this.squadCount * 0.28 + 3));
          this.applyHazardHit(dmg, this.playerX, this.playerZ, "DARBE!");
          this.scene.remove(atk.warningMesh);
          this.scene.remove(atk.projectileMesh);
          this.bossAttacks.splice(i, 1);
          continue;
        }

        if (atk.projectileZ > this.playerZ + 8) {
          this.scene.remove(atk.warningMesh);
          this.scene.remove(atk.projectileMesh);
          this.bossAttacks.splice(i, 1);
        }
      }
    }
  }

  private spawnBossAttackLane(laneX: number): void {
    const warningMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 18),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    warningMesh.rotation.x = -Math.PI / 2;
    warningMesh.position.set(laneX, 0.08, this.bossZ + 9.5);
    this.scene.add(warningMesh);

    const projectileMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 12, 10),
      new THREE.MeshStandardMaterial({
        color: this.biome.bossAccent,
        emissive: 0xef4444,
        emissiveIntensity: 0.85,
      })
    );
    projectileMesh.position.set(laneX, 1.1, this.bossZ + 1.5);
    projectileMesh.visible = false;
    this.scene.add(projectileMesh);

    this.bossAttacks.push({
      laneX,
      halfWidth: 1.15,
      telegraphTimer: 1.15,
      fired: false,
      projectileZ: this.bossZ + 1.5,
      warningMesh,
      projectileMesh,
    });
  }

  private updateBonus(dt: number): void {
    this.playerX += (0 - this.playerX) * Math.min(1, dt * 8);
    this.playerZ -= this.runSpeed * 0.95 * dt;

    for (const stair of this.bonusStairs) {
      if (stair.reached) continue;
      if (this.playerZ <= stair.z) {
        stair.reached = true;
        this.bonusMultiplier = stair.multiplier;
        soundEngine.playBonusStep(stair.index);
        this.particles.spawnBurst(0, 1.5, stair.z, stair.colorHex, 24, 9);
        this.particles.spawnPopup(0, 3.2, stair.z, `BONUS x${stair.multiplier}!`, "#fde047", 1.3);
        this.score += Math.round(130 * stair.multiplier);

        if (this.squadCount <= stair.unitCost) {
          this.squadCount = Math.max(1, this.squadCount);
          this.updateCrowdBadge();
          this.finishRun(true);
          return;
        }
        this.squadCount -= stair.unitCost;
        this.updateCrowdBadge();
      }
    }

    const last = this.bonusStairs[this.bonusStairs.length - 1];
    if (last && this.playerZ <= last.z - 7) {
      this.finishRun(true);
    }
  }

  private finishRun(won: boolean): void {
    if (this.phase === "victory" || this.phase === "defeat") return;
    this.phase = won ? "victory" : "defeat";

    for (const atk of this.bossAttacks) {
      this.scene.remove(atk.warningMesh);
      this.scene.remove(atk.projectileMesh);
    }
    this.bossAttacks = [];

    if (won) {
      soundEngine.playVictory();
      this.particles.spawnConfetti(this.playerX, 2, this.playerZ - 2, 70);
    } else {
      soundEngine.playDefeat();
      this.triggerShake(0.4, 0.3);
    }

    const baseReward = won ? this.baseReward : Math.round(this.baseReward * 0.25);
    const totalCoinsEarned = Math.max(
      this.runCoins,
      Math.round(
        (baseReward + this.runCoins) *
          (won ? this.bonusMultiplier : 1) *
          this.config.incomeMultiplier
      )
    );
    const finalScore = Math.round(
      this.score + (won ? this.squadCount * 22 * this.bonusMultiplier : 0)
    );
    this.score = finalScore;

    const starsEarned = won
      ? this.bonusMultiplier >= 2 || this.squadCount >= 18
        ? 3
        : this.squadCount >= 8 || this.bonusMultiplier >= 1.5
        ? 2
        : 1
      : 0;

    this.emitHud(true);
    this.callbacks.onRunComplete({
      won,
      levelNumber: this.config.levelNumber,
      isEndless: this.config.levelNumber > 20,
      survivingSquad: won ? this.squadCount : 0,
      runCoinsCollected: this.runCoins,
      levelBaseReward: baseReward,
      bonusMultiplier: won ? this.bonusMultiplier : 1,
      incomeMultiplier: this.config.incomeMultiplier,
      totalCoinsEarned,
      score: finalScore,
      starsEarned,
    });
  }

  private syncSoldiersAndCamera(dt: number): void {
    // 0. Update 3D Special Hero marching proudly at the front of the squad!
    this.heroGroup.visible = this.squadCount > 0;
    const heroBounce =
      Math.abs(Math.sin(this.elapsedTime * (this.phase === "ready" ? 3.5 : 10))) * 0.16;
    this.heroGroup.position.set(this.playerX, heroBounce, this.playerZ - 1.35);
    this.heroGroup.rotation.z = this.playerLean * 0.8;

    // 1. Update Player 3D Articulated Soldiers
    const visible = Math.min(115, Math.max(0, this.squadCount));
    const goldenAngle = 2.3999632;
    const spread = Math.min(2.6, 0.45 + Math.sqrt(visible) * 0.26);
    const poses: SoldierPose[] = [];

    for (let i = 0; i < visible; i++) {
      const r = visible === 1 ? 0 : Math.sqrt(i / visible);
      const a = i * goldenAngle;
      const sx = this.playerX + Math.cos(a) * r * spread;
      const sz = this.playerZ + 0.5 + Math.sin(a) * r * spread * 0.85;
      poses.push({
        x: sx,
        y: 0,
        z: sz,
        scale: 0.92,
        rotY: 0,
        leanZ: this.playerLean,
        stridePhase:
          this.phase === "ready"
            ? this.elapsedTime * 3 + i
            : this.elapsedTime * 12 + i * 0.7,
        hasWeapon: true,
      });
    }
    this.playerPool.updatePoses(poses);

    // Shield dome & crowd count badge (hide floating badge in ready lobby so title never collides!)
    this.shieldDome.visible =
      (this.hasShield || this.heroShieldCharges > 0) && this.squadCount > 0;
    this.shieldDome.position.set(this.playerX, 0.1, this.playerZ);
    this.shieldDome.scale.setScalar(0.8 + spread * 0.35);

    this.crowdBadge.sprite.visible = this.squadCount > 0 && this.phase !== "ready";
    this.crowdBadge.sprite.position.set(this.playerX, 2.75, this.playerZ);

    // 2. Update Mid-Track Enemy Patrol 3D Soldiers
    const enemyPoses: SoldierPose[] = [];
    for (const pat of this.patrols) {
      if (pat.defeated || pat.hp <= 0) continue;
      if (Math.abs(pat.z - this.playerZ) > 95) continue;
      const cnt = Math.min(18, Math.ceil(pat.hp));
      for (let i = 0; i < cnt; i++) {
        const r = cnt === 1 ? 0 : Math.sqrt(i / cnt);
        const a = i * goldenAngle;
        enemyPoses.push({
          x: pat.x + Math.cos(a) * r * 1.15,
          y: 0,
          z: pat.z + Math.sin(a) * r * 1.15,
          scale: 0.9,
          rotY: Math.PI,
          leanZ: 0,
          stridePhase: this.elapsedTime * 6 + i,
          hasWeapon: false,
        });
      }
    }
    this.enemyPool.updatePoses(enemyPoses);

    // 3. Smooth Dynamic 3D Camera (Cinematic 3D Hero Orbit on Entry Screen, widens during Boss Battle!)
    if (this.phase === "ready") {
      // Dramatic low-angle 3D hero orbit showcasing the 3D squad, rifles, biome & glowing gates
      const orbitAngle = Math.sin(this.elapsedTime * 0.45) * 0.65;
      const radius = 8.4;
      const desiredCamX = Math.sin(orbitAngle) * radius;
      const desiredCamZ = this.playerZ + Math.cos(orbitAngle) * radius;
      const desiredCamY = 4.6 + Math.sin(this.elapsedTime * 0.7) * 0.45;

      this.camera.position.x += (desiredCamX - this.camera.position.x) * Math.min(1, dt * 4);
      this.camera.position.y += (desiredCamY - this.camera.position.y) * Math.min(1, dt * 4);
      this.camera.position.z += (desiredCamZ - this.camera.position.z) * Math.min(1, dt * 4);
      this.camera.lookAt(0, 1.35, this.playerZ - 6.5);
    } else {
      const isBoss = this.phase === "clashing";
      const roadCx = isBoss
        ? 0
        : sampleRunnerRoadCenter(this.route, this.playerZ, this.trackLength);
      const lookRoadCx = isBoss
        ? 0
        : sampleRunnerRoadCenter(this.route, this.playerZ - 14, this.trackLength);
      const desiredCamY = isBoss ? 12.2 : 9.4;
      const desiredCamZ = this.playerZ + (isBoss ? 14.5 : 11.4);
      const desiredCamX = roadCx * 0.72 + (this.playerX - roadCx) * 0.34;

      const sx =
        this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
      const sy =
        this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;

      this.camera.position.x += (desiredCamX - this.camera.position.x) * Math.min(1, dt * 7);
      this.camera.position.y += (desiredCamY - this.camera.position.y) * Math.min(1, dt * 5);
      this.camera.position.z += (desiredCamZ - this.camera.position.z) * Math.min(1, dt * 7);
      this.camera.position.x += sx;
      this.camera.position.y += sy;
      this.camera.lookAt(
        lookRoadCx * 0.75 + (this.playerX - roadCx) * 0.18,
        isBoss ? 2.0 : 1.1,
        this.playerZ - 14
      );
    }

    // Keep shadow-casting directional light following the squad
    this.dirLight.position.set(this.playerX + 12, 26, this.playerZ + 14);
    this.dirLight.target.position.set(this.playerX, 0, this.playerZ - 8);
  }

  private emitHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 75) return;
    this.lastHudEmit = now;

    const progress = Math.max(0, Math.min(1, -this.playerZ / this.trackLength));
    const weapon = getWeaponTier(this.weaponTier);

    this.callbacks.onHudUpdate({
      phase: this.phase,
      levelNumber: this.config.levelNumber,
      isEndless: this.config.levelNumber > 20,
      progress,
      squadCount: this.squadCount,
      runCoins: this.runCoins,
      score: this.score,
      enemyHp: Math.ceil(this.bossHp),
      enemyMaxHp: this.bossMaxHp,
      enemyName: this.biome.bossName,
      isBossLevel: true,
      bonusMultiplier: this.bonusMultiplier,
      hasShield: this.hasShield,
      magnetSeconds: Math.ceil(this.magnetTimer),
      powerBoostSeconds: Math.ceil(this.powerBoostTimer),
      comboCount: this.comboCount,
      ultiCharge: Math.floor(this.ultiCharge),
      weaponName: weapon.name,
      biomeName: this.biome.name,
      routeName: this.route.nameTr,
      routeNameEn: this.route.nameEn,
      hitVignette: this.hitVignetteTimer > 0,
    });
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
