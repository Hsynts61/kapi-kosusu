import * as THREE from "three";

interface Particle3D {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
  rot: number;
  vRot: number;
  color: THREE.Color;
}

interface FloatingPopup3D {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
  vy: number;
  life: number;
  maxLife: number;
}

const MAX_PARTICLES = 360;

export class ParticleSystem3D {
  private mesh: THREE.InstancedMesh;
  private particles: Particle3D[] = [];
  private popups: FloatingPopup3D[] = [];
  private scene: THREE.Scene;
  private dummy = new THREE.Object3D();
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const geom = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geom, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        life: 0,
        maxLife: 1,
        gravity: 16,
        rot: 0,
        vRot: 0,
        color: new THREE.Color(0xffffff),
      });
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count = 14,
    speed = 7
  ): void {
    const col = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.6;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(theta) * Math.sin(phi) * spd;
      p.vy = Math.cos(phi) * spd + 2.5;
      p.vz = Math.sin(theta) * Math.sin(phi) * spd;
      p.size = 0.7 + Math.random() * 0.9;
      p.life = 0;
      p.maxLife = 0.4 + Math.random() * 0.35;
      p.gravity = 18;
      p.rot = Math.random() * Math.PI;
      p.vRot = (Math.random() - 0.5) * 12;
      p.color.copy(col);
      this.mesh.setColorAt(this.cursor === 0 ? MAX_PARTICLES - 1 : this.cursor - 1, col);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawnExplosion(x: number, y: number, z: number): void {
    const palette = [0xef4444, 0xf97316, 0xfacc15, 0xffffff];
    for (const hex of palette) {
      this.spawnBurst(x, y, z, hex, 7, 10);
    }
  }

  public spawnConfetti(x: number, y: number, z: number, count = 60): void {
    const palette = [0x38bdf8, 0x22c55e, 0xfacc15, 0xf43f5e, 0xfb923c, 0xffffff];
    for (let i = 0; i < count; i++) {
      const hex = palette[i % palette.length];
      this.spawnBurst(
        x + (Math.random() - 0.5) * 6,
        y + 1.5 + Math.random() * 3,
        z + (Math.random() - 0.5) * 4,
        hex,
        1,
        9
      );
    }
  }

  public spawnPopup(
    x: number,
    y: number,
    z: number,
    text: string,
    color = "#fde047",
    scale = 1
  ): void {
    const canvas = document.createElement("canvas");
    canvas.width = 420;
    canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.font = "900 46px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#0f172a";
    ctx.strokeText(text, 210, 48);
    ctx.fillStyle = color;
    ctx.fillText(text, 210, 48);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(4.4 * scale, 1.0 * scale, 1);
    sprite.renderOrder = 30;
    this.scene.add(sprite);

    this.popups.push({
      sprite,
      texture,
      vy: 3.4,
      life: 0,
      maxLife: 1.05,
    });
  }

  public update(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= p.gravity * dt;
      if (p.y < 0.12) {
        p.y = 0.12;
        p.vy *= -0.35;
      }
      p.rot += p.vRot * dt;
      const s = p.size * (1 - p.life / p.maxLife);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rot, p.rot * 0.7, 0);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        this.scene.remove(pop.sprite);
        pop.sprite.material.dispose();
        pop.texture.dispose();
        this.popups.splice(i, 1);
        continue;
      }
      pop.sprite.position.y += pop.vy * dt;
      pop.vy *= 0.94;
      const t = pop.life / pop.maxLife;
      pop.sprite.material.opacity = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
    }
  }

  public clear(): void {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
      this.mesh.setMatrixAt(i, zero);
    }
    this.mesh.instanceMatrix.needsUpdate = true;

    for (const pop of this.popups) {
      this.scene.remove(pop.sprite);
      pop.sprite.material.dispose();
      pop.texture.dispose();
    }
    this.popups = [];
  }

  public dispose(): void {
    this.clear();
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
