export type GameMode = "runner" | "cannon";
export type UpgradeKey = "squad" | "income" | "power";

export type AvatarId =
  | "helmet"
  | "crown"
  | "bolt"
  | "flame"
  | "shield"
  | "lion"
  | "rocket"
  | "gem";

export interface AvatarOption {
  id: AvatarId;
  emoji: string;
  label: string;
  bg: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  { id: "helmet", emoji: "🪖", label: "Komutan", bg: "from-sky-500 to-blue-700" },
  { id: "crown", emoji: "👑", label: "Kral", bg: "from-amber-400 to-orange-600" },
  { id: "bolt", emoji: "⚡", label: "Şimşek", bg: "from-yellow-400 to-amber-600" },
  { id: "flame", emoji: "🔥", label: "Ateş", bg: "from-orange-500 to-rose-600" },
  { id: "shield", emoji: "🛡️", label: "Muhafız", bg: "from-cyan-400 to-teal-600" },
  { id: "lion", emoji: "🦁", label: "Aslan", bg: "from-amber-500 to-red-600" },
  { id: "rocket", emoji: "🚀", label: "Roket", bg: "from-indigo-500 to-sky-600" },
  { id: "gem", emoji: "💎", label: "Elmas", bg: "from-emerald-400 to-cyan-600" },
];

export function getAvatarOption(id?: string): AvatarOption {
  return AVATAR_OPTIONS.find((a) => a.id === id) ?? AVATAR_OPTIONS[0];
}

export interface PlayerProfile {
  player_id: string;
  username: string;
  avatar: AvatarId;
  current_level: number;
  mob_level: number;
  coins: number;
  high_score: number;
  mob_high_score: number;
  upgrade_squad: number;
  upgrade_income: number;
  upgrade_power: number;
  games_played: number;
  total_wins: number;
  updated_at?: string;
}

export interface LeaderboardEntry {
  rank: number;
  player_id: string;
  username: string;
  avatar?: string;
  current_level: number;
  mob_level?: number;
  high_score: number;
  updated_at: string;
}

export interface UpgradeDefinition {
  key: UpgradeKey;
  field: "upgrade_squad" | "upgrade_income" | "upgrade_power";
  title: string;
  shortDesc: string;
  baseCost: number;
  costMultiplier: number;
}

export const UPGRADE_DEFINITIONS: UpgradeDefinition[] = [
  {
    key: "squad",
    field: "upgrade_squad",
    title: "Ordu / Atış Hızı",
    shortDesc: "Daha büyük ordu & hızlı top",
    baseCost: 50,
    costMultiplier: 1.55,
  },
  {
    key: "income",
    field: "upgrade_income",
    title: "Altın Çarpanı",
    shortDesc: "Ödül altınlarını artır",
    baseCost: 65,
    costMultiplier: 1.6,
  },
  {
    key: "power",
    field: "upgrade_power",
    title: "Birim Gücü",
    shortDesc: "Boss ve kalede yüksek hasar",
    baseCost: 75,
    costMultiplier: 1.62,
  },
];

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number {
  const def = UPGRADE_DEFINITIONS.find((u) => u.key === key)!;
  const lvl = Math.max(1, currentLevel);
  return Math.round(def.baseCost * Math.pow(def.costMultiplier, lvl - 1));
}

export function getStartingSquadSize(upgradeSquad: number): number {
  return 5 + (Math.max(1, upgradeSquad) - 1) * 3;
}

export function getCannonFireRate(upgradeSquad: number): number {
  // Shots per second for Mob Control cannon (starts at 5.5/s, scales smoothly)
  return Number(Math.min(18, 5.5 + (Math.max(1, upgradeSquad) - 1) * 0.9).toFixed(2));
}

export function getIncomeMultiplier(upgradeIncome: number): number {
  return Number((1 + (Math.max(1, upgradeIncome) - 1) * 0.25).toFixed(2));
}

export function getUnitPower(upgradePower: number): number {
  return Number((1 + (Math.max(1, upgradePower) - 1) * 0.22).toFixed(2));
}

export interface CommanderRank {
  title: string;
  tier: number;
  progress: number; // 0..1 to next rank
  nextXp: number;
  currentXp: number;
}

