import type { ParticleSystem } from "./particles";
import type {
  BonusStair,
  BossEncounter,
  CoinItem,
  GamePhase,
  GateOption,
  GatePair,
  LevelData,
  Obstacle,
} from "./types";

export interface RenderState {
  width: number;
  height: number;
  time: number;
  phase: GamePhase;
  level: LevelData;
  playerZ: number;
  playerX: number; // -0.82 to 0.82
  squadCount: number;
  clashPulse: number;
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
const DRAW_DISTANCE = 135;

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
    width * 0.45
  );
  sunGrad.addColorStop(0, level.theme.horizonGlow);
  sunGrad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, width, horizonY + 30);

  // Soft stylized clouds
  ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 137 + time * (6 + i * 2)) % (width + 120)) - 60;
    const cy = 42 + (i % 3) * 28;
    const cw = 48 + (i % 2) * 24;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, 13, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - cw * 0.35, cy + 4, cw * 0.55, 10, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.35, cy + 4, cw * 0.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant side terrain / ocean backdrop below horizon
  const sideGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  sideGrad.addColorStop(0, level.theme.skyBottom);
  sideGrad.addColorStop(0.2, level.theme.accent);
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

  // Outer road shadow / rail base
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

  // Animated road lane dashes & cross segments
  const stripeSpacing = 10;
  const firstStripeZ = Math.floor(playerZ / stripeSpacing) * stripeSpacing;
  ctx.fillStyle = level.theme.roadStripe;
  for (let wz = firstStripeZ - stripeSpacing; wz < playerZ + DRAW_DISTANCE; wz += stripeSpacing) {
    const rz1 = wz - playerZ;
    const rz2 = wz + 4.5 - playerZ;
    if (rz2 < -8 || rz1 > DRAW_DISTANCE) continue;
    const p1L = projectPoint(-0.04, Math.max(-8, rz1), width, height);
    const p1R = projectPoint(0.04, Math.max(-8, rz1), width, height);
    const p2L = projectPoint(-0.04, Math.min(DRAW_DISTANCE, rz2), width, height);
    const p2R = projectPoint(0.04, Math.min(DRAW_DISTANCE, rz2), width, height);

    ctx.beginPath();
    ctx.moveTo(p2L.x, p2L.y);
    ctx.lineTo(p2R.x, p2R.y);
    ctx.lineTo(p1R.x, p1R.y);
    ctx.lineTo(p1L.x, p1L.y);
    ctx.closePath();
    ctx.fill();
  }

  // Finish / Boss arena checkered line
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

  // 3. Collect all drawable 3D entities for painter's algorithm depth sorting
  type DrawItem = { z: number; draw: () => void };
  const items: DrawItem[] = [];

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

  // Boss / Enemy Army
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
          state.clashPulse
        ),
    });
  }

  // Player Crowd (at relZ = 0)
  if (state.squadCount > 0) {
    items.push({
      z: 0,
      draw: () =>
        drawPlayerCrowd(
          ctx,
          state.playerX,
          state.squadCount,
          width,
          height,
          time,
          state.phase
        ),
    });
  }

  // Sort far to near
  items.sort((a, b) => b.z - a.z);
  for (const item of items) {
    item.draw();
  }

  // 4. Particles & floating texts on top
  state.particles.render(ctx);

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

  // Color palette based on gate type
  let fillTop = "rgba(14, 165, 233, 0.72)";
  let fillBot = "rgba(37, 99, 235, 0.88)";
  let frameColor = "#38bdf8";
  if (option.isMystery) {
    fillTop = "rgba(250, 204, 21, 0.78)";
    fillBot = "rgba(217, 119, 6, 0.9)";
    frameColor = "#fef08a";
  } else if (!option.isPositive) {
    fillTop = "rgba(244, 63, 94, 0.76)";
    fillBot = "rgba(190, 18, 60, 0.9)";
    frameColor = "#fda4af";
  }

  // Translucent energy field
  const grad = ctx.createLinearGradient(pL.x, topY, pL.x, pL.y);
  grad.addColorStop(0, fillTop);
  grad.addColorStop(1, fillBot);
  ctx.fillStyle = grad;
  drawRoundedRect(ctx, pL.x + 2, topY, Math.max(4, gateW - 4), gateH, 8 * scale);
  ctx.fill();

  // Animated sheen highlight
  const sheenOffset = ((time * 1.4) % 1) * gateH;
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(pL.x + 4, topY + sheenOffset * 0.65, Math.max(2, gateW - 8), Math.max(3, 12 * scale));

  // Metallic side pillars & top bar
  const pillarW = Math.max(3, 7 * scale);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(pL.x, topY - pillarW * 0.4, pillarW, gateH + pillarW * 0.4);
  ctx.fillRect(pR.x - pillarW, topY - pillarW * 0.4, pillarW, gateH + pillarW * 0.4);
  ctx.fillStyle = frameColor;
  ctx.fillRect(pL.x, topY - pillarW * 0.4, gateW, Math.max(3, 8 * scale));

  // Gate math label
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
    // Floor rail slot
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

    // Shadow
    ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, r * 0.65, r * 0.9, r * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Spinning blade teeth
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

    // Red center hub
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  } else if (obs.kind === "barrel") {
    const bw = Math.max(10, 34 * scale);
    const bh = Math.max(14, 46 * scale);
    const left = center.x - bw / 2;
    const top = center.y - bh;

    // Shadow
    ctx.fillStyle = "rgba(15, 23, 42, 0.3)";
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, bw * 0.6, bw * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Barrel body
    const bGrad = ctx.createLinearGradient(left, top, left + bw, top);
    bGrad.addColorStop(0, "#b91c1c");
    bGrad.addColorStop(0.45, "#ef4444");
    bGrad.addColorStop(1, "#991b1b");
    ctx.fillStyle = bGrad;
    drawRoundedRect(ctx, left, top, bw, bh, 6 * scale);
    ctx.fill();

    // Warning stripe
    ctx.fillStyle = "#facc15";
    ctx.fillRect(left + 1, top + bh * 0.36, bw - 2, bh * 0.24);

    // Top lid rim
    ctx.fillStyle = "#fca5a5";
    ctx.beginPath();
    ctx.ellipse(center.x, top + 2 * scale, bw * 0.48, bw * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();

    // Exclamation mark
    ctx.fillStyle = "#0f172a";
    ctx.font = `900 ${Math.max(8, Math.round(16 * scale))}px system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", center.x, top + bh * 0.49);
  } else {
    // Wall barrier
    const pL = projectPoint(obs.x - obs.width / 2, relZ, width, height);
    const pR = projectPoint(obs.x + obs.width / 2, relZ, width, height);
    const ww = Math.max(12, pR.x - pL.x);
    const wh = Math.max(14, 52 * scale);
    const top = center.y - wh;

    ctx.fillStyle = "#1e293b";
    drawRoundedRect(ctx, pL.x, top, ww, wh, 5 * scale);
    ctx.fill();

    // Hazard diagonal yellow stripes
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

    // Top cap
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
  const bob = Math.sin(time * 5 + coin.bobPhase) * 5 * scale;
  const spinWidth = Math.max(0.28, Math.abs(Math.cos(time * 4.2 + coin.bobPhase)));

  ctx.save();
  // Ground shadow
  ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r * 0.85, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Coin body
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
  bounce: number
) {
  const r = Math.max(3, 9.5 * scale);
  const h = Math.max(5, 17 * scale);

  // Shadow
  ctx.fillStyle = "rgba(15, 23, 42, 0.26)";
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  const by = y - bounce * scale;
  // Torso capsule
  ctx.fillStyle = bodyColor;
  drawRoundedRect(ctx, x - r * 0.72, by - h, r * 1.44, h * 0.88, r * 0.6);
  ctx.fill();

  // Head
  ctx.fillStyle = headColor;
  ctx.beginPath();
  ctx.arc(x, by - h - r * 0.35, r * 0.65, 0, Math.PI * 2);
  ctx.fill();

  // Highlight dot
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.arc(x - r * 0.2, by - h - r * 0.5, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayerCrowd(
  ctx: CanvasRenderingContext2D,
  playerX: number,
  squadCount: number,
  width: number,
  height: number,
  time: number,
  phase: GamePhase
) {
  const center = projectPoint(playerX, 0, width, height);
  const visibleCount = Math.min(110, Math.max(1, squadCount));
  const goldenAngle = 2.3999632;
  const spread = Math.min(68, 12 + Math.sqrt(visibleCount) * 6.2);

  // Compute positions and sort back-to-front by Y
  const units: { x: number; y: number; bounce: number; scale: number }[] = [];
  for (let i = 0; i < visibleCount; i++) {
    const ratio = visibleCount === 1 ? 0 : Math.sqrt(i / visibleCount);
    const angle = i * goldenAngle;
    const dx = Math.cos(angle) * ratio * spread;
    const dy = Math.sin(angle) * ratio * spread * 0.48;
    const bounceSpeed = phase === "ready" ? 4.5 : 13;
    const bounceAmp = phase === "ready" ? 2.5 : 6.5;
    const bounce = Math.abs(Math.sin(time * bounceSpeed + i * 0.7)) * bounceAmp;
    units.push({
      x: center.x + dx,
      y: center.y + dy,
      bounce,
      scale: 0.92 + (dy / 160),
    });
  }

  units.sort((a, b) => a.y - b.y);
  for (const u of units) {
    drawUnit(ctx, u.x, u.y, u.scale, "#0284c7", "#38bdf8", u.bounce);
  }

  // Crisp floating squad count pill above crowd
  const pillY = center.y - spread * 0.5 - 46;
  const label = `${squadCount}`;
  ctx.save();
  ctx.font = "900 18px system-ui, -apple-system, sans-serif";
  const textW = Math.max(36, ctx.measureText(label).width + 24);
  drawRoundedRect(ctx, center.x - textW / 2, pillY - 15, textW, 30, 15);
  ctx.fillStyle = "#0284c7";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#ffffff";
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
  clashPulse: number
) {
  const center = projectPoint(0, relZ, width, height);
  const scale = center.scale;

  if (enc.isBoss) {
    const pulse = 1 + Math.sin(clashPulse * 25) * 0.05;
    const size = Math.max(20, 86 * scale * pulse);
    const bounce = Math.abs(Math.sin(time * 5)) * 7 * scale;

    ctx.save();
    // Menacing shadow
    ctx.fillStyle = "rgba(15, 23, 42, 0.38)";
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, size * 0.65, size * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    const by = center.y - bounce;
    // Giant Armored Boss Body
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
    drawRoundedRect(
      ctx,
      center.x - size * 0.5,
      by - size * 1.05,
      size,
      size * 0.95,
      size * 0.22
    );
    ctx.fill();

    // Shoulder armor plates
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(center.x - size * 0.48, by - size * 0.78, size * 0.22, 0, Math.PI * 2);
    ctx.arc(center.x + size * 0.48, by - size * 0.78, size * 0.22, 0, Math.PI * 2);
    ctx.fill();

    // Boss Head
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(center.x, by - size * 1.22, size * 0.34, 0, Math.PI * 2);
    ctx.fill();

    // Horns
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

    // Glowing angry eyes
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(center.x - size * 0.12, by - size * 1.24, size * 0.07, 0, Math.PI * 2);
    ctx.arc(center.x + size * 0.12, by - size * 1.24, size * 0.07, 0, Math.PI * 2);
    ctx.fill();

    // Boss HP Bar
    const barW = Math.max(60, 125 * scale);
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
    // Red Enemy Army swarm
    const ratio = enc.hp / enc.maxHp;
    const visibleEnemies = Math.min(80, Math.max(1, Math.ceil(enc.initialEnemyCount * ratio)));
    const goldenAngle = 2.3999632;
    const spread = Math.min(72, 14 + Math.sqrt(visibleEnemies) * 6.5) * scale;

    const units: { x: number; y: number; bounce: number }[] = [];
    for (let i = 0; i < visibleEnemies; i++) {
      const r = visibleEnemies === 1 ? 0 : Math.sqrt(i / visibleEnemies);
      const angle = i * goldenAngle;
      const dx = Math.cos(angle) * r * spread;
      const dy = Math.sin(angle) * r * spread * 0.45;
      const bounce = Math.abs(Math.sin(time * 9 + i * 0.9)) * 4.5;
      units.push({ x: center.x + dx, y: center.y + dy, bounce });
    }
    units.sort((a, b) => a.y - b.y);
    for (const u of units) {
      drawUnit(ctx, u.x, u.y, scale * 0.96, "#dc2626", "#f87171", u.bounce);
    }

    // Red count pill
    const pillY = center.y - spread * 0.5 - 38 * scale;
    const label = `${Math.ceil(enc.hp)}`;
    ctx.save();
    ctx.font = `900 ${Math.max(11, Math.round(18 * scale))}px system-ui`;
    const textW = Math.max(30, ctx.measureText(label).width + 20 * scale);
    const pillH = Math.max(18, 28 * scale);
    drawRoundedRect(ctx, center.x - textW / 2, pillY - pillH / 2, textW, pillH, pillH / 2);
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
