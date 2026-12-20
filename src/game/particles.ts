import type { FloatingText, Particle } from "./types";

export class ParticleSystem {
  public particles: Particle[] = [];
  public texts: FloatingText[] = [];

  public clear(): void {
    this.particles = [];
    this.texts = [];
  }

  public spawnBurst(
    x: number,
    y: number,
    color: string,
    count = 16,
    speed = 190
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = speed * (0.45 + Math.random() * 0.75);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 45,
        size: 3.5 + Math.random() * 4.5,
        color,
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        gravity: 340,
        shape: Math.random() < 0.4 ? "rect" : "circle",
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
  }

  public spawnExplosion(x: number, y: number): void {
    const colors = ["#ef4444", "#f97316", "#facc15", "#ffffff"];
    for (let i = 0; i < 28; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 260;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 60,
        size: 4 + Math.random() * 7,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.45,
        gravity: 380,
        shape: "circle",
        rotation: 0,
        vRot: 0,
      });
    }
  }

  public spawnConfetti(width: number, height: number, count = 75): void {
    const colors = [
      "#38bdf8",
      "#22c55e",
      "#facc15",
      "#f43f5e",
      "#fb923c",
      "#ffffff",
    ];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: width * (0.1 + Math.random() * 0.8),
        y: height * (0.15 + Math.random() * 0.35),
        vx: (Math.random() - 0.5) * 280,
        vy: -160 - Math.random() * 260,
        size: 5 + Math.random() * 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        life: 0,
        maxLife: 1.5 + Math.random() * 1.1,
        gravity: 320,
        shape: "rect",
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
      });
    }
  }

  public spawnText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1
  ): void {
    this.texts.push({
      x,
      y,
      vy: -78,
      text,
      color,
      strokeColor: "#0f172a",
      scale,
      life: 0,
      maxLife: 0.95,
    });
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.rotation += p.vRot * dt;
      p.alpha = 1 - p.life / p.maxLife;
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life += dt;
      if (t.life >= t.maxLife) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.96;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      if (p.shape === "rect") {
        ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const t of this.texts) {
      const progress = t.life / t.maxLife;
      const alpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
      const pop = progress < 0.15 ? 0.75 + (progress / 0.15) * 0.4 : 1.0;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `900 ${Math.round(24 * t.scale * pop)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 5;
      ctx.strokeStyle = t.strokeColor;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }
}