const RANKS = [
  { title: "Acemi Er", minXp: 0 },
  { title: "Onbaşı", minXp: 400 },
  { title: "Çavuş", minXp: 1200 },
  { title: "Teğmen", minXp: 2600 },
  { title: "Yüzbaşı", minXp: 5000 },
  { title: "Binbaşı", minXp: 9000 },
  { title: "Albay", minXp: 15000 },
  { title: "General", minXp: 25000 },
  { title: "Efsane Mareşal", minXp: 45000 },
];

export function getCommanderRank(profile: PlayerProfile): CommanderRank {
  const xp =
    profile.total_wins * 220 +
    profile.games_played * 40 +
    (profile.current_level - 1) * 180 +
    (profile.mob_level - 1) * 200 +
    Math.floor((profile.high_score + profile.mob_high_score) / 25);

  let idx = 0;
  for (let i = RANKS.length - 1; i >= 0; i--) {
    if (xp >= RANKS[i].minXp) {
      idx = i;
      break;
    }
  }
  const current = RANKS[idx];
  const next = RANKS[idx + 1];
  const progress = next
    ? Math.max(0, Math.min(1, (xp - current.minXp) / (next.minXp - current.minXp)))
    : 1;

  return {
    title: current.title,
    tier: idx + 1,
    progress,
    nextXp: next ? next.minXp : current.minXp,
    currentXp: xp,
  };
}

const ADJECTIVES = [
  "Hızlı",
  "Cesur",
  "Altın",
  "Fırtına",
  "Şimşek",
  "Keskin",
  "Büyük",
  "Yılmaz",
  "Parlak",
  "Çelik",
  "Süper",
  "Efsane",
];

const NOUNS = [
  "Komutan",
  "Kaptan",
  "Koşucu",
  "Savaşçı",
  "Lider",
  "Avcı",
  "Şampiyon",
  "Kartal",
  "Aslan",
  "Fatih",
  "Muhafız",
  "Taktisyen",
];

export function generateRandomTurkishUsername(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${adj}${noun}${num}`;
}

export function createDefaultProfile(playerId: string): PlayerProfile {
  return {
    player_id: playerId,
    username: generateRandomTurkishUsername(),
    avatar: "helmet",
    current_level: 1,
    mob_level: 1,
    coins: 0,
    high_score: 0,
    mob_high_score: 0,
    upgrade_squad: 1,
    upgrade_income: 1,
    upgrade_power: 1,
    games_played: 0,
    total_wins: 0,
    updated_at: new Date().toISOString(),
  };
}

export function sanitizeUsername(raw: unknown): string {
  if (typeof raw !== "string") return generateRandomTurkishUsername();
  const cleaned = raw.trim().replace(/\s+/g, " ").slice(0, 22);
  return cleaned.length >= 2 ? cleaned : generateRandomTurkishUsername();
}

export function sanitizeAvatar(raw: unknown): AvatarId {
  if (typeof raw === "string" && AVATAR_OPTIONS.some((a) => a.id === raw)) {
    return raw as AvatarId;
  }
  return "helmet";
}

export function sanitizePlayerPayload(input: Partial<PlayerProfile>): PlayerProfile | null {
  if (!input.player_id || typeof input.player_id !== "string") return null;
  const playerId = input.player_id.trim().slice(0, 64);
  if (playerId.length < 6) return null;

  const clampInt = (val: unknown, min: number, max: number, fallback: number) => {
    const n = typeof val === "number" ? Math.floor(val) : Number.parseInt(String(val), 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  return {
    player_id: playerId,
    username: sanitizeUsername(input.username),
    avatar: sanitizeAvatar(input.avatar),
    current_level: clampInt(input.current_level, 1, 9999, 1),
    mob_level: clampInt(input.mob_level, 1, 9999, 1),
    coins: clampInt(input.coins, 0, 999_999_999, 0),
    high_score: clampInt(input.high_score, 0, 999_999_999, 0),
    mob_high_score: clampInt(input.mob_high_score, 0, 999_999_999, 0),
    upgrade_squad: clampInt(input.upgrade_squad, 1, 200, 1),
    upgrade_income: clampInt(input.upgrade_income, 1, 200, 1),
    upgrade_power: clampInt(input.upgrade_power, 1, 200, 1),
    games_played: clampInt(input.games_played, 0, 999_999, 0),
    total_wins: clampInt(input.total_wins, 0, 999_999, 0),
    updated_at: new Date().toISOString(),
  };
}
