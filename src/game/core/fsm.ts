import { GAME_BALANCE } from "./balance";

export type EngineState =
  | "boot"
  | "menu"
  | "playing"
  | "paused"
  | "victory"
  | "defeat"
  | "transition";

const VALID_TRANSITIONS: Record<EngineState, EngineState[]> = {
  boot: ["menu", "transition"],
  menu: ["playing", "transition"],
  playing: ["paused", "victory", "defeat", "transition"],
  paused: ["playing", "menu", "transition"],
  victory: ["menu", "playing", "transition"],
  defeat: ["menu", "playing", "transition"],
  transition: ["menu", "playing"],
};

/**
 * Deterministic Finite State Machine (FSM) for game flow transitions.
 */
export class GameFSM {
  private current: EngineState = "boot";

  public get state(): EngineState {
    return this.current;
  }

  public canTransition(next: EngineState): boolean {
    return VALID_TRANSITIONS[this.current].includes(next);
  }

  public transition(next: EngineState): boolean {
    if (this.current === next) return true;
    if (!this.canTransition(next)) return false;
    this.current = next;
    return true;
  }

  public resetToMenu(): void {
    this.current = "menu";
  }
}

/**
 * Fixed 60Hz timestep accumulator eliminating 60Hz/120Hz/144Hz physics drift.
 */
export class FixedTimestepAccumulator {
  private accumulator = 0;
  private readonly fixedStep: number;
  private readonly maxFrameDelta: number;

  constructor(
    fixedStep = GAME_BALANCE.fixedStepSec,
    maxFrameDelta = GAME_BALANCE.maxFrameDeltaSec
  ) {
    this.fixedStep = fixedStep;
    this.maxFrameDelta = maxFrameDelta;
  }

  public advance(rawDeltaSec: number, onStep: (stepDt: number) => void): number {
    const clamped = Math.min(this.maxFrameDelta, Math.max(0, rawDeltaSec));
    this.accumulator += clamped;
    let steps = 0;
    while (this.accumulator >= this.fixedStep && steps < 4) {
      onStep(this.fixedStep);
      this.accumulator -= this.fixedStep;
      steps += 1;
    }
    return this.accumulator / this.fixedStep; // alpha interpolation [0..1)
  }

  public reset(): void {
    this.accumulator = 0;
  }
}

/**
 * Attaches WebGL context loss/restoration resilience to any canvas.
 */
export function attachWebGLContextRecovery(
  canvas: HTMLCanvasElement,
  onLost?: () => void,
  onRestored?: () => void
): () => void {
  const handleLost = (e: Event) => {
    e.preventDefault();
    onLost?.();
  };
  const handleRestored = () => {
    onRestored?.();
  };
  canvas.addEventListener("webglcontextlost", handleLost, false);
  canvas.addEventListener("webglcontextrestored", handleRestored, false);
  return () => {
    canvas.removeEventListener("webglcontextlost", handleLost, false);
    canvas.removeEventListener("webglcontextrestored", handleRestored, false);
  };
}
