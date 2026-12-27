import * as THREE from "three";

export type SkyPreset =
  | "emerald_day"
  | "golden_dusk"
  | "glacial_twilight"
  | "volcanic_night"
  | "cyber_neon"
  | "desert_sunset";

export type SurfaceKind = "meadow" | "cobble" | "sand" | "asphalt";

export interface PBRSurfaceMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

// Fast deterministic 2D hash + value noise for procedural textures (Layer 1)
function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    val += smoothNoise(x * freq, y * freq, seed + i * 19) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

/**
 * Layers 1, 2, 3: Procedural Noise Albedo + Sobel Normal Map + Roughness Map
 */
export function createProceduralPBRSurface(
  kind: SurfaceKind,
  repeatX = 3,
  repeatY = 6
): PBRSurfaceMaps {
  const size = 128;
  const height = new Float32Array(size * size);

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext("2d")!;
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d")!;
  const rImg = rCtx.createImageData(size, size);

  const seed =
    kind === "meadow" ? 11 : kind === "cobble" ? 23 : kind === "sand" ? 37 : 53;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 8, v * 8, seed);
      const fine = smoothNoise(u * 26, v * 26, seed + 7);

      let h = n * 0.7 + fine * 0.3;
      let r = 128;
      let g = 128;
      let b = 128;
      let rough = 210; // 0 = mirror glossy, 255 = full matte

      if (kind === "meadow") {
        // Lush sunlit grass with subtle blade noise & morning dew specular specks
        r = Math.round(54 + n * 38 + fine * 14);
        g = Math.round(140 + n * 52 + fine * 18);
        b = Math.round(58 + n * 28);
        rough = fine > 0.82 ? 120 : Math.round(205 + n * 40);
      } else if (kind === "cobble") {
        // Siege cart tracks + cobblestone normal relief + glossy damp stone patches
        const trackL = Math.exp(-Math.pow((u - 0.28) * 11, 2));
        const trackR = Math.exp(-Math.pow((u - 0.72) * 11, 2));
        const rut = Math.max(trackL, trackR);
        const stoneGrid =
          Math.abs(Math.sin(u * Math.PI * 10)) * Math.abs(Math.sin(v * Math.PI * 10));
        h = stoneGrid * 0.45 + n * 0.4 - rut * 0.55;
        r = Math.round(196 + n * 32 - rut * 38);
        g = Math.round(176 + n * 28 - rut * 36);
        b = Math.round(132 + n * 24 - rut * 28);
        rough = rut > 0.45 ? 115 : Math.round(195 + (1 - stoneGrid) * 45);
      } else if (kind === "sand") {
        // Wind-rippled canyon desert sand with subtle quartz sparkles
        const ripple = Math.sin(v * Math.PI * 14 + n * 3.5) * 0.5 + 0.5;
        h = ripple * 0.55 + n * 0.35 + fine * 0.1;
        r = Math.round(205 + n * 28 + ripple * 14);
        g = Math.round(164 + n * 24 + ripple * 12);
        b = Math.round(118 + n * 20 + ripple * 8);
        rough = fine > 0.86 ? 95 : Math.round(210 + (1 - ripple) * 35);
      } else {
        // Asphalt / runner road with tire/boot tracks & glossy painted stripes
        const trackL = Math.exp(-Math.pow((u - 0.3) * 12, 2));
        const trackR = Math.exp(-Math.pow((u - 0.7) * 12, 2));
        const rut = Math.max(trackL, trackR);
        const edgeStripe = u < 0.06 || u > 0.94;
        const centerDash = Math.abs(u - 0.5) < 0.025 && v % 0.5 < 0.26;
        h = fine * 0.4 + n * 0.4 - rut * 0.35;
        if (edgeStripe || centerDash) {
          r = 235;
          g = 242;
          b = 252;
          rough = 85; // glossy lane paint!
        } else {
          r = Math.round(78 + n * 22 - rut * 14);
          g = Math.round(90 + n * 24 - rut * 14);
          b = Math.round(112 + n * 26 - rut * 12);
          rough = rut > 0.4 ? 125 : Math.round(195 + fine * 45);
        }
      }

      height[idx] = h;
      const p = idx * 4;
      cImg.data[p] = Math.max(0, Math.min(255, r));
      cImg.data[p + 1] = Math.max(0, Math.min(255, g));
      cImg.data[p + 2] = Math.max(0, Math.min(255, b));
      cImg.data[p + 3] = 255;

      const rv = Math.max(0, Math.min(255, rough));
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Layer 2: Sobel tangent-space Normal Map from heightfield
  const normCanvas = document.createElement("canvas");
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext("2d")!;
  const nImg = nCtx.createImageData(size, size);
  const strength = kind === "cobble" ? 3.2 : kind === "sand" ? 2.6 : 2.1;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const p = (y * size + x) * 4;
      nImg.data[p] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const setupTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const map = setupTex(colorCanvas, true);
  const normalMap = setupTex(normCanvas, false);
  const roughnessMap = setupTex(roughCanvas, false);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Layer 4: Ambient Occlusion soft contact shadow disc
 */
