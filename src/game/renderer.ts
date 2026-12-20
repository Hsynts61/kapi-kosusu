import type { ParticleSystem } from "./particles";
import type {
  BonusStair,
  BossEncounter,
  CoinItem,
  GamePhase,
  GateOption,
  GatePair,
  LevelData,
  LevelTheme,
  MiniPatrol,
  MysteryBoxItem,
  Obstacle,
  PowerUpItem,
  SceneryProp,
} from "./types";

export interface RenderState {
  width: number;
  height: number;
  time: number;
  phase: GamePhase;
  level: LevelData;
  playerZ: number;
  playerX: number;
  playerLean: number; // -1 to 1 horizontal velocity lean
  squadCount: number;
  hasShield: boolean;
  magnetActive: boolean;
  powerBoostActive: boolean;
  comboCount: number;
  clashPulse: number;
  bossHitFlash: number;
  shakeX: number;
  shakeY: number;
  particles: ParticleSystem;
}

interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
}

const FOCAL = 28;
const DRAW_DISTANCE = 140;

export function projectPoint(
  worldX: number,
  relZ: number,
  width: number,
  height: number
): ProjectedPoint {
  const horizonY = height * 0.25;
  const playerY = height * 0.78;
  const halfRoadAtPlayer = width * 0.43;

  const clampedZ = Math.max(-10, relZ);
  const scale = FOCAL / (FOCAL + clampedZ);
  const y = horizonY + (playerY - horizonY) * scale;
  const x = width * 0.5 + worldX * halfRoadAtPlayer * scale;
  return { x, y, scale };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function renderGame(
  ctx: CanvasRenderingContext2D,
  state: RenderState
): void {
  const { width, height, level, playerZ, time, shakeX, shakeY } = state;

  ctx.save();
  ctx.translate(shakeX, shakeY);

  // 1. Sky background
  const horizonY = height * 0.25;
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 35);
  skyGrad.addColorStop(0, level.theme.skyTop);
  skyGrad.addColorStop(1, level.theme.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-20, -20, width + 40, horizonY + 55);

  // Stylized sun / horizon glow
  const sunGrad = ctx.createRadialGradient(
    width * 0.5,
    horizonY - 8,
    4,
    width * 0.5,
    horizonY - 8,
    width * 0.48
  );
  sunGrad.addColorStop(0, level.theme.horizonGlow);
  sunGrad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, width, horizonY + 30);

  // Distant mountain silhouettes on horizon
  ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 2);
  ctx.lineTo(width * 0.14, horizonY - 26);
  ctx.lineTo(width * 0.3, horizonY - 6);
  ctx.lineTo(width * 0.48, horizonY - 34);
  ctx.lineTo(width * 0.68, horizonY - 10);
  ctx.lineTo(width * 0.86, horizonY - 28);
  ctx.lineTo(width, horizonY - 4);
  ctx.lineTo(width, horizonY + 4);
  ctx.closePath();
  ctx.fill();

  // Soft drifting clouds
  ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 137 + time * (5 + i * 1.8)) % (width + 120)) - 60;
    const cy = 42 + (i % 3) * 26;
    const cw = 48 + (i % 2) * 24;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, 13, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - cw * 0.35, cy + 4, cw * 0.55, 10, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.35, cy + 4, cw * 0.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Side terrain below horizon
  const sideGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  sideGrad.addColorStop(0, level.theme.skyBottom);
  sideGrad.addColorStop(0.22, level.theme.accent);
  sideGrad.addColorStop(1, "#0f172a");
  ctx.fillStyle = sideGrad;
  ctx.fillRect(-20, horizonY, width + 40, height - horizonY + 30);

  // 2. 2.5D Perspective Road
  const farRelZ = DRAW_DISTANCE;
  const nearRelZ = -9;

  const farLeft = projectPoint(-1.05, farRelZ, width, height);
  const farRight = projectPoint(1.05, farRelZ, width, height);
  const nearLeft = projectPoint(-1.05, nearRelZ, width, height);
  const nearRight = projectPoint(1.05, nearRelZ, width, height);

  // Outer glowing guardrails
  ctx.fillStyle = level.theme.roadEdge;
  ctx.beginPath();
  ctx.moveTo(farLeft.x - 4, farLeft.y);
  ctx.lineTo(farRight.x + 4, farRight.y);
  ctx.lineTo(nearRight.x + 18, nearRight.y);
  ctx.lineTo(nearLeft.x - 18, nearLeft.y);
  ctx.closePath();
  ctx.fill();

  // Main track deck
  const roadGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  roadGrad.addColorStop(0, "#cbd5e1");
  roadGrad.addColorStop(0.25, level.theme.roadMain);
  roadGrad.addColorStop(1, "#e2e8f0");
  ctx.fillStyle = roadGrad;
  ctx.beginPath();
  ctx.moveTo(farLeft.x, farLeft.y);
  ctx.lineTo(farRight.x, farRight.y);
  ctx.lineTo(nearRight.x, nearRight.y);
  ctx.lineTo(nearLeft.x, nearLeft.y);
  ctx.closePath();
  ctx.fill();

  // Subtle side lane borders
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(farLeft.x, farLeft.y);
  ctx.lineTo(nearLeft.x, nearLeft.y);
  ctx.moveTo(farRight.x, farRight.y);
  ctx.lineTo(nearRight.x, nearRight.y);
  ctx.stroke();

  // Animated road center dashes
  const stripeSpacing = 10;
  const firstStripeZ = Math.floor(playerZ / stripeSpacing) * stripeSpacing;
  ctx.fillStyle = level.theme.roadStripe;
  for (
    let wz = firstStripeZ - stripeSpacing;
    wz < playerZ + DRAW_DISTANCE;
    wz += stripeSpacing
  ) {
    const rz1 = wz - playerZ;
    const rz2 = wz + 4.5 - playerZ;
    if (rz2 < -8 || rz1 > DRAW_DISTANCE) continue;
    const p1L = projectPoint(-0.035, Math.max(-8, rz1), width, height);
    const p1R = projectPoint(0.035, Math.max(-8, rz1), width, height);
    const p2L = projectPoint(-0.035, Math.min(DRAW_DISTANCE, rz2), width, height);
    const p2R = projectPoint(0.035, Math.min(DRAW_DISTANCE, rz2), width, height);

    ctx.beginPath();
    ctx.moveTo(p2L.x, p2L.y);
    ctx.lineTo(p2R.x, p2R.y);
    ctx.lineTo(p1R.x, p1R.y);
    ctx.lineTo(p1L.x, p1L.y);
    ctx.closePath();
    ctx.fill();
  }

  // Finish checkered line before boss arena
  const finishRelZ = level.length - 6 - playerZ;
  if (finishRelZ > -8 && finishRelZ < DRAW_DISTANCE) {
    drawCheckeredLine(ctx, finishRelZ, width, height);
  }

  // Bonus multiplier stairs painted on the track past the boss
  for (const stair of level.bonusStairs) {
    const rz = stair.z - playerZ;
    if (rz > -10 && rz < DRAW_DISTANCE) {
      drawBonusStair(ctx, stair, rz, width, height);
    }
  }

  // 3. Depth-sorted 3D entities (far to near)
  type DrawItem = { z: number; draw: () => void };
  const items: DrawItem[] = [];

  // Roadside scenery props
  for (const prop of level.scenery) {
    const rz = prop.z - playerZ;
    if (rz > -6 && rz < DRAW_DISTANCE) {
      items.push({
        z: rz,
        draw: () => drawSceneryProp(ctx, prop, rz, width, height, level.theme),
      });
    }
  }

  for (const gate of level.gates) {
    const rz = gate.z - playerZ;
    if (rz > -6 && rz < DRAW_DISTANCE) {
      items.push({
        z: rz,
        draw: () => drawGatePair(ctx, gate, rz, width, height, time),
      });
    }
  }

  for (const obs of level.obstacles) {
    if (obs.triggered && obs.kind === "barrel") continue;
    const rz = obs.z - playerZ;
    if (rz > -6 && rz < DRAW_DISTANCE) {
      items.push({
        z: rz,
        draw: () => drawObstacle(ctx, obs, rz, width, height),
      });
    }
  }

  for (const pu of level.powerUps) {
    if (pu.collected) continue;
    const rz = pu.z - playerZ;
    if (rz > -5 && rz < DRAW_DISTANCE) {
      items.push({
        z: rz,
        draw: () => drawPowerUp(ctx, pu, rz, width, height, time),
      });
    }
  }

  for (const box of level.mysteryBoxes) {
    if (box.collected) continue;
    const rz = box.z - playerZ;
    if (rz > -5 && rz < DRAW_DISTANCE) {
      items.push({
        z: rz,
        draw: () => drawMysteryBox(ctx, box, rz, width, height, time),
      });
    }
  }

  for (const patrol of level.patrols) {
    if (patrol.defeated || patrol.count <= 0) continue;
    const rz = patrol.z - playerZ;
    if (rz > -6 && rz < DRAW_DISTANCE) {
      items.push({
        z: rz,
        draw: () => drawMiniPatrol(ctx, patrol, rz, width, height, time),
      });
    }
  }

  for (const coin of level.coins) {
    if (coin.collected) continue;
    const rz = coin.z - playerZ;
    if (rz > -5 && rz < DRAW_DISTANCE) {
      items.push({
        z: rz,
        draw: () => drawCoin(ctx, coin, rz, width, height, time),
      });
    }
  }

  const bossRelZ = level.encounter.z - playerZ;
  if (level.encounter.hp > 0 && bossRelZ > -8 && bossRelZ < DRAW_DISTANCE) {
    items.push({
      z: bossRelZ,
      draw: () =>
        drawEncounter(
          ctx,
          level.encounter,
          bossRelZ,
          width,
          height,
          time,
          state.clashPulse,
          state.bossHitFlash
        ),
    });
  }

  if (state.squadCount > 0) {
    items.push({
      z: 0,
      draw: () =>
        drawPlayerCrowd(
          ctx,
          state.playerX,
          state.playerLean,
          state.squadCount,
          width,
          height,
          time,
          state.phase,
          state.hasShield,
          state.magnetActive,
          state.powerBoostActive,
          state.comboCount
        ),
    });
  }

  items.sort((a, b) => b.z - a.z);
  for (const item of items) {
    item.draw();
  }

  // 4. Particles & floating texts on top
  state.particles.render(ctx);

  ctx.restore();
}

