/**
 * Centralized game balance configuration, Fair Gate rules,
 * Dynamic Difficulty Adjustment (DDA), and Faucet/Sink economy formulas.
 */

export interface BalanceConfig {
  readonly fixedStepSec: number;
  readonly maxFrameDeltaSec: number;
  readonly ddaMinMultiplier: number;
  readonly ddaMaxMultiplier: number;
  readonly ddaWindowSize: number;
  readonly maxSingleRequestLevelJump: number;
  readonly maxSingleRequestCoinDelta: number;
  readonly maxSingleRequestScoreDelta: number;
}

export const GAME_BALANCE: BalanceConfig = {
  fixedStepSec: 1 / 60,
  maxFrameDeltaSec: 0.05,
  ddaMinMultiplier: 0.88, // up to -12% easier after consecutive losses
  ddaMaxMultiplier: 1.14, // up to +14% harder after dominant win streaks
  ddaWindowSize: 3,
  maxSingleRequestLevelJump: 5,
  maxSingleRequestCoinDelta: 250_000,
  maxSingleRequestScoreDelta: 2_500_000,
};

export interface RecentRunRecord {
  won: boolean;
  stars: number; // 0..3
}

const DDA_STORAGE_KEY = "kapi_kosusu_dda_history_v1";

export function loadDdaHistory(): RecentRunRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DDA_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is RecentRunRecord =>
          Boolean(x) && typeof (x as RecentRunRecord).won === "boolean"
      )
      .slice(-GAME_BALANCE.ddaWindowSize);
  } catch {
    return [];
  }
}

export function recordDdaRun(won: boolean, stars = 0): RecentRunRecord[] {
  const next = [...loadDdaHistory(), { won, stars }].slice(
    -GAME_BALANCE.ddaWindowSize
  );
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(DDA_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

/**
 * Computes a Dynamic Difficulty Adjustment (DDA) multiplier in [0.88, 1.14]
 * based on the player's last 3 runs:
 * - 3 losses -> 0.88 (12% softer enemy HP/speed)
 * - 3 dominant 3-star wins -> 1.14 (14% spicier challenge)
 */
export function computeDdaMultiplier(history: RecentRunRecord[]): number {
  if (history.length === 0) return 1.0;
  const recent = history.slice(-GAME_BALANCE.ddaWindowSize);
  let score = 0;
  for (const run of recent) {
    if (!run.won) {
      score -= 1;
    } else if (run.stars >= 3) {
      score += 1;
    } else {
      score += 0.45;
    }
  }
  const normalized = score / GAME_BALANCE.ddaWindowSize; // -1 .. +1
  if (normalized < 0) {
    return Number(
      (1 + normalized * (1 - GAME_BALANCE.ddaMinMultiplier)).toFixed(3)
    );
  }
  return Number(
    (1 + normalized * (GAME_BALANCE.ddaMaxMultiplier - 1)).toFixed(3)
  );
}

export type GateOp = "add" | "sub" | "mul" | "div";

export interface GateSpec {
  op: GateOp;
  value: number;
}

/**
 * Fairness Rule: Guarantees that a gate pair NEVER forms an impossible double-negative trap.
 * If both gates are negative (sub/div), promotes the right gate to a positive risk-reward gate.
 */
export function ensureFairGatePair(
  left: GateSpec,
  right: GateSpec,
  levelNumber: number
): [GateSpec, GateSpec] {
  const isNeg = (g: GateSpec) => g.op === "sub" || g.op === "div";
  if (isNeg(left) && isNeg(right)) {
    const safeBonus = Math.max(4, Math.round(5 + levelNumber * 1.6));
    return [left, { op: "add", value: safeBonus }];
  }
  return [left, right];
}

/**
 * Computes exact squad count after passing through a math gate.
 */
export function applyMathGate(currentSquad: number, gate: GateSpec): number {
  const base = Math.max(0, Math.floor(currentSquad));
  switch (gate.op) {
    case "add":
      return Math.min(999, base + Math.max(1, Math.floor(gate.value)));
    case "mul":
      return Math.min(999, Math.max(1, Math.round(base * Math.max(1, gate.value))));
    case "sub":
      return Math.max(0, base - Math.max(1, Math.floor(gate.value)));
    case "div":
      return Math.max(1, Math.floor(base / Math.max(2, Math.floor(gate.value))));
  }
}

/**
 * Faucet (level reward) formula verified by scripts/simulate-economy.mjs
 */
export function computeLevelReward(
  levelNumber: number,
  incomeMultiplier: number,
  won: boolean
): number {
  const lvl = Math.max(1, Math.floor(levelNumber));
  const base = won
    ? Math.round(60 + lvl * 28 + Math.pow(lvl, 1.42) * 11)
    : Math.round(20 + lvl * 9 + Math.pow(lvl, 1.2) * 3);
  return Math.max(15, Math.round(base * Math.max(1, incomeMultiplier)));
}