let sharedAoTexture: THREE.CanvasTexture | null = null;
function getAoTexture(): THREE.CanvasTexture {
  if (sharedAoTexture) return sharedAoTexture;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, "rgba(2, 6, 23, 0.58)");
  grad.addColorStop(0.55, "rgba(2, 6, 23, 0.28)");
  grad.addColorStop(1, "rgba(2, 6, 23, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  sharedAoTexture = new THREE.CanvasTexture(c);
  return sharedAoTexture;
}

export function createContactShadow(radius: number, opacity = 0.85): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: getAoTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/**
 * Layer 5: Procedural Equirectangular HDRI Sky + PMREM Environment Lighting
 */
export function applyProceduralHDRI(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  preset: SkyPreset
): THREE.Texture {
  const palettes: Record<
    SkyPreset,
    { zenith: string; mid: string; horizon: string; ground: string; sun: string }
  > = {
    emerald_day: {
      zenith: "#1d4ed8",
      mid: "#60a5fa",
      horizon: "#fef3c7",
      ground: "#2d6a36",
      sun: "#fffbeb",
    },
    golden_dusk: {
      zenith: "#312e81",
      mid: "#c2410c",
      horizon: "#fde68a",
      ground: "#451a03",
      sun: "#fef08a",
    },
    glacial_twilight: {
      zenith: "#0f172a",
      mid: "#0284c7",
      horizon: "#bae6fd",
      ground: "#1e3a5f",
      sun: "#e0f2fe",
    },
    volcanic_night: {
      zenith: "#1c0f13",
      mid: "#7f1d1d",
      horizon: "#fb923c",
      ground: "#290d0d",
      sun: "#fdba74",
    },
    cyber_neon: {
      zenith: "#020617",
      mid: "#312e81",
      horizon: "#22d3ee",
      ground: "#0f172a",
      sun: "#a5f3fc",
    },
    desert_sunset: {
      zenith: "#1e3a8a",
      mid: "#d97706",
      horizon: "#fed7aa",
      ground: "#78350f",
      sun: "#fffbeb",
    },
  };

  const p = palettes[preset];
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, p.zenith);
  grad.addColorStop(0.36, p.mid);
  grad.addColorStop(0.54, p.horizon);
  grad.addColorStop(0.62, p.ground);
  grad.addColorStop(1, p.ground);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Blazing HDR sun glow disc
  const sunGrad = ctx.createRadialGradient(88, 52, 2, 88, 52, 34);
  sunGrad.addColorStop(0, p.sun);
  sunGrad.addColorStop(0.35, p.horizon);
  sunGrad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sunGrad;
  ctx.fillRect(48, 12, 80, 80);

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();

  const prevEnv = scene.environment;
  scene.environment = envRT.texture;
  if (prevEnv && prevEnv !== envRT.texture) {
    prevEnv.dispose();
  }
  return envRT.texture;
}

/**
 * Layer 7: Reflective Mirror Water / Ice Surface with animated ripple normal map
 */
export function createReflectiveWater(
  width: number,
  length: number,
  tintHex = 0x38bdf8
): { mesh: THREE.Mesh; update: (dt: number) => void; dispose: () => void } {
  const size = 128;
  const normCanvas = document.createElement("canvas");
  normCanvas.width = size;
  normCanvas.height = size;
  const ctx = normCanvas.getContext("2d")!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 6;
      const v = (y / size) * Math.PI * 6;
      const dx = Math.cos(u + Math.sin(v) * 0.6) * 0.24;
      const dy = Math.sin(v + Math.cos(u) * 0.6) * 0.24;
      const p = (y * size + x) * 4;
      img.data[p] = Math.round((dx * 0.5 + 0.5) * 255);
      img.data[p + 1] = Math.round((dy * 0.5 + 0.5) * 255);
      img.data[p + 2] = 248;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(Math.max(1, width / 4), Math.max(1, length / 4));

  const mat = new THREE.MeshPhysicalMaterial({
    color: tintHex,
    metalness: 0.88,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    envMapIntensity: 1.65,
    transparent: true,
    opacity: 0.9,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), mat);
  mesh.rotation.x = -Math.PI / 2;

  return {
    mesh,
    update: (dt: number) => {
      normalMap.offset.y += dt * 0.14;
      normalMap.offset.x += dt * 0.04;
    },
    dispose: () => {
      mesh.geometry.dispose();
      mat.dispose();
      normalMap.dispose();
    },
  };
}

