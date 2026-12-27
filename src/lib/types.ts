export type GameMode = "runner" | "cannon" | "king";
export type UpgradeKey = "squad" | "income" | "power";

export type CannonId = "classic" | "twin" | "rapid" | "titan";
export type SkinId = "blue" | "fire" | "gold" | "neon";

export interface CannonDefinition {
  id: CannonId;
  name: string;
  desc: string;
  perkLabel: string;
  cost: number;
  barrels: 1 | 2;
  fireRateMult: number;
  championChargeMult: number;
  bodyColor: string;
  accentColor: string;
}

export const CANNON_DEFINITIONS: CannonDefinition[] = [
  {
    id: "classic",
    name: "Standart Top",
    desc: "Dengeli ve güvenilir tek namlu atış.",
    perkLabel: "Dengeli Atış",
    cost: 0,
    barrels: 1,
    fireRateMult: 1,
    championChargeMult: 1,
    bodyColor: "#0284c7",
    accentColor: "#38bdf8",
  },
  {
    id: "twin",
    name: "Çift Namlu Top",
    desc: "Aynı anda 2 paralel şeritten asker fırlatır!",
    perkLabel: "2x Paralel Namlu",
    cost: 350,
    barrels: 2,
    fireRateMult: 0.72,
    championChargeMult: 1.15,
    bodyColor: "#7c3aed",
    accentColor: "#c084fc",
  },
  {
    id: "rapid",
    name: "Hızlı Tarama",
    desc: "Seri atışla çarpan kapılarını doldurur.",
    perkLabel: "+%35 Atış Hızı",
    cost: 750,
    barrels: 1,
    fireRateMult: 1.35,
    championChargeMult: 1.1,
    bodyColor: "#ea580c",
    accentColor: "#fb923c",
  },
  {
    id: "titan",
    name: "Şampiyon Topu",
    desc: "Dev Şampiyon barını 2 kat hızlı doldurur!",
    perkLabel: "2x Dev Şampiyon",
    cost: 1400,
    barrels: 2,
    fireRateMult: 0.85,
    championChargeMult: 2.0,
    bodyColor: "#b45309",
    accentColor: "#facc15",
  },
];

export interface SkinDefinition {
  id: SkinId;
  name: string;
  desc: string;
  perkLabel: string;
  cost: number;
  bodyColor: string;
  headColor: string;
  powerMult: number;
  goldMult: number;
}

export const SKIN_DEFINITIONS: SkinDefinition[] = [
  {
    id: "blue",
    name: "Mavi Lejyon",
    desc: "Klasik gök mavisi savaşçılar.",
    perkLabel: "Klasik Görünüm",
    cost: 0,
    bodyColor: "#0284c7",
    headColor: "#38bdf8",
    powerMult: 1,
    goldMult: 1,
  },
  {
    id: "fire",
    name: "Ateş Lejyonu",
    desc: "Kızgın zırhıyla Boss ve kaleye ek hasar vurur.",
    perkLabel: "+%15 Birim Gücü",
    cost: 400,
    bodyColor: "#ea580c",
    headColor: "#fbbf24",
    powerMult: 1.15,
    goldMult: 1,
  },
  {
    id: "gold",
    name: "Altın Muhafız",
    desc: "Her bölümden ekstra hazine çıkarır.",
    perkLabel: "+%20 Altın Kazancı",
    cost: 850,
    bodyColor: "#ca8a04",
    headColor: "#fef08a",
    powerMult: 1.05,
    goldMult: 1.2,
  },
  {
    id: "neon",
    name: "Siber Neon",
    desc: "Zümrüt-neon elit birlik: hem güç hem altın!",
    perkLabel: "+%15 Güç & +%15 Altın",
    cost: 1500,
    bodyColor: "#0d9488",
    headColor: "#2dd4bf",
    powerMult: 1.15,
    goldMult: 1.15,
  },
];

export function getCannonDef(id?: string): CannonDefinition {
  return CANNON_DEFINITIONS.find((c) => c.id === id) ?? CANNON_DEFINITIONS[0];
}

export function getSkinDef(id?: string): SkinDefinition {
  return SKIN_DEFINITIONS.find((s) => s.id === id) ?? SKIN_DEFINITIONS[0];
}

export type HeroId = "tank" | "rocket" | "knight";

export interface HeroDefinition {
  id: HeroId;
  name: string;
  desc: string;
  perkLabel: string;
  cost: number;
  bodyColor: string;
  accentColor: string;
  emoji: string;
}