function drawSceneryProp(
  ctx: CanvasRenderingContext2D,
  prop: SceneryProp,
  relZ: number,
  width: number,
  height: number,
  theme: LevelTheme
) {
  const p = projectPoint(prop.side * prop.offsetOut, relZ, width, height);
  const s = p.scale * prop.scale;
  if (s < 0.08) return;

  ctx.save();
  if (prop.kind === "tree") {
    const trunkW = Math.max(2, 7 * s);
    const trunkH = Math.max(8, 28 * s);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(p.x - trunkW / 2, p.y - trunkH, trunkW, trunkH);

    // Layered foliage cones/circles
    ctx.fillStyle = theme.propPrimary;
    ctx.beginPath();
    ctx.arc(p.x, p.y - trunkH - 12 * s, 18 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = theme.propSecondary;
    ctx.beginPath();
    ctx.arc(p.x - 4 * s, p.y - trunkH - 18 * s, 12 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (prop.kind === "crystal") {
    const h = 38 * s;
    const w = 13 * s;
    ctx.fillStyle = theme.propSecondary;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h);
    ctx.lineTo(p.x + w, p.y - h * 0.25);
    ctx.lineTo(p.x + w * 0.6, p.y);
    ctx.lineTo(p.x - w * 0.6, p.y);
    ctx.lineTo(p.x - w, p.y - h * 0.25);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h);
    ctx.lineTo(p.x, p.y);
    ctx.lineTo(p.x - w * 0.6, p.y);
    ctx.lineTo(p.x - w, p.y - h * 0.25);
    ctx.closePath();
    ctx.fill();
  } else {
    // Banner pylon
    const poleW = Math.max(2, 4 * s);
    const poleH = 44 * s;
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(p.x - poleW / 2, p.y - poleH, poleW, poleH);

    ctx.fillStyle = theme.roadEdge;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - poleH);
    ctx.lineTo(p.x - prop.side * 18 * s, p.y - poleH + 7 * s);
    ctx.lineTo(p.x, p.y - poleH + 15 * s);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawPowerUp(
  ctx: CanvasRenderingContext2D,
  pu: PowerUpItem,
  relZ: number,
  width: number,
  height: number,
  time: number
) {
  const p = projectPoint(pu.x, relZ, width, height);
  const scale = p.scale;
  const r = Math.max(8, 22 * scale);
  const bob = Math.sin(time * 4.5 + pu.bobPhase) * 6 * scale;
  const cy = p.y - r * 1.4 + bob;

  ctx.save();
  // Ground glow shadow
  ctx.fillStyle =
    pu.kind === "shield"
      ? "rgba(56, 189, 248, 0.35)"
      : "rgba(245, 158, 11, 0.35)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r * 1.0, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pulsing outer ring
  const pulse = 1 + Math.sin(time * 7 + pu.bobPhase) * 0.12;
  ctx.strokeStyle = pu.kind === "shield" ? "#7dd3fc" : "#fde047";
  ctx.lineWidth = Math.max(1.5, 3 * scale);
  ctx.beginPath();
  ctx.arc(p.x, cy, r * 1.15 * pulse, 0, Math.PI * 2);
  ctx.stroke();

  // Inner orb
  const grad = ctx.createRadialGradient(
    p.x - r * 0.25,
    cy - r * 0.25,
    r * 0.1,
    p.x,
    cy,
    r
  );
  if (pu.kind === "shield") {
    grad.addColorStop(0, "#e0f2fe");
    grad.addColorStop(0.5, "#38bdf8");
    grad.addColorStop(1, "#0284c7");
  } else {
    grad.addColorStop(0, "#fef9c3");
    grad.addColorStop(0.5, "#f59e0b");
    grad.addColorStop(1, "#db2777");
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(p.x, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Clear icon inside orb
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 ${Math.max(10, Math.round(18 * scale))}px system-ui`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(pu.kind === "shield" ? "🛡️" : "🧲", p.x, cy + 1);
  ctx.restore();
}

function drawMysteryBox(
  ctx: CanvasRenderingContext2D,
  box: MysteryBoxItem,
  relZ: number,
  width: number,
  height: number,
  time: number
) {
  const p = projectPoint(box.x, relZ, width, height);
  const scale = p.scale;
  const size = Math.max(14, 42 * scale);
  const bob = Math.abs(Math.sin(time * 4 + box.bobPhase)) * 7 * scale;
  const left = p.x - size * 0.5;
  const top = p.y - size - bob;

  ctx.save();
  // Ground glow shadow
  ctx.fillStyle = "rgba(250, 204, 21, 0.35)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, size * 0.65, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Top 3D lid bevel
  const bevel = size * 0.22;
  ctx.fillStyle = "#fde047";
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left + bevel * 0.6, top - bevel);
  ctx.lineTo(left + size + bevel * 0.6, top - bevel);
  ctx.lineTo(left + size, top);
  ctx.closePath();
  ctx.fill();

  // Right 3D side panel
  ctx.fillStyle = "#b45309";
  ctx.beginPath();
  ctx.moveTo(left + size, top);
  ctx.lineTo(left + size + bevel * 0.6, top - bevel);
  ctx.lineTo(left + size + bevel * 0.6, top + size - bevel);
  ctx.lineTo(left + size, top + size);
  ctx.closePath();
  ctx.fill();

  // Front crate face
  const faceGrad = ctx.createLinearGradient(left, top, left, top + size);
  faceGrad.addColorStop(0, "#fbbf24");
  faceGrad.addColorStop(1, "#d97706");
  ctx.fillStyle = faceGrad;
  drawRoundedRect(ctx, left, top, size, size, 6 * scale);
  ctx.fill();

  // Crisp metallic border & corner rivets
  ctx.strokeStyle = "#fef3c7";
  ctx.lineWidth = Math.max(1.5, 2.5 * scale);
  ctx.stroke();

  const inset = size * 0.14;
  ctx.fillStyle = "#78350f";
  const rivetR = Math.max(1.2, 2.2 * scale);
  const corners = [
    [left + inset, top + inset],
    [left + size - inset, top + inset],
    [left + inset, top + size - inset],
    [left + size - inset, top + size - inset],
  ];
  for (const [rx, ry] of corners) {
    ctx.beginPath();
    ctx.arc(rx, ry, rivetR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bold pulsing ? symbol
  const qScale = 1 + Math.sin(time * 6 + box.bobPhase) * 0.08;
  ctx.font = `900 ${Math.max(11, Math.round(28 * scale * qScale))}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(2, 4 * scale);
  ctx.strokeStyle = "#78350f";
  ctx.strokeText("?", p.x, top + size * 0.54);
  ctx.fillStyle = "#ffffff";
  ctx.fillText("?", p.x, top + size * 0.54);

  ctx.restore();
}

function drawMiniPatrol(
  ctx: CanvasRenderingContext2D,
  patrol: MiniPatrol,
  relZ: number,
  width: number,
  height: number,
  time: number
) {
  const center = projectPoint(patrol.x, relZ, width, height);
  const scale = center.scale;
  const visible = Math.min(20, Math.max(1, patrol.count));
  const goldenAngle = 2.3999632;
  const spread = Math.min(36, 10 + Math.sqrt(visible) * 5.2) * scale;

  const units: { x: number; y: number; bounce: number }[] = [];
  for (let i = 0; i < visible; i++) {
    const r = visible === 1 ? 0 : Math.sqrt(i / visible);
    const angle = i * goldenAngle;
    const dx = Math.cos(angle) * r * spread;
    const dy = Math.sin(angle) * r * spread * 0.45;
    const bounce = Math.abs(Math.sin(time * 7 + i * 0.8)) * 3.5;
    units.push({ x: center.x + dx, y: center.y + dy, bounce });
  }
  units.sort((a, b) => a.y - b.y);
  for (const u of units) {
    drawUnit(ctx, u.x, u.y, scale * 0.88, "#e11d48", "#fb7185", u.bounce, 0);
  }

  // Count badge above patrol
  const pillY = center.y - spread * 0.5 - 30 * scale;
  const label = `${patrol.count}`;
  ctx.save();
  ctx.font = `900 ${Math.max(10, Math.round(15 * scale))}px system-ui`;
  const textW = Math.max(24, ctx.measureText(label).width + 16 * scale);
  const pillH = Math.max(15, 22 * scale);
  drawRoundedRect(
    ctx,
    center.x - textW / 2,
    pillY - pillH / 2,
    textW,
    pillH,
    pillH / 2
  );
  ctx.fillStyle = "#be123c";
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, center.x, pillY + 1);
  ctx.restore();
}

function drawCheckeredLine(
  ctx: CanvasRenderingContext2D,
  relZ: number,
  width: number,
  height: number
) {
  const cols = 10;
  const rows = 2;
  const depth = 2.4;
  for (let r = 0; r < rows; r++) {
    const zNear = relZ + r * depth;
    const zFar = zNear + depth;
    for (let c = 0; c < cols; c++) {
      const x1 = -1 + (c / cols) * 2;
      const x2 = -1 + ((c + 1) / cols) * 2;
      const p1 = projectPoint(x1, zNear, width, height);
      const p2 = projectPoint(x2, zNear, width, height);
      const p3 = projectPoint(x2, zFar, width, height);
      const p4 = projectPoint(x1, zFar, width, height);
      ctx.fillStyle = (r + c) % 2 === 0 ? "#0f172a" : "#ffffff";
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawBonusStair(
  ctx: CanvasRenderingContext2D,
  stair: BonusStair,
  relZ: number,
  width: number,
  height: number
) {
  const zNear = Math.max(-7, relZ - 5);
  const zFar = relZ + 7;
  const pNL = projectPoint(-1.0, zNear, width, height);
  const pNR = projectPoint(1.0, zNear, width, height);
  const pFL = projectPoint(-1.0, zFar, width, height);
  const pFR = projectPoint(1.0, zFar, width, height);

  ctx.save();
  ctx.fillStyle = stair.color;
  ctx.globalAlpha = stair.reached ? 0.96 : 0.78;
  ctx.beginPath();
  ctx.moveTo(pFL.x, pFL.y);
  ctx.lineTo(pFR.x, pFR.y);
  ctx.lineTo(pNR.x, pNR.y);
  ctx.lineTo(pNL.x, pNL.y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = Math.max(1.5, 3 * pNL.scale);
  ctx.stroke();

  const center = projectPoint(0, relZ, width, height);
  const fontSize = Math.max(11, Math.round(30 * center.scale));
  ctx.globalAlpha = 1;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(15, 23, 42, 0.7)";
  ctx.lineWidth = Math.max(2, 4 * center.scale);
  ctx.strokeText(`BONUS ${stair.label}`, center.x, center.y);
  ctx.fillText(`BONUS ${stair.label}`, center.x, center.y);
  ctx.restore();
}

function drawSingleGate(
  ctx: CanvasRenderingContext2D,
  option: GateOption,
  xLeftWorld: number,
  xRightWorld: number,
  relZ: number,
  width: number,
  height: number,
  time: number,
  dimmed: boolean
) {
  const pL = projectPoint(xLeftWorld, relZ, width, height);
  const pR = projectPoint(xRightWorld, relZ, width, height);
  const scale = pL.scale;
  const gateW = pR.x - pL.x;
  const gateH = Math.max(18, 92 * scale);
  const topY = pL.y - gateH;

  ctx.save();
  if (dimmed) ctx.globalAlpha = 0.25;

  let fillTop = "rgba(14, 165, 233, 0.74)";
  let fillBot = "rgba(37, 99, 235, 0.9)";
  let frameColor = "#38bdf8";
  if (option.isMystery) {
    fillTop = "rgba(250, 204, 21, 0.8)";
    fillBot = "rgba(217, 119, 6, 0.92)";
    frameColor = "#fef08a";
  } else if (!option.isPositive) {
    fillTop = "rgba(244, 63, 94, 0.78)";
    fillBot = "rgba(190, 18, 60, 0.92)";
    frameColor = "#fda4af";
  }

  const grad = ctx.createLinearGradient(pL.x, topY, pL.x, pL.y);
  grad.addColorStop(0, fillTop);
  grad.addColorStop(1, fillBot);
  ctx.fillStyle = grad;
  drawRoundedRect(ctx, pL.x + 2, topY, Math.max(4, gateW - 4), gateH, 8 * scale);
  ctx.fill();

  const sheenOffset = ((time * 1.1) % 1) * gateH;
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(
    pL.x + 4,
    topY + sheenOffset * 0.65,
    Math.max(2, gateW - 8),
    Math.max(3, 12 * scale)
  );

  const pillarW = Math.max(3, 7 * scale);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(pL.x, topY - pillarW * 0.4, pillarW, gateH + pillarW * 0.4);
  ctx.fillRect(pR.x - pillarW, topY - pillarW * 0.4, pillarW, gateH + pillarW * 0.4);
  ctx.fillStyle = frameColor;
  ctx.fillRect(pL.x, topY - pillarW * 0.4, gateW, Math.max(3, 8 * scale));

  const fontSize = Math.max(10, Math.round(32 * scale));
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(2, 4.5 * scale);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.78)";
  ctx.strokeText(option.label, (pL.x + pR.x) * 0.5, topY + gateH * 0.52);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(option.label, (pL.x + pR.x) * 0.5, topY + gateH * 0.52);

  ctx.restore();
}

function drawGatePair(
  ctx: CanvasRenderingContext2D,
  gate: GatePair,
  relZ: number,
  width: number,
  height: number,
  time: number
) {
  const ox = gate.offsetX;
  const leftDimmed = gate.triggered && gate.chosenSide === "left";
  const rightDimmed = gate.triggered && gate.chosenSide === "right";

  drawSingleGate(
    ctx,
    gate.left,
    -0.96 + ox,
    -0.04 + ox,
    relZ,
    width,
    height,
    time,
    leftDimmed
  );
  drawSingleGate(
    ctx,
    gate.right,
    0.04 + ox,
    0.96 + ox,
    relZ,
    width,
    height,
    time,
    rightDimmed
  );
}

function drawObstacle(
  ctx: CanvasRenderingContext2D,
  obs: Obstacle,
  relZ: number,
  width: number,
  height: number
) {
  const center = projectPoint(obs.x, relZ, width, height);
  const scale = center.scale;

  ctx.save();
  if (obs.kind === "saw") {
    if (obs.moving) {
      const railL = projectPoint(obs.baseX - obs.moveAmp, relZ, width, height);
      const railR = projectPoint(obs.baseX + obs.moveAmp, relZ, width, height);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = Math.max(2, 5 * scale);
      ctx.beginPath();
      ctx.moveTo(railL.x, railL.y);
      ctx.lineTo(railR.x, railR.y);
      ctx.stroke();
    }

    const r = Math.max(8, 30 * scale);
    ctx.translate(center.x, center.y - r * 0.55);

    ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, r * 0.65, r * 0.9, r * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(obs.spinAngle);
    const teeth = 10;
    ctx.fillStyle = "#e2e8f0";
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = (Math.PI * i) / teeth;
      const rad = i % 2 === 0 ? r : r * 0.72;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  } else if (obs.kind === "roller") {
    // Spiked Rolling Cylinder
    const pL = projectPoint(obs.x - obs.width / 2, relZ, width, height);
    const pR = projectPoint(obs.x + obs.width / 2, relZ, width, height);
    const rw = Math.max(16, pR.x - pL.x);
    const rh = Math.max(12, 26 * scale);
    const top = center.y - rh - 4 * scale;

    // Shadow
    ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, rw * 0.52, rh * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cylinder body
    const rGrad = ctx.createLinearGradient(pL.x, top, pL.x, top + rh);
    rGrad.addColorStop(0, "#fca5a5");
    rGrad.addColorStop(0.35, "#dc2626");
    rGrad.addColorStop(1, "#7f1d1d");
    ctx.fillStyle = rGrad;
    drawRoundedRect(ctx, pL.x, top, rw, rh, rh * 0.45);
    ctx.fill();

    // Animated metallic spikes along the rolling cylinder
    const spikeCount = 5;
    const phaseShift = Math.sin(obs.spinAngle * 0.9) * rh * 0.28;
    ctx.fillStyle = "#f1f5f9";
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    for (let i = 0; i < spikeCount; i++) {
      const sx = pL.x + ((i + 0.5) / spikeCount) * rw;
      const sy = top + rh * 0.5 + (i % 2 === 0 ? phaseShift : -phaseShift);
      ctx.beginPath();
      ctx.moveTo(sx - 4 * scale, sy);
      ctx.lineTo(sx, sy - 9 * scale);
      ctx.lineTo(sx + 4 * scale, sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (obs.kind === "barrel") {
    const bw = Math.max(10, 34 * scale);
    const bh = Math.max(14, 46 * scale);
    const left = center.x - bw / 2;
    const top = center.y - bh;

    ctx.fillStyle = "rgba(15, 23, 42, 0.3)";
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, bw * 0.6, bw * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    const bGrad = ctx.createLinearGradient(left, top, left + bw, top);
    bGrad.addColorStop(0, "#b91c1c");
    bGrad.addColorStop(0.45, "#ef4444");
    bGrad.addColorStop(1, "#991b1b");
    ctx.fillStyle = bGrad;
    drawRoundedRect(ctx, left, top, bw, bh, 6 * scale);
    ctx.fill();

    ctx.fillStyle = "#facc15";
    ctx.fillRect(left + 1, top + bh * 0.36, bw - 2, bh * 0.24);

    ctx.fillStyle = "#fca5a5";
    ctx.beginPath();
    ctx.ellipse(center.x, top + 2 * scale, bw * 0.48, bw * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    ctx.font = `900 ${Math.max(8, Math.round(16 * scale))}px system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", center.x, top + bh * 0.49);
  } else {
    const pL = projectPoint(obs.x - obs.width / 2, relZ, width, height);
    const pR = projectPoint(obs.x + obs.width / 2, relZ, width, height);
    const ww = Math.max(12, pR.x - pL.x);
    const wh = Math.max(14, 52 * scale);
    const top = center.y - wh;

    ctx.fillStyle = "#1e293b";
    drawRoundedRect(ctx, pL.x, top, ww, wh, 5 * scale);
    ctx.fill();

    ctx.save();
    drawRoundedRect(ctx, pL.x, top, ww, wh, 5 * scale);
    ctx.clip();
    ctx.fillStyle = "#f59e0b";
    const stripeW = Math.max(5, 12 * scale);
    for (let sx = pL.x - wh; sx < pL.x + ww + wh; sx += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(sx, top + wh);
      ctx.lineTo(sx + stripeW, top + wh);
      ctx.lineTo(sx + stripeW + wh * 0.5, top);
      ctx.lineTo(sx + wh * 0.5, top);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.fillStyle = "#ef4444";
    ctx.fillRect(pL.x, top, ww, Math.max(3, 6 * scale));
  }
  ctx.restore();
}

function drawCoin(
  ctx: CanvasRenderingContext2D,
  coin: CoinItem,
  relZ: number,
  width: number,
  height: number,
  time: number
) {
  const p = projectPoint(coin.x, relZ, width, height);
  const scale = p.scale;
  const r = Math.max(4, 15 * scale);
  const bob = Math.sin(time * 4.5 + coin.bobPhase) * 5 * scale;
  const spinWidth = Math.max(0.28, Math.abs(Math.cos(time * 3.8 + coin.bobPhase)));

  ctx.save();
  ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r * 0.85, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(p.x, p.y - r * 1.15 + bob);
  ctx.fillStyle = "#f59e0b";
  ctx.beginPath();
  ctx.ellipse(0, 0, r * spinWidth, r, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#fde047";
  ctx.beginPath();
  ctx.ellipse(0, 0, r * spinWidth * 0.76, r * 0.76, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#d97706";
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.stroke();
  ctx.restore();
}

function drawUnit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  bodyColor: string,
  headColor: string,
  bounce: number,
  lean: number
) {
  const r = Math.max(3, 9.5 * scale);
  const h = Math.max(5, 17 * scale);

  // Shadow
  ctx.fillStyle = "rgba(15, 23, 42, 0.26)";
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  const by = y - bounce * scale;
  ctx.save();
  ctx.translate(x, by);
  if (lean !== 0) {
    ctx.rotate(lean * 0.22);
  }

  // Torso capsule
  ctx.fillStyle = bodyColor;
  drawRoundedRect(ctx, -r * 0.72, -h, r * 1.44, h * 0.88, r * 0.6);
  ctx.fill();

  // Head
  ctx.fillStyle = headColor;
  ctx.beginPath();
  ctx.arc(0, -h - r * 0.35, r * 0.65, 0, Math.PI * 2);
  ctx.fill();

  // Helmet / visor gleam
  ctx.fillStyle = "rgba(255,255,255,0.48)";
  ctx.beginPath();
  ctx.arc(-r * 0.2, -h - r * 0.5, r * 0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawPlayerCrowd(
  ctx: CanvasRenderingContext2D,
  playerX: number,
  playerLean: number,
  squadCount: number,
  width: number,
  height: number,
  time: number,
  phase: GamePhase,
  hasShield: boolean,
  magnetActive: boolean,
  powerBoostActive: boolean,
  comboCount: number
) {
  const center = projectPoint(playerX, 0, width, height);
  const visibleCount = Math.min(110, Math.max(1, squadCount));
  const goldenAngle = 2.3999632;
  const spread = Math.min(68, 12 + Math.sqrt(visibleCount) * 6.2);

  // Ground Aura for Power Boost, Magnet, or Fever Combo
  if (powerBoostActive || magnetActive || comboCount >= 3) {
    ctx.save();
    const auraRadius = spread + 18 + Math.sin(time * 9) * 4;
    const auraGrad = ctx.createRadialGradient(
      center.x,
      center.y,
      spread * 0.25,
      center.x,
      center.y,
      auraRadius
    );
    if (powerBoostActive) {
      auraGrad.addColorStop(0, "rgba(254, 240, 138, 0.12)");
      auraGrad.addColorStop(0.65, "rgba(244, 63, 94, 0.42)");
      auraGrad.addColorStop(1, "rgba(249, 115, 22, 0)");
    } else if (magnetActive) {
      auraGrad.addColorStop(0, "rgba(250, 204, 21, 0.05)");
      auraGrad.addColorStop(0.7, "rgba(245, 158, 11, 0.35)");
      auraGrad.addColorStop(1, "rgba(219, 39, 119, 0)");
    } else {
      auraGrad.addColorStop(0, "rgba(56, 189, 248, 0.08)");
      auraGrad.addColorStop(0.75, "rgba(250, 204, 21, 0.34)");
      auraGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
    }
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, auraRadius, auraRadius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const units: { x: number; y: number; bounce: number; scale: number }[] = [];
  for (let i = 0; i < visibleCount; i++) {
    const ratio = visibleCount === 1 ? 0 : Math.sqrt(i / visibleCount);
    const angle = i * goldenAngle;
    const dx = Math.cos(angle) * ratio * spread;
    const dy = Math.sin(angle) * ratio * spread * 0.48;
    const bounceSpeed = phase === "ready" ? 4.2 : 10.5;
    const bounceAmp = phase === "ready" ? 2.5 : 5.8;
    const bounce = Math.abs(Math.sin(time * bounceSpeed + i * 0.7)) * bounceAmp;
    units.push({
      x: center.x + dx,
      y: center.y + dy,
      bounce,
      scale: 0.92 + dy / 160,
    });
  }

  units.sort((a, b) => a.y - b.y);
  const bodyCol = comboCount >= 3 ? "#0ea5e9" : "#0284c7";
  const headCol = comboCount >= 3 ? "#7dd3fc" : "#38bdf8";
  for (const u of units) {
    drawUnit(ctx, u.x, u.y, u.scale, bodyCol, headCol, u.bounce, playerLean);
  }

  // Translucent Protective Shield Dome when Shield Power-Up is active
  if (hasShield) {
    ctx.save();
    const domeR = spread + 18;
    const domeGrad = ctx.createRadialGradient(
      center.x - domeR * 0.25,
      center.y - domeR * 0.45,
      domeR * 0.1,
      center.x,
      center.y - 12,
      domeR
    );
    domeGrad.addColorStop(0, "rgba(224, 242, 254, 0.28)");
    domeGrad.addColorStop(0.75, "rgba(56, 189, 248, 0.18)");
    domeGrad.addColorStop(1, "rgba(14, 165, 233, 0.5)");
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.ellipse(center.x, center.y - 10, domeR, domeR * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(186, 230, 253, 0.9)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  // Floating squad count pill
  const pillY = center.y - spread * 0.5 - 46;
  const label = `${squadCount}`;
  ctx.save();
  ctx.font = "900 18px system-ui, -apple-system, sans-serif";
  const textW = Math.max(36, ctx.measureText(label).width + 24);
  drawRoundedRect(ctx, center.x - textW / 2, pillY - 15, textW, 30, 15);
  ctx.fillStyle = hasShield ? "#0ea5e9" : "#0284c7";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = comboCount >= 3 ? "#fde047" : "#ffffff";
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, center.x, pillY + 1);
  ctx.restore();
}

function drawEncounter(
  ctx: CanvasRenderingContext2D,
  enc: BossEncounter,
  relZ: number,
  width: number,
  height: number,
  time: number,
  clashPulse: number,
  hitFlash: number
) {
  const center = projectPoint(0, relZ, width, height);
  const scale = center.scale;

  if (enc.isBoss) {
    const pulse = 1 + Math.sin(clashPulse * 20) * 0.05;
    const size = Math.max(20, 88 * scale * pulse);
    const bounce = Math.abs(Math.sin(time * 4.5)) * 7 * scale;

    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.38)";
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, size * 0.65, size * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    const by = center.y - bounce;
    if (hitFlash > 0) {
      ctx.fillStyle = "#ffffff";
    } else {
      const bodyGrad = ctx.createLinearGradient(
        center.x - size * 0.5,
        by - size * 1.1,
        center.x + size * 0.5,
        by
      );
      bodyGrad.addColorStop(0, "#dc2626");
      bodyGrad.addColorStop(0.5, "#991b1b");
      bodyGrad.addColorStop(1, "#450a0a");
      ctx.fillStyle = bodyGrad;
    }
    drawRoundedRect(
      ctx,
      center.x - size * 0.5,
      by - size * 1.05,
      size,
      size * 0.95,
      size * 0.22
    );
    ctx.fill();

    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(center.x - size * 0.48, by - size * 0.78, size * 0.22, 0, Math.PI * 2);
    ctx.arc(center.x + size * 0.48, by - size * 0.78, size * 0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hitFlash > 0 ? "#fecaca" : "#ef4444";
    ctx.beginPath();
    ctx.arc(center.x, by - size * 1.22, size * 0.34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.moveTo(center.x - size * 0.22, by - size * 1.45);
    ctx.lineTo(center.x - size * 0.45, by - size * 1.72);
    ctx.lineTo(center.x - size * 0.08, by - size * 1.52);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(center.x + size * 0.22, by - size * 1.45);
    ctx.lineTo(center.x + size * 0.45, by - size * 1.72);
    ctx.lineTo(center.x + size * 0.08, by - size * 1.52);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(center.x - size * 0.12, by - size * 1.24, size * 0.07, 0, Math.PI * 2);
    ctx.arc(center.x + size * 0.12, by - size * 1.24, size * 0.07, 0, Math.PI * 2);
    ctx.fill();

    const barW = Math.max(60, 128 * scale);
    const barH = Math.max(8, 14 * scale);
    const barY = by - size * 1.88;
    const hpRatio = Math.max(0, enc.hp / enc.maxHp);

    drawRoundedRect(ctx, center.x - barW / 2, barY, barW, barH, barH / 2);
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fill();

    if (hpRatio > 0) {
      drawRoundedRect(
        ctx,
        center.x - barW / 2 + 2,
        barY + 2,
        Math.max(4, (barW - 4) * hpRatio),
        barH - 4,
        (barH - 4) / 2
      );
      ctx.fillStyle = "#ef4444";
      ctx.fill();
    }

    ctx.font = `900 ${Math.max(10, Math.round(14 * scale))}px system-ui`;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3;
    const hpText = `${enc.name} (${Math.ceil(enc.hp)})`;
    ctx.strokeText(hpText, center.x, barY - 4);
    ctx.fillText(hpText, center.x, barY - 4);

    ctx.restore();
  } else {
    const ratio = enc.hp / enc.maxHp;
    const visibleEnemies = Math.min(
      80,
      Math.max(1, Math.ceil(enc.initialEnemyCount * ratio))
    );
    const goldenAngle = 2.3999632;
    const spread = Math.min(72, 14 + Math.sqrt(visibleEnemies) * 6.5) * scale;

    const units: { x: number; y: number; bounce: number }[] = [];
    for (let i = 0; i < visibleEnemies; i++) {
      const r = visibleEnemies === 1 ? 0 : Math.sqrt(i / visibleEnemies);
      const angle = i * goldenAngle;
      const dx = Math.cos(angle) * r * spread;
      const dy = Math.sin(angle) * r * spread * 0.45;
      const bounce = Math.abs(Math.sin(time * 7.5 + i * 0.9)) * 4.5;
      units.push({ x: center.x + dx, y: center.y + dy, bounce });
    }
    units.sort((a, b) => a.y - b.y);
    for (const u of units) {
      drawUnit(ctx, u.x, u.y, scale * 0.96, "#dc2626", "#f87171", u.bounce, 0);
    }

    const pillY = center.y - spread * 0.5 - 38 * scale;
    const label = `${Math.ceil(enc.hp)}`;
    ctx.save();
    ctx.font = `900 ${Math.max(11, Math.round(18 * scale))}px system-ui`;
    const textW = Math.max(30, ctx.measureText(label).width + 20 * scale);
    const pillH = Math.max(18, 28 * scale);
    drawRoundedRect(
      ctx,
      center.x - textW / 2,
      pillY - pillH / 2,
      textW,
      pillH,
      pillH / 2
    );
    ctx.fillStyle = "#dc2626";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, center.x, pillY + 1);
    ctx.restore();
  }
}
