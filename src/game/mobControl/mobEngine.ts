import { soundEngine } from "@/audio/soundEngine";
import { ParticleSystem } from "../particles";
import type { GamePhase, HudSnapshot, RunSummary } from "../types";

export interface MobControlConfig {
  levelNumber: number;
  fireRate: number; // base units per second
  incomeMultiplier: number;
  unitPower: number;
  cannonBarrels: 1 | 2;
  cannonFireRateMult: number;
  championChargeMult: number;
  cannonBodyColor: string;
  cannonAccentColor: string;
  unitBodyColor: string;
  unitHeadColor: string;
}

interface MobUnit {
  id: number;
  team: "blue" | "red";
  x: number; // normalized 0..1 across arena width
  y: number; // normalized 0..1 (0 = top fortress, 1 = bottom cannon)
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  isChampion: boolean;
  radius: number;
  passedGates: Set<number>;
  bobPhase: number;
}

interface MultiplierGate {
  id: number;
  x: number; // center 0..1
  baseX: number;
  y: number; // 0..1
  width: number; // normalized width
  op: "mul" | "add";
  value: number;
  label: string;
  color: string;
  moving: boolean;
  moveAmp: number;
  moveSpeed: number;
  movePhase: number;
  flash: number;
}

interface MobEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onRunComplete: (summary: RunSummary) => void;
}

const MAX_BLUE_UNITS = 280;
const MAX_RED_UNITS = 220;

