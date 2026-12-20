import type {
  BonusStair,
  BossEncounter,
  CoinItem,
  GateOption,
  GatePair,
  LevelData,
  LevelTheme,
  Obstacle,
} from "./types";

const THEMES: LevelTheme[] = [
  {
    name: "Güneşli Vadi",
    skyTop: "#0ea5e9",
    skyBottom: "#bae6fd",
    horizonGlow: "#fef08a",
    roadMain: "#f1f5f9",
    roadEdge: "#38bdf8",
    roadStripe: "#cbd5e1",
    accent: "#0284c7",
  },
  {
    name: "Gün Batımı Kanyonu",
    skyTop: "#f97316",
    skyBottom: "#fed7aa",
    horizonGlow: "#fef3c7",
    roadMain: "#f8fafc",
    roadEdge: "#fb923c",
    roadStripe: "#e2e8f0",
    accent: "#ea580c",
  },
  {
    name: "Zümrüt Sahil",
    skyTop: "#059669",
    skyBottom: "#a7f3d0",
    horizonGlow: "#ecfdf5",
    roadMain: "#f1f5f9",
    roadEdge: "#10b981",
    roadStripe: "#cbd5e1",
    accent: "#047857",
  },
  {
    name: "Altın Çöl",
    skyTop: "#d97706",
    skyBottom: "#fde68a",
    horizonGlow: "#fffbeb",
    roadMain: "#fafaf9",
    roadEdge: "#f59e0b",
    roadStripe: "#e7e5e4",
    accent: "#b45309",
  },
  {
    name: "Gece Arenası",
    skyTop: "#0f172a",
    skyBottom: "#1e3a5f",
    horizonGlow: "#38bdf8",
    roadMain: "#e2e8f0",
    roadEdge: "#06b6d4",
    roadStripe: "#94a3b8",
    accent: "#0891b2",
  },
];

const BOSS_NAMES = [
  "DEV MUHAFIZ",
  "DEMİR TİTAN",
  "KIZIL KOMUTAN",
  "FIRTINANIN KRALI",
  "ÇELİK DEV",
  "ALTIN GOLEM",
  "SONSUZ İMPARATOR",
];

// Deterministic PRNG (Mulberry32) so each level has a consistent handcrafted feel
function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePositiveGate(rng: () => number, level: number, stageRatio: number): GateOption {
  const allowMul = level >= 2 || stageRatio > 0.35;
  const r = rng();

  if (allowMul && r < 0.36) {
    const mulVal = level >= 6 && rng() < 0.28 ? 3 : 2;
    return {
      op: "mul",
      value: mulVal,
      label: `x${mulVal}`,
      isPositive: true,
    };
  }

  const base = 5 + Math.floor(level * 1.4);
  const variance = Math.floor(rng() * (8 + level * 1.2));
  const val = Math.max(4, Math.round((base + variance) / 5) * 5 || 5);
  return {
    op: "add",
    value: val,
    label: `+${val}`,
    isPositive: true,
  };
}

function makeNegativeGate(rng: () => number, level: number): GateOption {
  const r = rng();
  if (level >= 3 && r < 0.28) {
    return {
      op: "div",
      value: 2,
      label: "÷2",
      isPositive: false,
    };
  }
  const val = Math.max(5, Math.round((6 + level * 1.5 + rng() * 10) / 5) * 5);
  return {
    op: "sub",
    value: val,
    label: `-${val}`,
    isPositive: false,
  };
}

function makeMysteryGate(rng: () => number, level: number): GateOption {
  const roll = rng();
  let outcome: NonNullable<GateOption["mysteryOutcome"]>;
  if (roll < 0.38) {
    outcome = { op: "mul", value: 2, label: "x2!", isPositive: true };
  } else if (roll < 0.84) {
    const bonus = Math.max(15, Math.round((15 + level * 2.5) / 5) * 5);
    outcome = { op: "add", value: bonus, label: `+${bonus}!`, isPositive: true };
  } else {
    const pen = Math.max(5, Math.round((6 + level) / 5) * 5);
    outcome = { op: "sub", value: pen, label: `-${pen}`, isPositive: false };
  }

  return {
    op: "mystery",
    value: 0,
    label: "?",
    isPositive: true,
    isMystery: true,
    mysteryOutcome: outcome,
  };
}

