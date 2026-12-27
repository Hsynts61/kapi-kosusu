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
  offsetX: number;
  triggered: boolean;
  chosenSide?: "left" | "right";
}

export type ObstacleKind = "saw" | "wall" | "barrel" | "roller";

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  z: number;
  x: number; // -0.85 to 0.85
  baseX: number;
  width: number;
  damage: number;
  moving: boolean;
  moveSpeed: number;
  moveAmp: number;
  movePhase: number;
  spinAngle: number;
  triggered: boolean;
  hitCooldown: number;
}

export type PowerUpKind = "shield" | "magnet";

export interface PowerUpItem {
  id: number;
  kind: PowerUpKind;
  z: number;
  x: number;
  collected: boolean;
  bobPhase: number;
}

export type MysteryRewardKind =
  | "squad_burst"
  | "power_boost"
  | "gold_rain"
  | "shield"
  | "magnet"
  | "double_squad";

export interface MysteryBoxItem {
  id: number;
  z: number;
  x: number;
  reward: MysteryRewardKind;
  collected: boolean;
  bobPhase: number;
}

export interface MiniPatrol {
  id: number;
  z: number;
  x: number;
  count: number;
  initialCount: number;
  rewardCoins: number;
  defeated: boolean;
}

export interface SceneryProp {
  id: number;
  z: number;
  side: -1 | 1; // left or right of road
  offsetOut: number; // 1.35 to 2.2
  kind: "tree" | "pylon" | "crystal";
  scale: number;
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
  enemyCount: number;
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
  propPrimary: string;
  propSecondary: string;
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
  powerUps: PowerUpItem[];
  mysteryBoxes: MysteryBoxItem[];
  patrols: MiniPatrol[];
  scenery: SceneryProp[];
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
  hasShield: boolean;
  magnetSeconds: number;
  powerBoostSeconds: number;
  comboCount: number;
  ultiCharge: number; // 0 to 100
  weaponName?: string;
  biomeName?: string;
  routeName?: string;
  routeNameEn?: string;
  hitVignette?: boolean;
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
  starsEarned?: number;
}

export interface PlayerConfig {
  levelNumber: number;
  startingSquad: number;
  incomeMultiplier: number;
  unitPower: number;
  unitBodyColor: string;
  unitHeadColor: string;
  heroId?: "tank" | "rocket" | "knight";
}