export class MobControlEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: MobEngineCallbacks;
  private particles = new ParticleSystem();

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private lastHudEmit = 0;

  private width = 390;
  private height = 693;

  private config: MobControlConfig;
  private phase: GamePhase = "ready";

  // Cannon state
  private cannonX = 0.5;
  private targetCannonX = 0.5;
  private fireAccumulator = 0;
  private championCharge = 0; // 0..100
  private ultiCharge = 35; // 0..100
  private cannonRecoil = 0;

  // Entities
  private units: MobUnit[] = [];
  private gates: MultiplierGate[] = [];
  private nextUnitId = 1;

  // Enemy fortress & wave spawning
  private fortressHp = 350;
  private fortressMaxHp = 350;
  private fortressHitFlash = 0;
  private enemySpawnTimer = 0;
  private enemyChampionTimer = 5.5;
  private waveIndex = 0;

  // Score & Coins
  private runCoins = 0;
  private score = 0;
  private defeatedEnemies = 0;

  // Shake
  private shakeTime = 0;
  private shakeIntensity = 0;

  // Input
  private pointerActive = false;
  private pointerStartX = 0;
  private cannonStartX = 0.5;
  private activeTouchId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private keys = { left: false, right: false };

  // Decorative desert rocks/shrubs
  private desertProps: { x: number; y: number; r: number; kind: "bush" | "rock" }[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    config: MobControlConfig,
    callbacks: MobEngineCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("2D Canvas bağlamı oluşturulamadı.");
    }
    this.ctx = context;
    this.callbacks = callbacks;
    this.config = config;
    this.generateDesertProps();
    this.resetForConfig(config);
    this.bindEvents();
  }

  private generateDesertProps(): void {
    this.desertProps = [];
    for (let i = 0; i < 26; i++) {
      const side = i % 2 === 0 ? 0.04 + (i * 0.017) % 0.09 : 0.88 + (i * 0.013) % 0.09;
      this.desertProps.push({
        x: side,
        y: (i / 26) * 0.92 + 0.04,
        r: 4 + (i % 4) * 2.5,
        kind: i % 3 === 0 ? "rock" : "bush",
      });
    }
  }

  public startLoop(): void {
    this.handleResize();
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;
      this.update(dt);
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
    this.unbindEvents();
  }

  public resetForConfig(config: MobControlConfig): void {
    this.config = config;
    this.phase = "ready";
    this.cannonX = 0.5;
    this.targetCannonX = 0.5;
    this.fireAccumulator = 0;
    this.championCharge = 35;
    this.ultiCharge = 35;
    this.cannonRecoil = 0;
    this.units = [];
    this.nextUnitId = 1;
    this.runCoins = 0;
    this.score = 0;
    this.defeatedEnemies = 0;
    this.shakeTime = 0;
    this.fortressHitFlash = 0;
    this.enemySpawnTimer = 0.4;
    this.enemyChampionTimer = 4.5;
    this.waveIndex = 0;
    this.particles.clear();

    const lvl = Math.max(1, config.levelNumber);
    this.fortressMaxHp = Math.round(240 + lvl * 115 + Math.pow(lvl, 1.3) * 25);
    this.fortressHp = this.fortressMaxHp;

    this.buildArenaGates(lvl);
    // Pre-spawn a small opening red wave in the upper corridor so the arena looks alive immediately!
    this.spawnEnemyWave(Math.min(14, 6 + lvl));
    this.emitHud(true);
  }

  private buildArenaGates(lvl: number): void {
    this.gates = [];
    let gid = 1;

    // Classic Mob Control layout inspired by screenshot:
    // 1. Lower-center/right stacking multiplier corridor (purple x2 / x3 / x4)
    // 2. Left side +2/+3 booster gate
    // 3. Upper moving multiplier gate
    const pattern = lvl % 3;

    if (pattern === 1) {
      // Stacking purple multiplier column on right + blue booster on left (like screenshot!)
      this.gates.push(
        {
          id: gid++,
          x: 0.68,
          baseX: 0.68,
          y: 0.66,
          width: 0.34,
          op: "mul",
          value: 2,
          label: "x2",
          color: "#a855f7",
          moving: false,
          moveAmp: 0,
          moveSpeed: 0,
          movePhase: 0,
          flash: 0,
        },
        {
          id: gid++,
          x: 0.7,
          baseX: 0.7,
          y: 0.51,
          width: 0.32,
          op: "mul",
          value: 3,
          label: "x3",
          color: "#9333ea",
          moving: false,
          moveAmp: 0,
          moveSpeed: 0,
          movePhase: 0,
          flash: 0,
        },
        {
          id: gid++,
          x: 0.28,
          baseX: 0.28,
          y: 0.64,
          width: 0.28,
          op: "add",
          value: 2,
          label: "+2",
          color: "#0ea5e9",
          moving: false,
          moveAmp: 0,
          moveSpeed: 0,
          movePhase: 0,
          flash: 0,
        },
        {
          id: gid++,
          x: 0.5,
          baseX: 0.5,
          y: 0.36,
          width: 0.3,
          op: "mul",
          value: 2,
          label: "x2",
          color: "#06b6d4",
          moving: true,
          moveAmp: 0.22,
          moveSpeed: 1.3 + Math.min(1.2, lvl * 0.08),
          movePhase: 0.5,
          flash: 0,
        }
      );
    } else if (pattern === 2) {
      // Twin moving gates + high-value top purple x4
      this.gates.push(
        {
          id: gid++,
          x: 0.5,
          baseX: 0.5,
          y: 0.67,
          width: 0.32,
          op: "mul",
          value: 2,
          label: "x2",
          color: "#0ea5e9",
          moving: true,
          moveAmp: 0.22,
          moveSpeed: 1.25,
          movePhase: 0,
          flash: 0,
        },
        {
          id: gid++,
          x: 0.5,
          baseX: 0.5,
          y: 0.48,
          width: 0.3,
          op: "mul",
          value: 3,
          label: "x3",
          color: "#a855f7",
          moving: true,
          moveAmp: 0.24,
          moveSpeed: 1.5,
          movePhase: Math.PI,
          flash: 0,
        },
        {
          id: gid++,
          x: 0.7,
          baseX: 0.7,
          y: 0.34,
          width: 0.28,
          op: "mul",
          value: 4,
          label: "x4",
          color: "#c026d3",
          moving: false,
          moveAmp: 0,
          moveSpeed: 0,
          movePhase: 0,
          flash: 0,
        }
      );
    } else {
      // Triple-stack right highway + left shield lane
      this.gates.push(
        {
          id: gid++,
          x: 0.66,
          baseX: 0.66,
          y: 0.68,
          width: 0.32,
          op: "mul",
          value: 2,
          label: "x2",
          color: "#a855f7",
          moving: false,
          moveAmp: 0,
          moveSpeed: 0,
          movePhase: 0,
          flash: 0,
        },
        {
          id: gid++,
          x: 0.68,
          baseX: 0.68,
          y: 0.54,
          width: 0.3,
          op: "mul",
          value: 2,
          label: "x2",
          color: "#9333ea",
          moving: false,
          moveAmp: 0,
          moveSpeed: 0,
          movePhase: 0,
          flash: 0,
        },
        {
          id: gid++,
          x: 0.7,
          baseX: 0.7,
          y: 0.4,
          width: 0.28,
          op: "mul",
          value: 3,
          label: "x3",
          color: "#c026d3",
          moving: false,
          moveAmp: 0,
          moveSpeed: 0,
          movePhase: 0,
          flash: 0,
        },
        {
          id: gid++,
          x: 0.3,
          baseX: 0.3,
          y: 0.58,
          width: 0.28,
          op: "add",
          value: 3,
          label: "+3",
          color: "#0ea5e9",
          moving: true,
          moveAmp: 0.1,
          moveSpeed: 1.4,
          movePhase: 1,
          flash: 0,
        }
      );
    }
  }

  public updateReadyConfig(config: MobControlConfig): void {
    this.config = config;
  }

  public triggerUltimate(): boolean {
    if (this.ultiCharge < 100 || this.phase !== "running") return false;
    this.ultiCharge = 0;
    soundEngine.playExplosion();
    soundEngine.playPowerUp();
    this.triggerShake(13, 0.35);

    // Air Strike: heavy bombardment across the entire arena!
    const strikeDamage = Math.max(8, Math.round(12 * this.config.unitPower));
    for (const u of this.units) {
      if (u.team === "red" && u.hp > 0) {
        u.hp = Math.max(0, u.hp - strikeDamage);
        if (u.hp <= 0) {
          this.defeatedEnemies++;
          this.score += u.isChampion ? 180 : 12;
          this.runCoins += u.isChampion ? 10 : 1;
          this.particles.spawnBurst(
            u.x * this.width,
            u.y * this.height,
            "#f97316",
            6,
            160
          );
        }
      }
    }

    // Heavy strike on Kızıl Kale fortress
    const fortDmg = Math.max(25, Math.round(this.fortressMaxHp * 0.18));
    this.fortressHp = Math.max(0, this.fortressHp - fortDmg);
    this.fortressHitFlash = 0.25;
    this.score += 300;

    for (let i = 0; i < 5; i++) {
      this.particles.spawnExplosion(
        this.width * (0.2 + i * 0.15),
        this.height * (0.22 + (i % 2) * 0.2)
      );
    }
    this.particles.spawnText(
      this.width * 0.5,
      this.height * 0.42,
      "HAVA SALDIRISI!",
      "#fde047",
      1.35
    );

    if (this.fortressHp <= 0) {
      this.finishRun(true);
    } else {
      this.emitHud(true);
    }
    return true;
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

  public handleResize = (): void => {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const nextW = Math.max(280, Math.round(rect.width || window.innerWidth));
    const nextH = Math.max(460, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (
      this.width === nextW &&
      this.height === nextH &&
      this.canvas.width === Math.round(nextW * dpr) &&
      this.canvas.height === Math.round(nextH * dpr)
    ) {
      return;
    }
    this.width = nextW;
    this.height = nextH;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
    this.cannonStartX = this.targetCannonX;
    if (this.phase === "ready") {
      this.startRun();
    }
  }

  private moveDrag(clientX: number): void {
    if (!this.pointerActive) return;
    if (this.phase !== "running" && this.phase !== "ready") return;
    const dx = clientX - this.pointerStartX;
    const nextX = this.cannonStartX + dx / Math.max(200, this.width * 0.78);
    this.targetCannonX = Math.max(0.16, Math.min(0.84, nextX));
    if (this.phase === "ready" && Math.abs(dx) > 4) {
      this.startRun();
    }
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
    const touch = e.touches[0];
    this.activeTouchId = touch.identifier;
    this.beginDrag(touch.clientX);
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (!this.pointerActive || e.touches.length === 0) return;
    if (this.phase === "running" || this.phase === "ready") {
      e.preventDefault();
    }
    let touch = e.touches[0];
    if (this.activeTouchId !== null) {
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === this.activeTouchId) {
          touch = e.touches[i];
          break;
        }
      }
    }
    this.moveDrag(touch.clientX);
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
      x: Math.max(0.14, Math.min(0.86, this.cannonX + xOffset + (Math.random() - 0.5) * 0.03)),
      y: 0.84,
      vx: (Math.random() - 0.5) * 0.025,
      vy: isChampion ? -0.17 : -0.23 - Math.random() * 0.03,
      hp,
      maxHp: hp,
      isChampion,
      radius: isChampion ? 17 : 7.5,
      passedGates: new Set<number>(),
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private spawnEnemyWave(count: number): void {
    const existingRed = this.countTeam("red");
    const toSpawn = Math.min(count, Math.max(0, MAX_RED_UNITS - existingRed));
    const laneCenter = this.waveIndex % 2 === 0 ? 0.3 : 0.45;
    for (let i = 0; i < toSpawn; i++) {
      this.units.push({
        id: this.nextUnitId++,
        team: "red",
        x: Math.max(0.16, Math.min(0.84, laneCenter + (Math.random() - 0.5) * 0.24)),
        y: 0.16 + Math.random() * 0.05,
        vx: (Math.random() - 0.5) * 0.025,
        vy: 0.11 + Math.random() * 0.025 + Math.min(0.05, this.config.levelNumber * 0.003),
        hp: Math.max(1, Math.round(1.3 + this.config.levelNumber * 0.15)),
        maxHp: Math.max(1, Math.round(1.3 + this.config.levelNumber * 0.15)),
        isChampion: false,
        radius: 7.5,
        passedGates: new Set<number>(),
        bobPhase: Math.random() * Math.PI * 2,
      });
    }
    this.waveIndex++;
  }

  private spawnEnemyChampion(): void {
    const lvl = this.config.levelNumber;
    const champHp = Math.round(22 + lvl * 14);
    this.units.push({
      id: this.nextUnitId++,
      team: "red",
      x: 0.3 + (Math.random() - 0.5) * 0.16,
      y: 0.16,
      vx: 0,
      vy: 0.085,
      hp: champHp,
      maxHp: champHp,
      isChampion: true,
      radius: 19,
      passedGates: new Set<number>(),
      bobPhase: 0,
    });
  }

  private update(dt: number): void {
    this.elapsedTime += dt;
    this.particles.update(dt);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }
    if (this.fortressHitFlash > 0) {
      this.fortressHitFlash = Math.max(0, this.fortressHitFlash - dt);
    }
    if (this.cannonRecoil > 0) {
      this.cannonRecoil = Math.max(0, this.cannonRecoil - dt * 8);
    }

    // Animate moving gates
    for (const gate of this.gates) {
      if (gate.moving) {
        gate.x =
          gate.baseX +
          Math.sin(this.elapsedTime * gate.moveSpeed + gate.movePhase) * gate.moveAmp;
      }
      if (gate.flash > 0) {
        gate.flash = Math.max(0, gate.flash - dt * 4);
      }
    }

    if (this.phase === "running") {
      this.updateRunning(dt);
    }

    this.emitHud(false);
  }

  private updateRunning(dt: number): void {
    // Keyboard cannon movement
    const keySpeed = 0.85;
    if (this.keys.left) {
      this.targetCannonX = Math.max(0.16, this.targetCannonX - keySpeed * dt);
    }
    if (this.keys.right) {
      this.targetCannonX = Math.min(0.84, this.targetCannonX + keySpeed * dt);
    }
    this.cannonX += (this.targetCannonX - this.cannonX) * Math.min(1, dt * 14);

    // Continuous auto-fire from the equipped cannon
    const effectiveFireRate = this.config.fireRate * this.config.cannonFireRateMult;
    this.fireAccumulator += dt * effectiveFireRate;
    this.ultiCharge = Math.min(100, this.ultiCharge + dt * 5.8);

    while (this.fireAccumulator >= 1) {
      this.fireAccumulator -= 1;
      if (this.config.cannonBarrels === 2) {
        this.spawnBlueUnit(false, -0.045);
        this.spawnBlueUnit(false, 0.045);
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
        this.particles.spawnBurst(
          this.cannonX * this.width,
          0.83 * this.height,
          this.config.cannonAccentColor,
          18,
          180
        );
        this.particles.spawnText(
          this.cannonX * this.width,
          0.77 * this.height,
          "DEV ŞAMPİYON!",
          "#fde047",
          1.12
        );
      }
    }

    // Spawn red enemy waves & Giant Yellow Enemy Champions
    this.enemySpawnTimer -= dt;
    if (this.enemySpawnTimer <= 0) {
      const waveSize = Math.min(20, 6 + Math.floor(this.config.levelNumber * 1.1));
      this.spawnEnemyWave(waveSize);
      this.enemySpawnTimer = Math.max(2.1, 3.6 - this.config.levelNumber * 0.08);
    }

    this.enemyChampionTimer -= dt;
    if (this.enemyChampionTimer <= 0) {
      this.spawnEnemyChampion();
      this.enemyChampionTimer = Math.max(5.5, 9.5 - this.config.levelNumber * 0.2);
    }

    // Move units & check multiplier gates
    const newlySpawned: MobUnit[] = [];
    let currentBlueCount = this.countTeam("blue");

    for (const u of this.units) {
      u.x += u.vx * dt;
      u.y += u.vy * dt;

      // Gentle funnel toward center fortress in top 32% of arena
      if (u.team === "blue" && u.y < 0.34) {
        u.x += (0.5 - u.x) * dt * 1.8;
      }

      // Keep inside canyon rails
      if (u.x < 0.14) {
        u.x = 0.14;
        u.vx = Math.abs(u.vx) * 0.5;
      } else if (u.x > 0.86) {
        u.x = 0.86;
        u.vx = -Math.abs(u.vx) * 0.5;
      }

      // Blue units crossing multiplier gates!
      if (u.team === "blue") {
        for (const gate of this.gates) {
          if (u.passedGates.has(gate.id)) continue;
          if (
            Math.abs(u.y - gate.y) < 0.022 &&
            Math.abs(u.x - gate.x) < gate.width * 0.5
          ) {
            u.passedGates.add(gate.id);
            gate.flash = 1;

            const clonesToMake =
              gate.op === "mul" ? gate.value - 1 : gate.value;
            const allowed = Math.min(
              clonesToMake,
              Math.max(0, MAX_BLUE_UNITS - currentBlueCount)
            );

            for (let c = 0; c < allowed; c++) {
              currentBlueCount++;
              const clonePassed = new Set(u.passedGates);
              newlySpawned.push({
                id: this.nextUnitId++,
                team: "blue",
                x: Math.max(
                  0.15,
                  Math.min(0.85, u.x + (Math.random() - 0.5) * 0.07)
                ),
                y: u.y + (Math.random() - 0.5) * 0.018,
                vx: (Math.random() - 0.5) * 0.04,
                vy: u.vy,
                hp: u.hp,
                maxHp: u.maxHp,
                isChampion: false,
                radius: 7.5,
                passedGates: clonePassed,
                bobPhase: Math.random() * Math.PI * 2,
              });
            }

            // If at visual unit cap, boost existing unit's HP/damage instead so multipliers ALWAYS matter!
            if (allowed < clonesToMake) {
              u.hp += (clonesToMake - allowed) * this.config.unitPower;
              u.maxHp = Math.max(u.maxHp, u.hp);
            }

            this.score += clonesToMake * 4;
          }
        }
      }
    }

    if (newlySpawned.length > 0) {
      for (const n of newlySpawned) this.units.push(n);
    }

    // Blue vs Red real-time collisions
    const blues = this.units.filter((u) => u.team === "blue" && u.hp > 0);
    const reds = this.units.filter((u) => u.team === "red" && u.hp > 0);

    for (const b of blues) {
      if (b.hp <= 0) continue;
      for (const r of reds) {
        if (r.hp <= 0) continue;
        const dx = (b.x - r.x) * this.width;
        const dy = (b.y - r.y) * this.height;
        const minDist = b.radius + r.radius;
        if (dx * dx + dy * dy < minDist * minDist) {
          const dmgToRed = Math.min(r.hp, b.hp * 1.05);
          const dmgToBlue = Math.min(b.hp, r.hp);
          r.hp -= dmgToRed;
          b.hp -= dmgToBlue;

          if (r.hp <= 0) {
            this.defeatedEnemies++;
            this.score += r.isChampion ? 180 : 12;
            this.runCoins += r.isChampion ? 12 : 1;
            soundEngine.playClashPop();
            this.particles.spawnBurst(
              r.x * this.width,
              r.y * this.height,
              r.isChampion ? "#facc15" : "#ef4444",
              r.isChampion ? 18 : 5,
              150
            );
            if (r.isChampion) {
              this.particles.spawnText(
                r.x * this.width,
                r.y * this.height - 20,
                "DEV DÜŞMAN YENİLDİ!",
                "#fde047",
                1.08
              );
              this.triggerShake(7, 0.2);
            }
          }
          if (b.hp <= 0) {
            this.particles.spawnBurst(
              b.x * this.width,
              b.y * this.height,
              "#38bdf8",
              4,
              120
            );
            break;
          }
        }
      }
    }

    // Check fortress hits (blue reaching top) & defense breach (red reaching bottom)
    for (const u of this.units) {
      if (u.hp <= 0) continue;
      if (u.team === "blue" && u.y <= 0.16) {
        const dmg = Math.max(1, Math.round(u.hp * (u.isChampion ? 1.8 : 1.1)));
        this.fortressHp = Math.max(0, this.fortressHp - dmg);
        this.fortressHitFlash = 0.08;
        this.score += dmg * 8;
        this.runCoins += u.isChampion ? 5 : 1;
        u.hp = 0;
        soundEngine.playClashPop();
        this.particles.spawnBurst(
          u.x * this.width,
          0.15 * this.height,
          "#38bdf8",
          6,
          160
        );
        this.triggerShake(2.5, 0.06);

        if (this.fortressHp <= 0) {
          this.finishRun(true);
          return;
        }
      } else if (u.team === "red" && u.y >= 0.81) {
        this.finishRun(false);
        return;
      }
    }

    // Prune dead units
    this.units = this.units.filter((u) => u.hp > 0);
  }

  private finishRun(won: boolean): void {
    if (this.phase === "victory" || this.phase === "defeat") return;
    this.phase = won ? "victory" : "defeat";

    if (won) {
      soundEngine.playVictory();
      this.particles.spawnExplosion(this.width * 0.5, this.height * 0.14);
      this.particles.spawnConfetti(this.width, this.height, 95);
      this.triggerShake(12, 0.35);
    } else {
      soundEngine.playDefeat();
      this.triggerShake(10, 0.3);
    }

    const survivingBlue = this.countTeam("blue");
    const baseReward = won
      ? Math.round(55 + this.config.levelNumber * 18)
      : Math.round(15 + this.config.levelNumber * 5);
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
    });
  }

  private render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const shakeX =
      this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
    const shakeY =
      this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // 1. Desert Canyon Backdrop (matching Mob Control screenshot aesthetic!)
    const sandGrad = ctx.createLinearGradient(0, 0, 0, h);
    sandGrad.addColorStop(0, "#e7c9a9");
    sandGrad.addColorStop(0.5, "#d6b08c");
    sandGrad.addColorStop(1, "#c49a74");
    ctx.fillStyle = sandGrad;
    ctx.fillRect(-20, -20, w + 40, h + 40);

    // Desert bushes & rocks on the canyon sides
    for (const prop of this.desertProps) {
      const px = prop.x * w;
      const py = prop.y * h;
      if (prop.kind === "bush") {
        ctx.fillStyle = "#8a9a5b";
        ctx.beginPath();
        ctx.arc(px, py, prop.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "#a38263";
        ctx.beginPath();
        ctx.ellipse(px, py, prop.r * 1.2, prop.r * 0.8, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Main Arena Road & Metallic Guardrails
    const trackLeft = w * 0.11;
    const trackRight = w * 0.89;
    const trackW = trackRight - trackLeft;

    // Outer metallic rails
    ctx.fillStyle = "#64748b";
    ctx.fillRect(trackLeft - 8, 0, trackW + 16, h);

    // Inner sandy-concrete arena surface
    const arenaGrad = ctx.createLinearGradient(trackLeft, 0, trackRight, 0);
    arenaGrad.addColorStop(0, "#cbb59d");
    arenaGrad.addColorStop(0.5, "#dfd0be");
    arenaGrad.addColorStop(1, "#cbb59d");
    ctx.fillStyle = arenaGrad;
    ctx.fillRect(trackLeft, 0, trackW, h);

    // Subtle white lane divider lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 14]);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.16);
    ctx.lineTo(w * 0.5, h * 0.8);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Bottom Yellow-Black Hazard Defense Line
    const defY = h * 0.805;
    ctx.save();
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(trackLeft, defY, trackW, 10);
    ctx.fillStyle = "#facc15";
    for (let sx = trackLeft; sx < trackRight; sx += 22) {
      ctx.fillRect(sx, defY, 11, 10);
    }
    ctx.restore();

    // 4. Top Red Enemy Fortress (Base)
    this.drawFortress(ctx, w, h);

    // 5. Multiplier Gates (Purple / Blue glowing energy bars)
    for (const gate of this.gates) {
      this.drawGate(ctx, gate, w, h);
    }

    // 6. All Blue & Red Units + Giant Yellow/Blue Champions (sorted top to bottom)
    const sorted = [...this.units].sort((a, b) => a.y - b.y);
    for (const u of sorted) {
      this.drawMobUnit(ctx, u, w, h);
    }

    // 7. Bottom Blue Armored Cannon + Champion Charge Bar
    this.drawCannon(ctx, w, h);

    // 8. Particles & Floating Combat Text
    this.particles.render(ctx);

    ctx.restore();
  }

  private drawFortress(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const cx = w * 0.5;
    const baseY = h * 0.145;
    const bw = w * 0.58;
    const bh = 48;

    ctx.save();
    // Fortress body
    ctx.fillStyle = this.fortressHitFlash > 0 ? "#ffffff" : "#991b1b";
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, baseY - bh * 0.6, bw, bh, 12);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#fca5a5";
    ctx.stroke();

    // Side turrets
    ctx.fillStyle = "#7f1d1d";
    ctx.beginPath();
    ctx.arc(cx - bw * 0.44, baseY - bh * 0.25, 16, 0, Math.PI * 2);
    ctx.arc(cx + bw * 0.44, baseY - bh * 0.25, 16, 0, Math.PI * 2);
    ctx.fill();

    // Gate archway
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.arc(cx, baseY + bh * 0.35, 18, Math.PI, 0);
    ctx.fill();

    // Fortress HP bar
    const barW = bw * 0.82;
    const barH = 14;
    const barY = baseY - bh * 0.48;
    const ratio = Math.max(0, this.fortressHp / Math.max(1, this.fortressMaxHp));

    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.beginPath();
    ctx.roundRect(cx - barW / 2, barY, barW, barH, 7);
    ctx.fill();

    if (ratio > 0) {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.roundRect(cx - barW / 2 + 2, barY + 2, Math.max(4, (barW - 4) * ratio), barH - 4, 5);
      ctx.fill();
    }

    ctx.font = "900 11px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(`KIZIL KALE: ${Math.ceil(this.fortressHp)}`, cx, barY + barH / 2 + 0.5);
    ctx.restore();
  }

  private drawGate(
    ctx: CanvasRenderingContext2D,
    gate: MultiplierGate,
    w: number,
    h: number
  ): void {
    const gx = gate.x * w;
    const gy = gate.y * h;
    const gw = gate.width * w;
    const gh = 28;

    ctx.save();
    // Glowing translucent portal bar
    ctx.fillStyle = gate.flash > 0.2 ? "#ffffff" : gate.color;
    ctx.globalAlpha = gate.flash > 0.2 ? 0.92 : 0.84;
    ctx.beginPath();
    ctx.roundRect(gx - gw / 2, gy - gh / 2, gw, gh, 8);
    ctx.fill();

    // Metallic end caps
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(gx - gw / 2 - 3, gy - gh / 2 - 2, 7, gh + 4);
    ctx.fillRect(gx + gw / 2 - 4, gy - gh / 2 - 2, 7, gh + 4);

    // Bold white label
    ctx.font = "900 18px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.82)";
    ctx.strokeText(gate.label, gx, gy + 1);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(gate.label, gx, gy + 1);
    ctx.restore();
  }

  private drawMobUnit(
    ctx: CanvasRenderingContext2D,
    u: MobUnit,
    w: number,
    h: number
  ): void {
    const px = u.x * w;
    const py = u.y * h;
    const bounce = Math.abs(Math.sin(this.elapsedTime * 11 + u.bobPhase)) * (u.isChampion ? 4 : 2.5);

    ctx.save();
    // Shadow
    ctx.fillStyle = "rgba(15, 23, 42, 0.25)";
    ctx.beginPath();
    ctx.ellipse(px, py + u.radius * 0.55, u.radius * 0.85, u.radius * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    if (u.isChampion) {
      // Giant Yellow Enemy Champion (like screenshot!) or Giant Blue Champion
      const isEnemy = u.team === "red";
      ctx.fillStyle = isEnemy ? "#facc15" : "#0ea5e9";
      ctx.beginPath();
      ctx.arc(px, py - bounce, u.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = isEnemy ? "#dc2626" : "#fde047";
      ctx.stroke();

      // Crest / eyes
      ctx.fillStyle = isEnemy ? "#dc2626" : "#ffffff";
      ctx.beginPath();
      ctx.arc(px - 5, py - bounce - 3, 2.5, 0, Math.PI * 2);
      ctx.arc(px + 5, py - bounce - 3, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Overhead HP Bar for Giant Champions (just like the screenshot's 246 / 600 bars!)
      const barW = 46;
      const barH = 9;
      const by = py - u.radius - 16 - bounce;
      const ratio = Math.max(0, u.hp / Math.max(1, u.maxHp));
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.beginPath();
      ctx.roundRect(px - barW / 2, by, barW, barH, 4);
      ctx.fill();

      ctx.fillStyle = isEnemy ? "#ef4444" : "#38bdf8";
      ctx.beginPath();
      ctx.roundRect(px - barW / 2 + 1.5, by + 1.5, Math.max(3, (barW - 3) * ratio), barH - 3, 3);
      ctx.fill();

      ctx.font = "900 10px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 3;
      const label = `${Math.ceil(u.hp)}`;
      ctx.strokeText(label, px, by - 1);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, px, by - 1);
    } else {
      // Standard bouncy mob unit
      ctx.fillStyle = u.team === "blue" ? this.config.unitBodyColor : "#dc2626";
      ctx.beginPath();
      ctx.arc(px, py - bounce, u.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = u.team === "blue" ? this.config.unitHeadColor : "#fca5a5";
      ctx.beginPath();
      ctx.arc(px - 2, py - bounce - 2, u.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawCannon(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const cx = this.cannonX * w;
    const cy = h * 0.885 + this.cannonRecoil * 5;

    ctx.save();
    // Wheels
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.roundRect(cx - 34, cy - 6, 12, 22, 4);
    ctx.roundRect(cx + 22, cy - 6, 12, 22, 4);
    ctx.fill();

    const barrelGrad = ctx.createLinearGradient(cx - 24, cy - 34, cx + 24, cy - 34);
    barrelGrad.addColorStop(0, this.config.cannonBodyColor);
    barrelGrad.addColorStop(0.5, this.config.cannonAccentColor);
    barrelGrad.addColorStop(1, this.config.cannonBodyColor);

    if (this.config.cannonBarrels === 2) {
      // Twin-Barrel Cannon!
      ctx.fillStyle = barrelGrad;
      ctx.beginPath();
      ctx.roundRect(cx - 24, cy - 35, 20, 44, 8);
      ctx.roundRect(cx + 4, cy - 35, 20, 44, 8);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#f8fafc";
      ctx.stroke();

      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.roundRect(cx - 22, cy - 40, 16, 8, 3);
      ctx.roundRect(cx + 6, cy - 40, 16, 8, 3);
      ctx.fill();
    } else {
      // Single Barrel Cannon
      ctx.fillStyle = barrelGrad;
      ctx.beginPath();
      ctx.roundRect(cx - 20, cy - 34, 40, 44, 12);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#e0f2fe";
      ctx.stroke();

      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.roundRect(cx - 17, cy - 39, 34, 9, 4);
      ctx.fill();
    }

    // Champion Charge Gauge below cannon
    const barW = 54;
    const barH = 8;
    const by = cy + 16;
    ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
    ctx.beginPath();
    ctx.roundRect(cx - barW / 2, by, barW, barH, 4);
    ctx.fill();

    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.roundRect(
      cx - barW / 2 + 1.5,
      by + 1.5,
      Math.max(2, (barW - 3) * (this.championCharge / 100)),
      barH - 3,
      3
    );
    ctx.fill();
    ctx.restore();
  }
}