export function generateLevel(levelNumber: number): LevelData {
  const level = Math.max(1, Math.floor(levelNumber));
  const isEndless = level > 20;
  const rng = createRng(level * 7919 + 1337);

  const theme = THEMES[(level - 1) % THEMES.length];

  // Track gets progressively longer and faster
  const length = Math.min(340, 155 + (level - 1) * 9);
  const speed = Math.min(36, 20.5 + (level - 1) * 0.72);

  const gates: GatePair[] = [];
  const obstacles: Obstacle[] = [];
  const coins: CoinItem[] = [];

  let nextId = 1;

  // Generate gate pairs spaced nicely along the track
  const gateSpacing = Math.max(24, 30 - Math.min(6, level * 0.25));
  const startZ = 28;
  const endZ = length - 28;

  for (let z = startZ; z <= endZ; z += gateSpacing) {
    const stageRatio = (z - startZ) / Math.max(1, endZ - startZ);
    const leftIsGood = rng() < 0.5;

    let goodGate = makePositiveGate(rng, level, stageRatio);
    let otherGate: GateOption;

    // Introduce mystery gates from level 4+
    if (level >= 4 && rng() < 0.24) {
      otherGate = makeMysteryGate(rng, level);
    } else if (rng() < 0.28) {
      // Sometimes both gates are positive (smart math choice: e.g. +15 vs x2)
      otherGate = makePositiveGate(rng, level, stageRatio);
      if (otherGate.label === goodGate.label) {
        otherGate = makeNegativeGate(rng, level);
      }
    } else {
      otherGate = makeNegativeGate(rng, level);
    }

    // Make sure level 1 starts super welcoming & gratifying
    if (level === 1 && z === startZ) {
      goodGate = { op: "add", value: 10, label: "+10", isPositive: true };
      otherGate = { op: "mul", value: 2, label: "x2", isPositive: true };
    }

    const canMove = level >= 3 && stageRatio > 0.2 && rng() < Math.min(0.65, 0.22 + level * 0.03);

    gates.push({
      id: nextId++,
      z,
      left: leftIsGood ? goodGate : otherGate,
      right: leftIsGood ? otherGate : goodGate,
      moving: canMove,
      moveSpeed: 1.5 + rng() * 1.4,
      movePhase: rng() * Math.PI * 2,
      moveAmp: canMove ? 0.22 + rng() * 0.14 : 0,
      offsetX: 0,
      triggered: false,
    });

    // Place obstacles or coin arcs between gate pairs
    const midZ = z + gateSpacing * 0.5;
    if (midZ < endZ + 6) {
      const obsChance = level === 1 ? 0.45 : Math.min(0.88, 0.55 + level * 0.025);
      if (rng() < obsChance) {
        const obsRoll = rng();
        if (obsRoll < 0.4) {
          // Spinning saw
          const movingSaw = level >= 2 && rng() < 0.65;
          const baseX = movingSaw ? 0 : (rng() < 0.5 ? -0.45 : 0.45);
          obstacles.push({
            id: nextId++,
            kind: "saw",
            z: midZ,
            x: baseX,
            baseX,
            width: 0.34,
            damage: Math.max(4, Math.round(4 + level * 0.85)),
            moving: movingSaw,
            moveSpeed: 2.1 + rng() * 1.5,
            moveAmp: movingSaw ? 0.58 : 0,
            movePhase: rng() * Math.PI * 2,
            spinAngle: 0,
            triggered: false,
            hitCooldown: 0,
          });
        } else if (obsRoll < 0.72) {
          // Explosive barrel(s)
          const barrelX = (rng() - 0.5) * 1.15;
          obstacles.push({
            id: nextId++,
            kind: "barrel",
            z: midZ,
            x: barrelX,
            baseX: barrelX,
            width: 0.28,
            damage: Math.max(5, Math.round(5 + level * 1.1)),
            moving: false,
            moveSpeed: 0,
            moveAmp: 0,
            movePhase: 0,
            spinAngle: 0,
            triggered: false,
            hitCooldown: 0,
          });
          if (level >= 5 && rng() < 0.45) {
            const secondX = barrelX > 0 ? barrelX - 0.75 : barrelX + 0.75;
            obstacles.push({
              id: nextId++,
              kind: "barrel",
              z: midZ + 2.5,
              x: Math.max(-0.78, Math.min(0.78, secondX)),
              baseX: Math.max(-0.78, Math.min(0.78, secondX)),
              width: 0.28,
              damage: Math.max(5, Math.round(5 + level * 1.0)),
              moving: false,
              moveSpeed: 0,
              moveAmp: 0,
              movePhase: 0,
              spinAngle: 0,
              triggered: false,
              hitCooldown: 0,
            });
          }
        } else {
          // Narrowing wall barrier on one side
          const side = rng() < 0.5 ? -0.52 : 0.52;
          obstacles.push({
            id: nextId++,
            kind: "wall",
            z: midZ,
            x: side,
            baseX: side,
            width: 0.52,
            damage: Math.max(5, Math.round(5 + level * 0.9)),
            moving: level >= 7 && rng() < 0.4,
            moveSpeed: 1.8,
            moveAmp: 0.2,
            movePhase: rng() * Math.PI * 2,
            spinAngle: 0,
            triggered: false,
            hitCooldown: 0,
          });
        }
      }

      // Add a gratifying arc of gold coins
      const coinLane = (rng() - 0.5) * 1.1;
      const coinCount = 4 + Math.floor(rng() * 3);
      for (let c = 0; c < coinCount; c++) {
        const cz = z + 5 + c * 2.6;
        if (cz < length - 14) {
          coins.push({
            id: nextId++,
            z: cz,
            x: Math.max(-0.75, Math.min(0.75, coinLane + Math.sin(c * 0.7) * 0.16)),
            value: 2 + Math.floor(level / 4),
            collected: false,
            bobPhase: c * 0.6,
          });
        }
      }
    }
  }

  // Boss every 3rd level (3, 6, 9, ...) and level 20
  const isBoss = level % 3 === 0 || level === 20;
  const baseEnemyPower = Math.round(14 + Math.pow(level, 1.38) * 6.5);
  const encounterHp = isBoss ? Math.round(baseEnemyPower * 1.25) : baseEnemyPower;

  const encounter: BossEncounter = {
    z: length,
    isBoss,
    name: isBoss
      ? BOSS_NAMES[Math.floor((level / 3) % BOSS_NAMES.length)]
      : "DÜŞMAN ORDUSU",
    maxHp: encounterHp,
    hp: encounterHp,
    enemyCount: isBoss ? 1 : Math.min(90, encounterHp),
    initialEnemyCount: isBoss ? 1 : Math.min(90, encounterHp),
  };

  // Bonus multiplier stairs beyond the boss
  const stairDefs = [
    { multiplier: 1.5, label: "x1.5", color: "#22c55e" },
    { multiplier: 2, label: "x2", color: "#06b6d4" },
    { multiplier: 3, label: "x3", color: "#f59e0b" },
    { multiplier: 5, label: "x5", color: "#f43f5e" },
  ];

  const bonusStairs: BonusStair[] = stairDefs.map((s, idx) => ({
    index: idx,
    z: length + 18 + idx * 14,
    multiplier: s.multiplier,
    label: s.label,
    color: s.color,
    unitCost: Math.max(3, Math.round((idx + 1) * (3 + level * 0.5))),
    reached: false,
  }));

  const baseReward = Math.round(35 + level * 14);

  return {
    levelNumber: level,
    isEndless,
    theme,
    length,
    speed,
    gates,
    obstacles,
    coins,
    encounter,
    bonusStairs,
    baseReward,
  };
}
