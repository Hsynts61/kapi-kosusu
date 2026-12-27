// Web Audio API tabanlı, iOS Safari / Android Chrome / WebView tam uyumlu arcade ses motoru

const MUTE_STORAGE_KEY = "kapi_kosusu_muted";
const MUSIC_STORAGE_KEY = "kapi_kosusu_music_muted";

type AudioContextStateEx = AudioContextState | "interrupted";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private muted = false;
  private musicMuted = false;
  private appHidden = false;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private unlocked = false;
  private listenersAttached = false;
  private lastClashSoundAt = 0;
  private lastCoinSoundAt = 0;
  private lastShootSoundAt = 0;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
        this.musicMuted = window.localStorage.getItem(MUSIC_STORAGE_KEY) === "1";
      } catch {
        this.muted = false;
        this.musicMuted = false;
      }
      this.attachGlobalUnlockListeners();
    }
  }

  private configureAudioSession(): void {
    try {
      const nav = navigator as unknown as {
        audioSession?: { type: string };
      };
      if (nav.audioSession) {
        nav.audioSession.type = "playback";
      }
    } catch {
      // ignore
    }
  }

  public suspendAll(): void {
    this.appHidden = true;
    this.stopMusic();
    if (this.ctx) {
      const now = this.ctx.currentTime;
      try {
        if (this.masterGain) {
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setValueAtTime(0, now);
        }
        if (this.musicGain) {
          this.musicGain.gain.cancelScheduledValues(now);
          this.musicGain.gain.setValueAtTime(0, now);
        }
      } catch {
        // ignore
      }
      if ((this.ctx.state as AudioContextStateEx) === "running") {
        this.ctx.suspend().catch(() => {});
      }
    }
  }

  public resumeIfVisible(): void {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }
    this.appHidden = false;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      try {
        if (this.masterGain) {
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.65, now);
        }
        if (this.musicGain) {
          this.musicGain.gain.cancelScheduledValues(now);
          this.musicGain.gain.setValueAtTime(this.musicMuted ? 0 : 0.16, now);
        }
      } catch {
        // ignore
      }
      const state = this.ctx.state as AudioContextStateEx;
      if (state === "suspended" || state === "interrupted") {
        this.ctx.resume().catch(() => {});
      }
    }
    if (!this.musicMuted && this.unlocked) {
      this.startMusic();
    }
  }

  private attachGlobalUnlockListeners(): void {
    if (this.listenersAttached || typeof window === "undefined") return;
    this.listenersAttached = true;

    const handleGesture = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      this.appHidden = false;
      this.unlock();
      if (this.ctx) {
        const now = this.ctx.currentTime;
        if (this.masterGain) {
          this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.65, now);
        }
        if (this.musicGain) {
          this.musicGain.gain.setValueAtTime(this.musicMuted ? 0 : 0.16, now);
        }
      }
      if (!this.musicMuted) {
        this.startMusic();
      }
    };

    const events = [
      "touchstart",
      "touchend",
      "pointerdown",
      "mousedown",
      "click",
      "keydown",
    ] as const;

    for (const evt of events) {
      window.addEventListener(evt, handleGesture, {
        capture: true,
        passive: true,
      });
    }

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        this.suspendAll();
      } else if (document.visibilityState === "visible") {
        this.resumeIfVisible();
      }
    });

    window.addEventListener("pagehide", () => this.suspendAll());
    window.addEventListener("beforeunload", () => this.suspendAll());
    window.addEventListener("blur", () => this.suspendAll());
    window.addEventListener("focus", () => this.resumeIfVisible());
    window.addEventListener("pageshow", () => this.resumeIfVisible());
    document.addEventListener("freeze", () => this.suspendAll());
  }

  private createContextIfNeeded(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      this.configureAudioSession();
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.15, this.ctx.currentTime);

      const master = this.ctx.createGain();
      master.gain.setValueAtTime(
        this.muted || this.appHidden ? 0 : 0.65,
        this.ctx.currentTime
      );

      const music = this.ctx.createGain();
      music.gain.setValueAtTime(
        this.musicMuted || this.appHidden ? 0 : 0.16,
        this.ctx.currentTime
      );

      master.connect(compressor);
      music.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.masterGain = master;
      this.musicGain = music;
    }
    return this.ctx;
  }

  public unlock(): void {
    if (this.appHidden) return;
    const ctx = this.createContextIfNeeded();
    if (!ctx) return;

    this.configureAudioSession();

    const state = ctx.state as AudioContextStateEx;
    if (state === "suspended" || state === "interrupted") {
      ctx.resume().catch(() => {});
    }

    if (!this.unlocked || state !== "running") {
      try {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
        this.unlocked = true;
      } catch {
        // ignore
      }
    }
  }

  public startMusic(): void {
    if (
      typeof window === "undefined" ||
      this.musicMuted ||
      this.appHidden ||
      (typeof document !== "undefined" && document.visibilityState === "hidden") ||
      this.musicTimer !== null
    ) {
      return;
    }
    const ctx = this.createContextIfNeeded();
    if (!ctx || !this.musicGain) return;

    // Energetic, light arcade synth bass + pluck arpeggio (126 BPM -> 238ms eighth notes)
    const bassNotes = [110, 110, 146.83, 146.83, 130.81, 130.81, 98.0, 123.47];
    const leadNotes = [440, 523.25, 659.25, 587.33, 523.25, 440, 392.0, 493.88];

    this.musicTimer = window.setInterval(() => {
      if (
        this.musicMuted ||
        this.appHidden ||
        (typeof document !== "undefined" && document.visibilityState === "hidden") ||
        !this.ctx ||
        !this.musicGain
      ) {
        return;
      }
      if ((this.ctx.state as AudioContextStateEx) !== "running") return;

      const now = this.ctx.currentTime;
      const step = this.musicStep % 8;
      this.musicStep++;

      // Warm synth bass pulse
      const bass = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bass.type = "triangle";
      bass.frequency.setValueAtTime(bassNotes[step], now);
      bGain.gain.setValueAtTime(0.24, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      bass.connect(bGain);
      bGain.connect(this.musicGain);
      bass.start(now);
      bass.stop(now + 0.2);

      // Subtle playful arpeggio lead on off-beats
      if (step % 2 === 1 || step === 0) {
        const lead = this.ctx.createOscillator();
        const lGain = this.ctx.createGain();
        lead.type = "sine";
        lead.frequency.setValueAtTime(leadNotes[step], now);
        lGain.gain.setValueAtTime(0.11, now);
        lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        lead.connect(lGain);
        lGain.connect(this.musicGain);
        lead.start(now);
        lead.stop(now + 0.15);
      }
    }, 235);
  }

  public stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public toggleMusic(): boolean {
    this.unlock();
    this.musicMuted = !this.musicMuted;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setValueAtTime(
        this.musicMuted || this.appHidden ? 0 : 0.16,
        this.ctx.currentTime
      );
    }
    if (this.musicMuted) {
      this.stopMusic();
    } else {
      this.startMusic();
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(MUSIC_STORAGE_KEY, this.musicMuted ? "1" : "0");
      } catch {
        // ignore
      }
    }
    return this.musicMuted;
  }

  private getOutput(): { ctx: AudioContext; out: AudioNode } | null {
    if (
      this.muted ||
      this.appHidden ||
      (typeof document !== "undefined" && document.visibilityState === "hidden")
    ) {
      return null;
    }
    const ctx = this.createContextIfNeeded();
    if (!ctx || !this.masterGain) return null;

    const state = ctx.state as AudioContextStateEx;
    if (state === "suspended" || state === "interrupted") {
      ctx.resume().catch(() => {});
    }

    return { ctx, out: this.masterGain };
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(
        muted ? 0 : 0.65,
        this.ctx.currentTime
      );
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
      } catch {
        // ignore storage errors
      }
    }
  }

  public toggleMute(): boolean {
    this.unlock();
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.playClick();
    }
    return this.muted;
  }

  public playStart(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const notes = [440, 659.25];
    notes.forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playClick(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.06);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playShoot(isLaser = false): void {
    const audio = this.getOutput();
    if (!audio) return;
    const nowMs = performance.now();
    if (nowMs - this.lastShootSoundAt < 110) return;
    this.lastShootSoundAt = nowMs;

    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (isLaser) {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(1150, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.08);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    } else {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(320 + Math.random() * 80, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.055);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    }
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playGatePositive(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.04;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.34, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  public playGateNegative(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(105, now + 0.22);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playGateMystery(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const notes = [440, 587.33, 739.99, 987.77, 1174.66];
    notes.forEach((freq, i) => {
      const t = now + i * 0.035;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  public playCoin(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const nowMs = performance.now();
    if (nowMs - this.lastCoinSoundAt < 50) return;
    this.lastCoinSoundAt = nowMs;

    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.setValueAtTime(1580, now + 0.045);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playHit(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.15);
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playExplosion(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const bufferSize = Math.floor(ctx.sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1000, now);
    filter.frequency.exponentialRampToValueAtTime(130, now + 0.26);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
  }

  public playClashPop(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const nowMs = performance.now();
    if (nowMs - this.lastClashSoundAt < 60) return;
    this.lastClashSoundAt = nowMs;

    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const base = 260 + Math.random() * 220;
    osc.type = "sine";
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.65, now + 0.05);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playBonusStep(stepIndex: number): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const scale = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, stepIndex))];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.15, now + 0.14);
    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playUpgrade(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  public playPowerUp(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const notes = [587.33, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.04;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.34, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  public playShieldBlock(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.15);
    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playVictory(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const melody = [
      { f: 523.25, d: 0.12, t: 0 },
      { f: 659.25, d: 0.12, t: 0.1 },
      { f: 783.99, d: 0.12, t: 0.2 },
      { f: 1046.5, d: 0.38, t: 0.32 },
    ];
    melody.forEach(({ f, d, t }) => {
      const start = now + t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.4, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + d + 0.1);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + d + 0.12);
    });
  }

  public playDefeat(): void {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((freq, i) => {
      const t = now + i * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }
}

export const soundEngine = new SoundEngine();
