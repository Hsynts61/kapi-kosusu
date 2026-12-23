import * as THREE from "three";

export function createRoadTexture(
  baseColor: string,
  stripeColor: string,
  isCyber = false
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle asphalt / stone noise grain
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle =
      i % 2 === 0 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.06)";
    ctx.fillRect(
      Math.random() * 256,
      Math.random() * 512,
      3 + Math.random() * 6,
      3 + Math.random() * 6
    );
  }

  // Side lane edge lines
  ctx.fillStyle = stripeColor;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(10, 0, 8, 512);
  ctx.fillRect(238, 0, 8, 512);

  // Center dashed lane marker
  ctx.fillRect(123, 30, 10, 160);
  ctx.fillRect(123, 286, 10, 160);

  if (isCyber) {
    ctx.strokeStyle = "rgba(34, 211, 238, 0.25)";
    ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGateTexture(
  label: string,
  kind: "positive" | "negative" | "mystery" | "purple",
  subLabel?: string
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 192;
  drawGateCanvas(canvas, label, kind, subLabel);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function drawGateCanvas(
  canvas: HTMLCanvasElement,
  label: string,
  kind: "positive" | "negative" | "mystery" | "purple",
  subLabel?: string
): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (kind === "positive") {
    grad.addColorStop(0, "rgba(56, 189, 248, 0.82)");
    grad.addColorStop(1, "rgba(29, 78, 216, 0.94)");
  } else if (kind === "negative") {
    grad.addColorStop(0, "rgba(251, 113, 133, 0.86)");
    grad.addColorStop(1, "rgba(185, 28, 28, 0.95)");
  } else if (kind === "purple") {
    grad.addColorStop(0, "rgba(192, 132, 252, 0.86)");
    grad.addColorStop(1, "rgba(126, 34, 206, 0.95)");
  } else {
    grad.addColorStop(0, "rgba(253, 224, 71, 0.88)");
    grad.addColorStop(1, "rgba(217, 119, 6, 0.95)");
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Diagonal gloss sheen
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.55, 0);
  ctx.lineTo(w * 0.2, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Crisp inner border
  ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Main bold text
  ctx.font = "900 72px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 10;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
  const mainY = subLabel ? h * 0.44 : h * 0.52;
  ctx.strokeText(label, w * 0.5, mainY);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, w * 0.5, mainY);

  if (subLabel) {
    ctx.font = "800 24px system-ui, -apple-system, sans-serif";
    ctx.lineWidth = 5;
    ctx.strokeText(subLabel, w * 0.5, h * 0.8);
    ctx.fillStyle = "#fef08a";
    ctx.fillText(subLabel, w * 0.5, h * 0.8);
  }
}

export function createBadgeSprite(
  text: string,
  bgColor: string,
  textColor = "#ffffff",
  width = 220,
  height = 76
): { sprite: THREE.Sprite; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  drawBadgeCanvas(canvas, text, bgColor, textColor);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 20;
  return { sprite, canvas, texture };
}

export function drawBadgeCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  bgColor: string,
  textColor = "#ffffff"
): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const r = h * 0.44;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, r);
  ctx.fill();

  ctx.lineWidth = 5;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  const fontSize = text.length > 10 ? 28 : 38;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = textColor;
  ctx.fillText(text, w * 0.5, h * 0.53);
}

export function createCheckeredTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const cols = 8;
  const rows = 2;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? "#0f172a" : "#ffffff";
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
