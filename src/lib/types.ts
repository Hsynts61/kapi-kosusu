export type UpgradeKey = "squad" | "income" | "power";

export interface PlayerProfile {
  player_id: string;
  username: string;
  current_level: number;
  coins: number;
  high_score: number;
  upgrade_squad: number;
  upgrade_income: number;
  upgrade_power: number;
  updated_at?: string;
}

export interface LeaderboardEntry {
  rank: number;
  player_id: string;
  username: string;
  current_level: number;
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
    title: "Başlangıç Ordusu",
    shortDesc: "Daha fazla askerle başla",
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
    shortDesc: "Boss'a daha yüksek hasar",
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
  // Level 1 -> 5 units, each upgrade adds +3 units
  return 5 + (Math.max(1, upgradeSquad) - 1) * 3;
}

export function getIncomeMultiplier(upgradeIncome: number): number {
  // Level 1 -> 1.0x, each upgrade adds +0.25x
  return Number((1 + (Math.max(1, upgradeIncome) - 1) * 0.25).toFixed(2));
}

export function getUnitPower(upgradePower: number): number {
  // Level 1 -> 1.0, each upgrade adds +0.22 damage power
  return Number((1 + (Math.max(1, upgradePower) - 1) * 0.22).toFixed(2));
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
    current_level: 1,
    coins: 0,
    high_score: 0,
    upgrade_squad: 1,
    upgrade_income: 1,
    upgrade_power: 1,
    updated_at: new Date().toISOString(),
  };
}

export function sanitizeUsername(raw: unknown): string {
  if (typeof raw !== "string") return generateRandomTurkishUsername();
  const cleaned = raw.trim().replace(/\s+/g, " ").slice(0, 22);
  return cleaned.length >= 2 ? cleaned : generateRandomTurkishUsername();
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
    current_level: clampInt(input.current_level, 1, 9999, 1),
    coins: clampInt(input.coins, 0, 999_999_999, 0),
    high_score: clampInt(input.high_score, 0, 999_999_999, 0),
    upgrade_squad: clampInt(input.upgrade_squad, 1, 200, 1),
    upgrade_income: clampInt(input.upgrade_income, 1, 200, 1),
    upgrade_power: clampInt(input.upgrade_power, 1, 200, 1),
    updated_at: new Date().toISOString(),
  };
}