/**
 * Layer 8: Subsurface Scattering (SSS) backlit physical material
 */
export function createSSSMaterial(
  baseHex: number,
  scatterHex: number,
  roughness = 0.35
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: baseHex,
    emissive: scatterHex,
    emissiveIntensity: 0.22,
    roughness,
    metalness: 0.05,
    clearcoat: 0.55,
    clearcoatRoughness: 0.25,
    sheen: 0.85,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(scatterHex),
  });
}

/**
 * Layer 10: Volumetric Light Cone (Sunbeams / God-Rays / Spotlights)
 */
let sharedBeamTex: THREE.CanvasTexture | null = null;
function getBeamTexture(): THREE.CanvasTexture {
  if (sharedBeamTex) return sharedBeamTex;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "rgba(255,255,255,0.65)");
  grad.addColorStop(0.65, "rgba(255,255,255,0.18)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  sharedBeamTex = new THREE.CanvasTexture(c);
  return sharedBeamTex;
}

export function createVolumetricBeam(
  colorHex: number,
  topRadius: number,
  bottomRadius: number,
  height: number,
  opacity = 0.18
): THREE.Mesh {
  const geom = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 14, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    alphaMap: getBeamTexture(),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geom, mat);
}

/**
 * Layer 9: Continuous Ambient Atmospheric Particles (snow, dust motes, volcanic embers, neon sparks)
 */
export class AmbientAtmosphere3D {
  private points: THREE.Points;
  private positions: Float32Array;
  private velocities: Float32Array;
  private count: number;
  private spreadX: number;
  private spreadZ: number;
  private maxHeight: number;
  private mat: THREE.PointsMaterial;

  constructor(
    scene: THREE.Scene,
    count = 90,
    spreadX = 24,
    spreadZ = 34,
    maxHeight = 14,
    colorHex = 0xfef3c7
  ) {
    this.count = count;
    this.spreadX = spreadX;
    this.spreadZ = spreadZ;
    this.maxHeight = maxHeight;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      this.positions[i * 3] = (Math.random() - 0.5) * spreadX;
      this.positions[i * 3 + 1] = Math.random() * maxHeight;
      this.positions[i * 3 + 2] = (Math.random() - 0.5) * spreadZ;
      this.velocities[i * 3] = (Math.random() - 0.5) * 0.9;
      this.velocities[i * 3 + 1] = -0.7 - Math.random() * 1.1;
      this.velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    this.mat = new THREE.PointsMaterial({
      color: colorHex,
      size: 0.24,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.points = new THREE.Points(geom, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  public setStyle(colorHex: number, riseUp = false): void {
    this.mat.color.setHex(colorHex);
    for (let i = 0; i < this.count; i++) {
      this.velocities[i * 3 + 1] = riseUp
        ? 0.8 + Math.random() * 1.4
        : -0.7 - Math.random() * 1.2;
    }
  }

  public update(dt: number, anchorZ = 0): void {
    const halfX = this.spreadX * 0.5;
    const halfZ = this.spreadZ * 0.5;
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      this.positions[ix] += this.velocities[ix] * dt;
      this.positions[ix + 1] += this.velocities[ix + 1] * dt;
      this.positions[ix + 2] += this.velocities[ix + 2] * dt;

      if (this.positions[ix + 1] < 0.1) {
        this.positions[ix + 1] = this.maxHeight;
        this.positions[ix] = (Math.random() - 0.5) * this.spreadX;
        this.positions[ix + 2] = anchorZ + (Math.random() - 0.5) * this.spreadZ;
      } else if (this.positions[ix + 1] > this.maxHeight) {
        this.positions[ix + 1] = 0.2;
        this.positions[ix] = (Math.random() - 0.5) * this.spreadX;
        this.positions[ix + 2] = anchorZ + (Math.random() - 0.5) * this.spreadZ;
      }

      if (this.positions[ix] < -halfX) this.positions[ix] = halfX;
      if (this.positions[ix] > halfX) this.positions[ix] = -halfX;
      if (this.positions[ix + 2] < anchorZ - halfZ) this.positions[ix + 2] = anchorZ + halfZ;
      if (this.positions[ix + 2] > anchorZ + halfZ) this.positions[ix + 2] = anchorZ - halfZ;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  public dispose(): void {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}
