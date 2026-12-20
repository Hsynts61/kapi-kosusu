export type GamePhase =
  | "ready"
  | "running"
  | "clashing"
  | "bonus"
  | "victory"
  | "defeat";

export type GateOperation = "add" | "sub" | "mul" | "div" | "mystery";

export interface GateOption {
  op: GateOperation;
  value: number;
  label: string;
  isPositive: boolean;
  isMystery?: boolean;
  mysteryOutcome?: {
    op: "add" | "sub" | "mul";
    value: number;
    label: string;
    isPositive: boolean;
  };
}

export interface GatePair {
  id: number;
  z: number;
  left: GateOption;
  right: GateOption;
  moving: boolean;
  moveSpeed: number;
  movePhase: number;
  moveAmp: number;
  offsetX: number; // current horizontal shift for moving gates
  triggered: boolean;
  chosenSide?: "left" | "right";
}

export type ObstacleKind = "saw" | "wall" | "barrel";

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  z: number;
  x: number; // -0.85 to 0.85
  baseX: number;
  width: number; // fraction of half-road width (0.15 - 0.75)
  damage: number;
  moving: boolean;
  moveSpeed: number;
  moveAmp: number;
  movePhase: number;
  spinAngle: number;
  triggered: boolean;
  hitCooldown: number;
}

export interface CoinItem {
  id: number;
  z: number;
  x: number;
  value: number;
  collected: boolean;
  bobPhase: number;
}

export interface BossEncounter {
  z: number;
  isBoss: boolean;
  name: string;
  maxHp: number;
  hp: number;
  enemyCount: number; // visual units or boss scale
  initialEnemyCount: number;
}

export interface BonusStair {
  index: number;
  z: number;
  multiplier: number;
  label: string;
  color: string;
  unitCost: number;
  reached: boolean;
}

export interface LevelTheme {
  name: string;
  skyTop: string;
  skyBottom: string;
  horizonGlow: string;
  roadMain: string;
  roadEdge: string;
  roadStripe: string;
  accent: string;
}

export interface LevelData {
  levelNumber: number;
  isEndless: boolean;
  theme: LevelTheme;
  length: number;
  speed: number;
  gates: GatePair[];
  obstacles: Obstacle[];
  coins: CoinItem[];
  encounter: BossEncounter;
  bonusStairs: BonusStair[];
  baseReward: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  shape: "circle" | "rect" | "star";
  rotation: number;
  vRot: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  strokeColor: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  levelNumber: number;
  isEndless: boolean;
  progress: number; // 0 to 1
  squadCount: number;
  runCoins: number;
  score: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyName: string;
  isBossLevel: boolean;
  bonusMultiplier: number;
}

export interface RunSummary {
  won: boolean;
  levelNumber: number;
  isEndless: boolean;
  survivingSquad: number;
  runCoinsCollected: number;
  levelBaseReward: number;
  bonusMultiplier: number;
  incomeMultiplier: number;
  totalCoinsEarned: number;
  score: number;
}

export interface PlayerConfig {
  levelNumber: number;
  startingSquad: number;
  incomeMultiplier: number;
  unitPower: number;
}
