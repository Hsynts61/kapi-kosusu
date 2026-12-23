export type BiomeId = "desert" | "ice" | "lava" | "cyber";

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  skyColor: number;
  fogColor: number;
  ambientColor: number;
  sunColor: number;
  groundColor: number;
  roadBase: string;
  roadStripe: string;
  railColor: number;
  propPrimary: number;
  propSecondary: number;
  slippery: boolean; // Ice biome makes lateral movement slightly slidey!
  bossName: string;
  bossColor: number;
  bossAccent: number;
}

export const BIOMES: BiomeConfig[] = [
  {
    id: "desert",
    name: "Çöl Kanyonu",
    skyColor: 0x38bdf8,
    fogColor: 0xfde68a,
    ambientColor: 0xfff7ed,
    sunColor: 0xfffbeb,
    groundColor: 0xd6a674,
    roadBase: "#64748b",
    roadStripe: "#f8fafc",
    railColor: 0xf59e0b,
    propPrimary: 0x15803d,
    propSecondary: 0xb45309,
    slippery: false,
    bossName: "KANYON TİTANI",
    bossColor: 0xdc2626,
    bossAccent: 0xfacc15,
  },
  {
    id: "ice",
    name: "Buzul Kalesi",
    skyColor: 0x0284c7,
    fogColor: 0xbae6fd,
    ambientColor: 0xe0f2fe,
    sunColor: 0xffffff,
    groundColor: 0x93c5fd,
    roadBase: "#cbd5e1",
    roadStripe: "#38bdf8",
    railColor: 0x38bdf8,
    propPrimary: 0x7dd3fc,
    propSecondary: 0xe0f2fe,
    slippery: true,
    bossName: "BUZ DEVİ",
    bossColor: 0x1d4ed8,
    bossAccent: 0x67e8f9,
  },
  {
    id: "lava",
    name: "Lav Yanardağı",
    skyColor: 0x451a03,
    fogColor: 0x9a3412,
    ambientColor: 0xffedd5,
    sunColor: 0xfb923c,
    groundColor: 0x7c2d12,
    roadBase: "#334155",
    roadStripe: "#f97316",
    railColor: 0xf97316,
    propPrimary: 0xef4444,
    propSecondary: 0xfacc15,
    slippery: false,
    bossName: "LAV LORDİ",
    bossColor: 0x991b1b,
    bossAccent: 0xf97316,
  },
  {
    id: "cyber",
    name: "Siber Şehir",
    skyColor: 0x090d1f,
    fogColor: 0x1e1b4b,
    ambientColor: 0xcffafe,
    sunColor: 0x38bdf8,
    groundColor: 0x0f172a,
    roadBase: "#1e293b",
    roadStripe: "#22d3ee",
    railColor: 0x06b6d4,
    propPrimary: 0x06b6d4,
    propSecondary: 0xf43f5e,
    slippery: false,
    bossName: "SİBER İMPARATOR",
    bossColor: 0x4c1d95,
    bossAccent: 0x22d3ee,
  },
];

export function getBiomeForLevel(levelNumber: number): BiomeConfig {
  const lvl = Math.max(1, Math.floor(levelNumber));
  // Levels 1-5 Desert, 6-10 Ice, 11-15 Lava, 16-20 Cyber, then cycles every 5 levels in Endless!
  const chapterIndex = Math.floor((lvl - 1) / 5) % BIOMES.length;
  return BIOMES[chapterIndex];
}

export interface WeaponTierDef {
  tier: 1 | 2 | 3 | 4;
  name: string;
  fireInterval: number; // seconds between volleys
  projectiles: 1 | 2 | 3;
  spreadAngle: number;
  damage: number;
  bulletColor: number;
  bulletScale: number;
  isLaser: boolean;
}

export const WEAPON_TIERS: WeaponTierDef[] = [
  {
    tier: 1,
    name: "Tabanca",
    fireInterval: 0.34,
    projectiles: 1,
    spreadAngle: 0,
    damage: 1.0,
    bulletColor: 0xfde047,
    bulletScale: 1.0,
    isLaser: false,
  },
  {
    tier: 2,
    name: "Taarruz Tüfeği",
    fireInterval: 0.22,
    projectiles: 2,
    spreadAngle: 0.04,
    damage: 1.35,
    bulletColor: 0x38bdf8,
    bulletScale: 1.15,
    isLaser: false,
  },
  {
    tier: 3,
    name: "3'lü Pompalı",
    fireInterval: 0.25,
    projectiles: 3,
    spreadAngle: 0.14,
    damage: 1.6,
    bulletColor: 0xfb923c,
    bulletScale: 1.3,
    isLaser: false,
  },
  {
    tier: 4,
    name: "Lazer Topu",
    fireInterval: 0.17,
    projectiles: 3,
    spreadAngle: 0.08,
    damage: 2.3,
    bulletColor: 0x22d3ee,
    bulletScale: 1.5,
    isLaser: true,
  },
];

export function getWeaponTier(tier: number): WeaponTierDef {
  const idx = Math.max(0, Math.min(WEAPON_TIERS.length - 1, Math.floor(tier) - 1));
  return WEAPON_TIERS[idx];
}