export const HERO_DEFINITIONS: HeroDefinition[] = [
  {
    id: "tank",
    name: "Kalkanlı Tank",
    desc: "Ordunun önünde yürür; ilk 2 engel veya Boss darbesini göğüsler!",
    perkLabel: "2x Darbe Kalkanı",
    cost: 0,
    bodyColor: "#0284c7",
    accentColor: "#7dd3fc",
    emoji: "🛡️",
  },
  {
    id: "rocket",
    name: "Roketçi Komando",
    desc: "Her 2.5 sn'de patlayıcı 3D roket fırlatır; kapıları ve varilleri hızla eritir!",
    perkLabel: "Otomatik 3D Roket",
    cost: 600,
    bodyColor: "#dc2626",
    accentColor: "#fb923c",
    emoji: "🚀",
  },
  {
    id: "knight",
    name: "Altın Şövalye",
    desc: "Sürekli altın mıknatısı + her 4 sn'de düşmanları savuran şok dalgası!",
    perkLabel: "Mıknatıs + Şok Dalgası",
    cost: 1200,
    bodyColor: "#ca8a04",
    accentColor: "#fef08a",
    emoji: "⚔️",
  },
];

export function getHeroDef(id?: string): HeroDefinition {
  return HERO_DEFINITIONS.find((h) => h.id === id) ?? HERO_DEFINITIONS[0];
}

export interface ChapterDefinition {
  id: number; // 1..4
  name: string;
  startLevel: number;
  endLevel: number;
  starsRequired: number;
  chestReward: number;
  accent: string;
}

export const CHAPTER_DEFINITIONS: ChapterDefinition[] = [
  { id: 1, name: "Çöl Kanyonu", startLevel: 1, endLevel: 5, starsRequired: 10, chestReward: 350, accent: "from-amber-500 to-orange-600" },
  { id: 2, name: "Buzul Kalesi", startLevel: 6, endLevel: 10, starsRequired: 10, chestReward: 550, accent: "from-sky-400 to-blue-600" },
  { id: 3, name: "Lav Yanardağı", startLevel: 11, endLevel: 15, starsRequired: 10, chestReward: 850, accent: "from-orange-500 to-red-700" },
  { id: 4, name: "Siber Şehir", startLevel: 16, endLevel: 20, starsRequired: 10, chestReward: 1200, accent: "from-cyan-400 to-indigo-700" },
];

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
  king_level: number;
  coins: number;
  high_score: number;
  mob_high_score: number;
  king_high_score: number;
  upgrade_squad: number;
  upgrade_income: number;
  upgrade_power: number;
  games_played: number;
  total_wins: number;
  equipped_cannon: CannonId;
  unlocked_cannons: CannonId[];
  equipped_skin: SkinId;
  unlocked_skins: SkinId[];
  equipped_hero: HeroId;
  unlocked_heroes: HeroId[];
  level_stars: Record<string, number>; // e.g. { "1": 3, "2": 2 }
  claimed_chapters: number[]; // e.g. [1, 2]
  updated_at?: string;
}

export interface LeaderboardEntry {
  rank: number;
  public_id: string;
  is_self?: boolean;
  username: string;
  avatar?: string;
  current_level: number;
  mob_level?: number;
  king_level?: number;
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
  return Number(Math.min(18, 5.5 + (Math.max(1, upgradeSquad) - 1) * 0.9).toFixed(2));
}

export function getIncomeMultiplier(upgradeIncome: number, skinId?: SkinId): number {
  const base = 1 + (Math.max(1, upgradeIncome) - 1) * 0.25;
  const skinMult = getSkinDef(skinId).goldMult;
  return Number((base * skinMult).toFixed(2));
}

export function getUnitPower(upgradePower: number, skinId?: SkinId): number {
  const base = 1 + (Math.max(1, upgradePower) - 1) * 0.22;
  const skinMult = getSkinDef(skinId).powerMult;
  return Number((base * skinMult).toFixed(2));
}

export interface CommanderRank {
  title: string;
  tier: number;
  progress: number;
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
    ((profile.king_level ?? 1) - 1) * 210 +
    Math.floor((profile.high_score + profile.mob_high_score + (profile.king_high_score ?? 0)) / 25);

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
    king_level: 1,
    coins: 0,
    high_score: 0,
    mob_high_score: 0,
    king_high_score: 0,
    upgrade_squad: 1,
    upgrade_income: 1,
    upgrade_power: 1,
    games_played: 0,
    total_wins: 0,
    equipped_cannon: "classic",
    unlocked_cannons: ["classic"],
    equipped_skin: "blue",
    unlocked_skins: ["blue"],
    equipped_hero: "tank",
    unlocked_heroes: ["tank"],
    level_stars: {},
    claimed_chapters: [],
    updated_at: new Date().toISOString(),
  };
}

export function sanitizeUsername(raw: unknown): string {
  if (typeof raw !== "string") return generateRandomTurkishUsername();
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>"'`\\]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 22);
  return cleaned.length >= 2 ? cleaned : generateRandomTurkishUsername();
}

export function sanitizeAvatar(raw: unknown): AvatarId {
  if (typeof raw === "string" && AVATAR_OPTIONS.some((a) => a.id === raw)) {
    return raw as AvatarId;
  }
  return "helmet";
}

