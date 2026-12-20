import { soundEngine } from "@/audio/soundEngine";
import { generateLevel } from "./levelGenerator";
import { ParticleSystem } from "./particles";
import { projectPoint, renderGame } from "./renderer";
import type {
  GamePhase,
  GateOption,
  HudSnapshot,
  LevelData,
  PlayerConfig,
  RunSummary,
} from "./types";

interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onRunComplete: (summary: RunSummary) => void;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;
  private particles = new ParticleSystem();

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private lastHudEmit = 0;

  private width = 390;
  private height = 693;

  private config: PlayerConfig;
  private level: LevelData;
  private phase: GamePhase = "ready";

  private playerZ = 0;
  private playerX = 0;
  private targetX = 0;
  private playerLean = 0;
  private squadCount = 5;
  private runCoins = 0;
  private score = 0;
  private bonusMultiplier = 1;

  // Power-ups & Combo state
  private hasShield = false;
  private magnetTimer = 0;
  private powerBoostTimer = 0;
  private comboCount = 0;
  private ultiCharge = 40; // starts partially charged so player experiences Ulti quickly

  // Screen shake & clash effects
  private shakeTime = 0;
  private shakeIntensity = 0;
  private clashPulse = 0;
  private clashAccumulator = 0;
  private bossHitFlash = 0;

  // Input state
  private pointerActive = false;
  private pointerStartX = 0;
  private playerStartX = 0;
  private activeTouchId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private keys = { left: false, right: false };

  constructor(
    canvas: HTMLCanvasElement,
    config: PlayerConfig,
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("2D Canvas bağlamı oluşturulamadı.");
    }
    this.ctx = context;
    this.callbacks = callbacks;
    this.config = config;
    this.level = generateLevel(config.levelNumber);
    this.resetForConfig(config);
    this.bindEvents();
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

  public resetForConfig(config: PlayerConfig): void {
    this.config = config;
    this.level = generateLevel(config.levelNumber);
    this.phase = "ready";
    this.playerZ = 0;
    this.playerX = 0;
    this.targetX = 0;
    this.playerLean = 0;
    this.squadCount = config.startingSquad;
    this.runCoins = 0;
    this.score = 0;
    this.bonusMultiplier = 1;
    this.hasShield = false;
    this.magnetTimer = 0;
    this.powerBoostTimer = 0;
    this.comboCount = 0;
    this.ultiCharge = 40;
    this.shakeTime = 0;
    this.clashPulse = 0;
    this.clashAccumulator = 0;
    this.bossHitFlash = 0;
    this.particles.clear();
    this.emitHud(true);
  }

  public updateReadySquad(config: PlayerConfig): void {
    this.config = config;
    if (this.phase === "ready") {
      this.squadCount = config.startingSquad;
      this.emitHud(true);
    }
  }

  public triggerUltimate(): boolean {
    if (this.ultiCharge < 100) return false;
    if (this.phase !== "running" && this.phase !== "clashing") return false;

    this.ultiCharge = 0;
    soundEngine.playExplosion();
    soundEngine.playPowerUp();
    this.triggerShake(13, 0.35);

    // Meteor Shower: smash upcoming obstacles & patrols within 55 units ahead!
    for (const obs of this.level.obstacles) {
      const dz = obs.z - this.playerZ;
      if (dz >= -2 && dz <= 58 && !obs.triggered) {
        obs.triggered = true;
        obs.hitCooldown = 99;
        const op = projectPoint(obs.x, Math.max(2, dz), this.width, this.height);
        this.particles.spawnExplosion(op.x, op.y - 20);
      }
    }

    for (const patrol of this.level.patrols) {
      const dz = patrol.z - this.playerZ;
      if (dz >= -2 && dz <= 58 && !patrol.defeated) {
        patrol.defeated = true;
        this.runCoins += patrol.rewardCoins;
        this.score += patrol.count * 25;
        const pp = projectPoint(patrol.x, Math.max(2, dz), this.width, this.height);
        this.particles.spawnExplosion(pp.x, pp.y - 20);
      }
    }

    // If clashing with Boss, deal heavy meteor blast damage!
    if (this.phase === "clashing" && this.level.encounter.hp > 0) {
      const blastDmg = Math.max(15, Math.round(this.level.encounter.maxHp * 0.28));
      this.level.encounter.hp = Math.max(0, this.level.encounter.hp - blastDmg);
      this.bossHitFlash = 0.25;
    }

    // Reinforce squad +12 units!
    const reinforce = 12 + Math.floor(this.level.levelNumber * 0.8);
    this.squadCount = Math.min(999, this.squadCount + reinforce);
    this.score += 220;

    // Dramatic meteor blasts across the viewport
    for (let i = 0; i < 4; i++) {
      this.particles.spawnExplosion(
        this.width * (0.2 + i * 0.2),
        this.height * (0.35 + (i % 2) * 0.12)
      );
    }
    this.particles.spawnText(
      this.width * 0.5,
      this.height * 0.42,
      `METEOR YAĞMURU! +${reinforce}`,
      "#fde047",
      1.32
    );

    this.emitHud(true);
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
    this.playerStartX = this.targetX;

    if (this.phase === "ready") {
      this.startRun();
    }
  }

  private moveDrag(clientX: number): void {
    if (!this.pointerActive) return;
    if (this.phase !== "running" && this.phase !== "ready") return;

    const dx = clientX - this.pointerStartX;
    const roadPixels = this.width * 0.42;
    const nextX = this.playerStartX + (dx / Math.max(120, roadPixels)) * 1.1;
    this.targetX = Math.max(-0.82, Math.min(0.82, nextX));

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

  private update(dt: number): void {
    this.elapsedTime += dt;
    this.particles.update(dt);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    if (this.bossHitFlash > 0) {
      this.bossHitFlash = Math.max(0, this.bossHitFlash - dt);
    }

    if (this.magnetTimer > 0 && this.phase === "running") {
      this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    }

    if (
      this.powerBoostTimer > 0 &&
      (this.phase === "running" || this.phase === "clashing")
    ) {
      this.powerBoostTimer = Math.max(0, this.powerBoostTimer - dt);
    }

    // Animate moving gates and obstacles
    for (const gate of this.level.gates) {
      if (gate.moving) {
        gate.offsetX =
          Math.sin(this.elapsedTime * gate.moveSpeed + gate.movePhase) *
          gate.moveAmp;
      }
    }

    for (const obs of this.level.obstacles) {
      if (obs.kind === "saw" || obs.kind === "roller") {
        obs.spinAngle += dt * 7.5;
      }
      if (obs.moving) {
        obs.x =
          obs.baseX +
          Math.sin(this.elapsedTime * obs.moveSpeed + obs.movePhase) *
            obs.moveAmp;
      }
      if (obs.hitCooldown > 0) {
        obs.hitCooldown = Math.max(0, obs.hitCooldown - dt);
      }
    }

    if (this.phase === "running") {
      this.updateRunning(dt);
    } else if (this.phase === "clashing") {
      this.updateClashing(dt);
    } else if (this.phase === "bonus") {
      this.updateBonus(dt);
    }

    this.emitHud(false);
  }

  private updateRunning(dt: number): void {
    const keySpeed = 1.95;
    if (this.keys.left) {
      this.targetX = Math.max(-0.82, this.targetX - keySpeed * dt);
    }
    if (this.keys.right) {
      this.targetX = Math.min(0.82, this.targetX + keySpeed * dt);
    }

    const prevX = this.playerX;
    this.playerX += (this.targetX - this.playerX) * Math.min(1, dt * 13);
    const velX = (this.playerX - prevX) / Math.max(0.001, dt);
    const desiredLean = Math.max(-1, Math.min(1, velX * 0.45));
    this.playerLean += (desiredLean - this.playerLean) * Math.min(1, dt * 12);

    const prevZ = this.playerZ;
    this.playerZ += this.level.speed * dt;
    this.score += Math.round(dt * 12 + this.squadCount * dt * 0.25);
    this.ultiCharge = Math.min(100, this.ultiCharge + dt * 7.5);

    const playerScreen = projectPoint(this.playerX, 0, this.width, this.height);

    // 1. Check Math Gates
    for (const gate of this.level.gates) {
      if (gate.triggered) continue;
      if (prevZ <= gate.z && this.playerZ >= gate.z - 0.5) {
        gate.triggered = true;
        const relX = this.playerX - gate.offsetX;
        const side: "left" | "right" = relX < 0 ? "left" : "right";
        gate.chosenSide = side;
        const chosen = side === "left" ? gate.left : gate.right;
        this.applyGate(chosen, playerScreen.x, playerScreen.y - 55);
      }
    }

    // 2. Check Power-Ups (Shield & Magnet)
    for (const pu of this.level.powerUps) {
      if (pu.collected) continue;
      const dz = Math.abs(pu.z - this.playerZ);
      const dx = Math.abs(pu.x - this.playerX);
      const crowdRadius = Math.min(0.45, 0.2 + Math.sqrt(this.squadCount) * 0.025);
      if (dz < 2.6 && dx < crowdRadius + 0.18) {
        pu.collected = true;
        soundEngine.playPowerUp();
        const pp = projectPoint(pu.x, 0, this.width, this.height);
        if (pu.kind === "shield") {
          this.hasShield = true;
          this.particles.spawnBurst(pp.x, pp.y - 25, "#38bdf8", 22, 210);
          this.particles.spawnText(pp.x, pp.y - 60, "KALKAN AKTİF!", "#7dd3fc", 1.15);
        } else {
          this.magnetTimer = 6.5;
          this.particles.spawnBurst(pp.x, pp.y - 25, "#facc15", 22, 210);
          this.particles.spawnText(pp.x, pp.y - 60, "ALTIN MIKNATISI!", "#fde047", 1.15);
        }
        this.score += 75;
      }
    }

    // 2b. Check ? Mystery Boxes (Surprise Crates!)
    for (const box of this.level.mysteryBoxes) {
      if (box.collected) continue;
      const dz = Math.abs(box.z - this.playerZ);
      const dx = Math.abs(box.x - this.playerX);
      const crowdRadius = Math.min(0.45, 0.2 + Math.sqrt(this.squadCount) * 0.025);
      if (dz < 2.6 && dx < crowdRadius + 0.2) {
        box.collected = true;
        soundEngine.playGateMystery();
        const bp = projectPoint(box.x, 0, this.width, this.height);
        this.particles.spawnBurst(bp.x, bp.y - 25, "#facc15", 26, 240);
        this.triggerShake(4, 0.12);
        this.score += 110;

        if (box.reward === "squad_burst") {
          const bonus = 12 + Math.floor(this.level.levelNumber * 1.8);
          this.squadCount = Math.min(999, this.squadCount + bonus);
          this.particles.spawnText(bp.x, bp.y - 62, `SÜRPRİZ +${bonus} ASKER!`, "#38bdf8", 1.2);
        } else if (box.reward === "power_boost") {
          this.powerBoostTimer = 8.5;
          this.particles.spawnBurst(bp.x, bp.y - 25, "#f43f5e", 18, 220);
          this.particles.spawnText(bp.x, bp.y - 62, "2x GÜÇ PATLAMASI!", "#fb7185", 1.22);
        } else if (box.reward === "gold_rain") {
          const gold = 25 + this.level.levelNumber * 5;
          this.runCoins += gold;
          this.particles.spawnText(bp.x, bp.y - 62, `ALTIN YAĞMURU +${gold}!`, "#fde047", 1.2);
        } else if (box.reward === "shield") {
          this.hasShield = true;
          this.particles.spawnText(bp.x, bp.y - 62, "SÜRPRİZ KALKAN!", "#7dd3fc", 1.18);
        } else if (box.reward === "magnet") {
          this.magnetTimer = 8;
          this.particles.spawnText(bp.x, bp.y - 62, "SÜPER MIKNATIS!", "#fde047", 1.18);
        } else if (box.reward === "double_squad") {
          this.squadCount = Math.min(999, this.squadCount * 2);
          this.particles.spawnConfetti(this.width, this.height, 30);
          this.particles.spawnText(bp.x, bp.y - 66, "SÜPER KUTU x2 ORDU!", "#fde047", 1.3);
        }
      }
    }

    // 3. Check Coins (with Magnet pull!)
    for (const coin of this.level.coins) {
      if (coin.collected) continue;
      const dz = coin.z - this.playerZ;
      if (this.magnetTimer > 0 && dz > -2 && dz < 16) {
        coin.x += (this.playerX - coin.x) * Math.min(1, dt * 9);
        coin.z += (this.playerZ - coin.z) * Math.min(1, dt * 6);
      }

      const absDz = Math.abs(coin.z - this.playerZ);
      const dx = Math.abs(coin.x - this.playerX);
      const crowdRadius = Math.min(0.44, 0.18 + Math.sqrt(this.squadCount) * 0.025);
      if (absDz < 2.3 && dx < crowdRadius + 0.16) {
        coin.collected = true;
        this.runCoins += coin.value;
        this.score += coin.value * 6;
        soundEngine.playCoin();
        const cp = projectPoint(coin.x, 0, this.width, this.height);
        this.particles.spawnBurst(cp.x, cp.y - 22, "#facc15", 7, 110);
      }
    }

    // 4. Check Mid-Track Mini Enemy Patrols
    for (const patrol of this.level.patrols) {
      if (patrol.defeated) continue;
      const dz = Math.abs(patrol.z - this.playerZ);
      if (dz < 2.2) {
        const crowdRadius = Math.min(0.36, 0.16 + Math.sqrt(this.squadCount) * 0.02);
        const dx = Math.abs(patrol.x - this.playerX);
        if (dx < 0.28 + crowdRadius) {
          patrol.defeated = true;
          const pp = projectPoint(patrol.x, 0, this.width, this.height);

          if (this.hasShield) {
            this.hasShield = false;
            soundEngine.playShieldBlock();
            this.runCoins += patrol.rewardCoins;
            this.score += patrol.count * 20;
            this.particles.spawnBurst(pp.x, pp.y - 25, "#38bdf8", 24, 220);
            this.particles.spawnText(
              pp.x,
              pp.y - 58,
              `KALKAN EZDİ! +${patrol.rewardCoins}`,
              "#7dd3fc",
              1.1
            );
            this.triggerShake(6, 0.18);
          } else {
            const effectiveLoss = Math.max(
              1,
              Math.round(patrol.count / this.config.unitPower)
            );
            const actualLoss = Math.min(this.squadCount, effectiveLoss);
            this.squadCount = Math.max(0, this.squadCount - actualLoss);
            soundEngine.playClashPop();
            this.particles.spawnBurst(pp.x, pp.y - 20, "#f43f5e", 18, 200);
            this.triggerShake(7, 0.2);

            if (this.squadCount > 0) {
              this.runCoins += patrol.rewardCoins;
              this.score += patrol.count * 18;
              this.particles.spawnText(
                pp.x,
                pp.y - 55,
                `-${actualLoss} • +${patrol.rewardCoins} ALTIN`,
                "#fde047",
                1.0
              );
            } else {
              this.finishRun(false);
              return;
            }
          }
        }
      }
    }

    // 5. Check Obstacles
    for (const obs of this.level.obstacles) {
      if (obs.triggered || obs.hitCooldown > 0) continue;
      const dz = Math.abs(obs.z - this.playerZ);
      if (dz < 2.0) {
        const crowdRadius = Math.min(0.35, 0.14 + Math.sqrt(this.squadCount) * 0.02);
        const dx = Math.abs(obs.x - this.playerX);
        if (dx < obs.width * 0.5 + crowdRadius) {
          const op = projectPoint(obs.x, 0, this.width, this.height);

          // Shield absorbs the entire obstacle hit!
          if (this.hasShield) {
            this.hasShield = false;
            if (obs.kind === "barrel") obs.triggered = true;
            else obs.hitCooldown = 0.7;
            soundEngine.playShieldBlock();
            this.particles.spawnBurst(op.x, op.y - 25, "#38bdf8", 24, 220);
            this.particles.spawnText(op.x, op.y - 58, "KALKAN KORUDU!", "#7dd3fc", 1.15);
            this.triggerShake(5, 0.16);
            continue;
          }

          const loss = Math.min(this.squadCount, obs.damage);
          this.squadCount = Math.max(0, this.squadCount - loss);
          this.comboCount = 0;

          if (obs.kind === "barrel") {
            obs.triggered = true;
            soundEngine.playExplosion();
            this.particles.spawnExplosion(op.x, op.y - 25);
            this.particles.spawnText(op.x, op.y - 55, `-${loss} BOM!`, "#f97316", 1.1);
            this.triggerShake(11, 0.28);
          } else {
            obs.hitCooldown = 0.55;
            soundEngine.playHit();
            this.particles.spawnBurst(op.x, op.y - 20, "#ef4444", 14, 180);
            this.particles.spawnText(op.x, op.y - 50, `-${loss}`, "#f43f5e", 1.0);
            this.triggerShake(7, 0.2);
          }

          if (this.squadCount <= 0) {
            this.finishRun(false);
            return;
          }
        }
      }
    }

    // 6. Check Boss / Enemy Army arrival
    if (this.playerZ >= this.level.encounter.z - 5.5) {
      this.phase = "clashing";
      this.targetX = 0;
      this.playerLean = 0;
      this.emitHud(true);
    }
  }

  private applyGate(option: GateOption, sx: number, sy: number): void {
    const prev = this.squadCount;
    let next = prev;
    let displayText = option.label;
    let positive = option.isPositive;

    if (option.isMystery && option.mysteryOutcome) {
      const m = option.mysteryOutcome;
      positive = m.isPositive;
      displayText = `SÜRPRİZ ${m.label}`;
      if (m.op === "add") next = prev + m.value;
      else if (m.op === "mul") next = prev * m.value;
      else if (m.op === "sub") next = Math.max(0, prev - m.value);
      soundEngine.playGateMystery();
    } else if (option.op === "add") {
      next = prev + option.value;
      displayText = `+${option.value}!`;
    } else if (option.op === "mul") {
      next = prev * option.value;
      displayText = `x${option.value}!`;
    } else if (option.op === "sub") {
      next = Math.max(0, prev - option.value);
      displayText = `-${option.value}`;
    } else if (option.op === "div") {
      next = Math.max(1, Math.floor(prev / option.value));
      displayText = `÷${option.value}`;
    }

    this.squadCount = Math.min(999, Math.max(0, Math.round(next)));

    if (!option.isMystery) {
      if (positive) {
        soundEngine.playGatePositive();
      } else {
        soundEngine.playGateNegative();
        this.triggerShake(6, 0.18);
      }
    }

    if (positive) {
      this.comboCount += 1;
      const gain = Math.max(1, this.squadCount - prev);
      const comboBonus = this.comboCount >= 3 ? 1.5 : 1;
      this.score += Math.round(gain * 10 * comboBonus);
      this.particles.spawnBurst(
        sx,
        sy,
        option.isMystery ? "#facc15" : "#38bdf8",
        20,
        220
      );
      this.particles.spawnText(
        sx,
        sy - 12,
        this.comboCount >= 3 ? `${displayText} (${this.comboCount}x KOMBO!)` : displayText,
        option.isMystery || this.comboCount >= 3 ? "#fde047" : "#38bdf8",
        1.22
      );
    } else {
      this.comboCount = 0;
      this.particles.spawnBurst(sx, sy, "#f43f5e", 18, 200);
      this.particles.spawnText(sx, sy - 12, displayText, "#fb7185", 1.1);
    }

    if (this.squadCount <= 0) {
      this.finishRun(false);
    }
  }

  private updateClashing(dt: number): void {
    this.playerX += (0 - this.playerX) * Math.min(1, dt * 8);
    this.playerLean *= 0.85;
    const desiredZ = this.level.encounter.z - 3.6;
    this.playerZ += (desiredZ - this.playerZ) * Math.min(1, dt * 5);
    this.clashPulse += dt;

    // More readable, dramatic clash rhythm
    const ticksPerSecond = Math.min(
      30,
      Math.max(10, (this.squadCount + this.level.encounter.hp) * 0.28)
    );
    this.clashAccumulator += dt * ticksPerSecond;

    const screenCenter = projectPoint(0, 2, this.width, this.height);

    while (this.clashAccumulator >= 1) {
      this.clashAccumulator -= 1;

      if (this.squadCount <= 0 || this.level.encounter.hp <= 0) break;

      const activePower =
        this.config.unitPower * (this.powerBoostTimer > 0 ? 2 : 1);
      const damageToEnemy = activePower;
      this.level.encounter.hp = Math.max(0, this.level.encounter.hp - damageToEnemy);
      this.squadCount = Math.max(0, this.squadCount - 1);
      this.score += Math.round(18 * activePower);
      this.bossHitFlash = 0.06;

      soundEngine.playClashPop();
      this.triggerShake(3.0, 0.08);

      const rx = screenCenter.x + (Math.random() - 0.5) * 65;
      const ry = screenCenter.y - 25 + (Math.random() - 0.5) * 35;
      this.particles.spawnBurst(
        rx,
        ry,
        Math.random() < 0.5 ? "#38bdf8" : "#ef4444",
        4,
        150
      );
    }

    if (this.level.encounter.hp <= 0) {
      const bp = projectPoint(0, 2, this.width, this.height);
      this.particles.spawnExplosion(bp.x, bp.y - 40);
      this.particles.spawnText(
        bp.x,
        bp.y - 80,
        this.level.encounter.isBoss ? "BOSS YENİLDİ!" : "ZAFER!",
        "#fde047",
        1.35
      );
      this.triggerShake(12, 0.35);
      this.score += 250 + this.level.levelNumber * 60;

      if (this.squadCount > 0) {
        this.phase = "bonus";
        this.emitHud(true);
      } else {
        this.squadCount = 1;
        this.finishRun(true);
      }
    } else if (this.squadCount <= 0) {
      this.finishRun(false);
    }
  }

  private updateBonus(dt: number): void {
    this.playerX += (0 - this.playerX) * Math.min(1, dt * 8);
    this.playerZ += this.level.speed * 0.92 * dt;

    const playerScreen = projectPoint(0, 0, this.width, this.height);

    for (const stair of this.level.bonusStairs) {
      if (stair.reached) continue;
      if (this.playerZ >= stair.z) {
        stair.reached = true;
        this.bonusMultiplier = stair.multiplier;
        soundEngine.playBonusStep(stair.index);
        this.particles.spawnBurst(playerScreen.x, playerScreen.y - 30, stair.color, 22, 230);
        this.particles.spawnText(
          playerScreen.x,
          playerScreen.y - 68,
          `BONUS ${stair.label}!`,
          "#fde047",
          1.3
        );
        this.score += Math.round(120 * stair.multiplier);

        if (this.squadCount <= stair.unitCost) {
          this.squadCount = Math.max(1, this.squadCount);
          this.finishRun(true);
          return;
        }
        this.squadCount -= stair.unitCost;
      }
    }

    const lastStair = this.level.bonusStairs[this.level.bonusStairs.length - 1];
    if (this.playerZ >= lastStair.z + 10) {
      this.finishRun(true);
    }
  }

  private finishRun(won: boolean): void {
    if (this.phase === "victory" || this.phase === "defeat") return;
    this.phase = won ? "victory" : "defeat";

    if (won) {
      soundEngine.playVictory();
      this.particles.spawnConfetti(this.width, this.height, 95);
    } else {
      soundEngine.playDefeat();
      this.triggerShake(10, 0.3);
    }

    const baseReward = won
      ? this.level.baseReward
      : Math.round(this.level.baseReward * 0.25);
    const totalCoinsEarned = Math.max(
      this.runCoins,
      Math.round(
        (baseReward + this.runCoins) *
          (won ? this.bonusMultiplier : 1) *
          this.config.incomeMultiplier
      )
    );
    const finalScore = Math.round(
      this.score + (won ? this.squadCount * 20 * this.bonusMultiplier : 0)
    );
    this.score = finalScore;

    this.emitHud(true);
    this.callbacks.onRunComplete({
      won,
      levelNumber: this.level.levelNumber,
      isEndless: this.level.isEndless,
      survivingSquad: won ? this.squadCount : 0,
      runCoinsCollected: this.runCoins,
      levelBaseReward: baseReward,
      bonusMultiplier: won ? this.bonusMultiplier : 1,
      incomeMultiplier: this.config.incomeMultiplier,
      totalCoinsEarned,
      score: finalScore,
    });
  }

  private emitHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 65) return;
    this.lastHudEmit = now;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      levelNumber: this.level.levelNumber,
      isEndless: this.level.isEndless,
      progress: Math.max(0, Math.min(1, this.playerZ / this.level.length)),
      squadCount: this.squadCount,
      runCoins: this.runCoins,
      score: this.score,
      enemyHp: Math.ceil(this.level.encounter.hp),
      enemyMaxHp: this.level.encounter.maxHp,
      enemyName: this.level.encounter.name,
      isBossLevel: this.level.encounter.isBoss,
      bonusMultiplier: this.bonusMultiplier,
      hasShield: this.hasShield,
      magnetSeconds: Math.ceil(this.magnetTimer),
      powerBoostSeconds: Math.ceil(this.powerBoostTimer),
      comboCount: this.comboCount,
      ultiCharge: Math.floor(this.ultiCharge),
    });
  }

  private render(): void {
    const shakeX =
      this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
    const shakeY =
      this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;

    renderGame(this.ctx, {
      width: this.width,
      height: this.height,
      time: this.elapsedTime,
      phase: this.phase,
      level: this.level,
      playerZ: this.playerZ,
      playerX: this.playerX,
      playerLean: this.playerLean,
      squadCount: this.squadCount,
      hasShield: this.hasShield,
      magnetActive: this.magnetTimer > 0,
      powerBoostActive: this.powerBoostTimer > 0,
      comboCount: this.comboCount,
      unitBodyColor: this.config.unitBodyColor,
      unitHeadColor: this.config.unitHeadColor,
      clashPulse: this.clashPulse,
      bossHitFlash: this.bossHitFlash,
      shakeX,
      shakeY,
      particles: this.particles,
    });
  }
}