export function sanitizeCannon(raw: unknown): CannonId {
  if (typeof raw === "string" && CANNON_DEFINITIONS.some((c) => c.id === raw)) {
    return raw as CannonId;
  }
  return "classic";
}

export function sanitizeSkin(raw: unknown): SkinId {
  if (typeof raw === "string" && SKIN_DEFINITIONS.some((s) => s.id === raw)) {
    return raw as SkinId;
  }
  return "blue";
}

export function sanitizeHero(raw: unknown): HeroId {
  if (typeof raw === "string" && HERO_DEFINITIONS.some((h) => h.id === raw)) {
    return raw as HeroId;
  }
  return "tank";
}

export function sanitizeCannonList(raw: unknown): CannonId[] {
  const set = new Set<CannonId>(["classic"]);
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
    ? raw.split(",")
    : [];
  for (const item of list) {
    set.add(sanitizeCannon(item));
  }
  return Array.from(set);
}

export function sanitizeSkinList(raw: unknown): SkinId[] {
  const set = new Set<SkinId>(["blue"]);
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
    ? raw.split(",")
    : [];
  for (const item of list) {
    set.add(sanitizeSkin(item));
  }
  return Array.from(set);
}

export function sanitizeHeroList(raw: unknown): HeroId[] {
  const set = new Set<HeroId>(["tank"]);
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
    ? raw.split(",")
    : [];
  for (const item of list) {
    set.add(sanitizeHero(item));
  }
  return Array.from(set);
}

export function sanitizeLevelStars(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return out;
    }
  }
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    let count = 0;
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (count >= 100) break;
      const lvl = Number.parseInt(k, 10);
      const stars = Number.parseInt(String(v), 10);
      if (Number.isFinite(lvl) && lvl >= 1 && lvl <= 999 && Number.isFinite(stars)) {
        out[String(lvl)] = Math.max(1, Math.min(3, stars));
        count += 1;
      }
    }
  }
  return out;
}

export function sanitizeClaimedChapters(raw: unknown): number[] {
  const set = new Set<number>();
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
    ? raw.split(",")
    : [];
  for (const item of list) {
    const n = Number.parseInt(String(item), 10);
    if (Number.isFinite(n) && n >= 1 && n <= 20) set.add(n);
  }
  return Array.from(set);
}

const SAFE_PLAYER_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export function sanitizePlayerPayload(input: Partial<PlayerProfile>): PlayerProfile | null {
  if (!input.player_id || typeof input.player_id !== "string") return null;
  const playerId = input.player_id.trim();
  if (!SAFE_PLAYER_ID_RE.test(playerId)) return null;

  const clampInt = (val: unknown, min: number, max: number, fallback: number) => {
    const n = typeof val === "number" ? Math.floor(val) : Number.parseInt(String(val), 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  const unlockedCannons = sanitizeCannonList(input.unlocked_cannons);
  const equippedCannon = sanitizeCannon(input.equipped_cannon);
  if (!unlockedCannons.includes(equippedCannon)) unlockedCannons.push(equippedCannon);

  const unlockedSkins = sanitizeSkinList(input.unlocked_skins);
  const equippedSkin = sanitizeSkin(input.equipped_skin);
  if (!unlockedSkins.includes(equippedSkin)) unlockedSkins.push(equippedSkin);

  const unlockedHeroes = sanitizeHeroList(input.unlocked_heroes);
  const equippedHero = sanitizeHero(input.equipped_hero);
  if (!unlockedHeroes.includes(equippedHero)) unlockedHeroes.push(equippedHero);

  return {
    player_id: playerId,
    username: sanitizeUsername(input.username),
    avatar: sanitizeAvatar(input.avatar),
    current_level: clampInt(input.current_level, 1, 999, 1),
    mob_level: clampInt(input.mob_level, 1, 999, 1),
    king_level: clampInt(input.king_level, 1, 999, 1),
    coins: clampInt(input.coins, 0, 50_000_000, 0),
    high_score: clampInt(input.high_score, 0, 50_000_000, 0),
    mob_high_score: clampInt(input.mob_high_score, 0, 50_000_000, 0),
    king_high_score: clampInt(input.king_high_score, 0, 50_000_000, 0),
    upgrade_squad: clampInt(input.upgrade_squad, 1, 200, 1),
    upgrade_income: clampInt(input.upgrade_income, 1, 200, 1),
    upgrade_power: clampInt(input.upgrade_power, 1, 200, 1),
    games_played: clampInt(input.games_played, 0, 999_999, 0),
    total_wins: clampInt(input.total_wins, 0, 999_999, 0),
    equipped_cannon: equippedCannon,
    unlocked_cannons: unlockedCannons,
    equipped_skin: equippedSkin,
    unlocked_skins: unlockedSkins,
    equipped_hero: equippedHero,
    unlocked_heroes: unlockedHeroes,
    level_stars: sanitizeLevelStars(input.level_stars),
    claimed_chapters: sanitizeClaimedChapters(input.claimed_chapters),
    updated_at: new Date().toISOString(),
  };
}
