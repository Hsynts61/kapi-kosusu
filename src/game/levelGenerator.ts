import type {
  BonusStair,
  BossEncounter,
  CoinItem,
  GateOption,
  GatePair,
  LevelData,
  LevelTheme,
  MiniPatrol,
  MysteryBoxItem,
  MysteryRewardKind,
  Obstacle,
  PowerUpItem,
  SceneryProp,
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
    propPrimary: "#16a34a",
    propSecondary: "#4ade80",
  },
  {
    name: "Gün Batımı Kanyonu",
    skyTop: "#ea580c",
    skyBottom: "#fed7aa",
    horizonGlow: "#fef3c7",
    roadMain: "#f8fafc",
    roadEdge: "#fb923c",
    roadStripe: "#e2e8f0",
    accent: "#c2410c",
    propPrimary: "#b45309",
    propSecondary: "#f59e0b",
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
    propPrimary: "#0d9488",
    propSecondary: "#34d399",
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
    propPrimary: "#ca8a04",
    propSecondary: "#fde047",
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
    propPrimary: "#0284c7",
    propSecondary: "#22d3ee",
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

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePositiveGate(
  rng: () => number,
  level: number,
  stageRatio: number
): GateOption {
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
  const val = Math.max(5, Math.round((6 + level * 1.4 + rng() * 10) / 5) * 5);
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
  if (roll < 0.4) {
    outcome = { op: "mul", value: 2, label: "x2!", isPositive: true };
  } else if (roll < 0.86) {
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

  // Slower, tactical, comfortable pacing (~40% slower than before so gates & hazards are fun to read)
  const length = Math.min(390, 185 + (level - 1) * 11);
  const speed = Math.min(22.5, 12.6 + (level - 1) * 0.42);

  const gates: GatePair[] = [];
  const obstacles: Obstacle[] = [];
  const coins: CoinItem[] = [];
  const powerUps: PowerUpItem[] = [];
  const mysteryBoxes: MysteryBoxItem[] = [];
  const patrols: MiniPatrol[] = [];
  const scenery: SceneryProp[] = [];

  const mysteryPool: MysteryRewardKind[] = [
    "squad_burst",
    "power_boost",
    "gold_rain",
    "shield",
    "magnet",
    "double_squad",
  ];

  let nextId = 1;

  // Roadside 2.5D scenery props on both sides of the track
  const sceneryKinds: SceneryProp["kind"][] =
    (level - 1) % 5 === 4 ? ["pylon", "crystal"] : ["tree", "pylon"];
  for (let sz = 10; sz < length + 75; sz += 14) {
    const kind = sceneryKinds[Math.floor(rng() * sceneryKinds.length)];
    scenery.push({
      id: nextId++,
      z: sz + (rng() - 0.5) * 3,
      side: -1,
      offsetOut: 1.42 + rng() * 0.45,
      kind,
      scale: 0.85 + rng() * 0.45,
    });
    scenery.push({
      id: nextId++,
      z: sz + 4 + (rng() - 0.5) * 3,
      side: 1,
      offsetOut: 1.42 + rng() * 0.45,
      kind,
      scale: 0.85 + rng() * 0.45,
    });
  }

  // Spacious gate pairs so player has ~2.3–2.7 seconds per decision
  const gateSpacing = Math.max(28, 34 - Math.min(6, level * 0.22));
  const startZ = 32;
  const endZ = length - 32;

  let gateIndex = 0;
  for (let z = startZ; z <= endZ; z += gateSpacing) {
    const stageRatio = (z - startZ) / Math.max(1, endZ - startZ);
    const leftIsGood = rng() < 0.5;

    let goodGate = makePositiveGate(rng, level, stageRatio);
    let otherGate: GateOption;

    if (level >= 3 && rng() < 0.25) {
      otherGate = makeMysteryGate(rng, level);
    } else if (rng() < 0.3) {
      otherGate = makePositiveGate(rng, level, stageRatio);
      if (otherGate.label === goodGate.label) {
        otherGate = makeNegativeGate(rng, level);
      }
    } else {
      otherGate = makeNegativeGate(rng, level);
    }

    if (level === 1 && gateIndex === 0) {
      goodGate = { op: "add", value: 10, label: "+10", isPositive: true };
      otherGate = { op: "mul", value: 2, label: "x2", isPositive: true };
    }

    const canMove =
      level >= 3 &&
      stageRatio > 0.2 &&
      rng() < Math.min(0.6, 0.2 + level * 0.028);

    gates.push({
      id: nextId++,
      z,
      left: leftIsGood ? goodGate : otherGate,
      right: leftIsGood ? otherGate : goodGate,
      moving: canMove,
      moveSpeed: 1.1 + rng() * 0.9,
      movePhase: rng() * Math.PI * 2,
      moveAmp: canMove ? 0.22 + rng() * 0.14 : 0,
      offsetX: 0,
      triggered: false,
    });

    const midZ = z + gateSpacing * 0.5;
    if (midZ < endZ + 8) {
      // Spawn a ? Mystery Crate occasionally (guaranteed early in every level!)
      if (gateIndex === 0 || (gateIndex > 1 && rng() < 0.34)) {
        const rewardRoll = rng();
        const reward: MysteryRewardKind =
          rewardRoll < 0.1
            ? "double_squad"
            : mysteryPool[Math.floor(rng() * (mysteryPool.length - 1))];
        mysteryBoxes.push({
          id: nextId++,
          z: z + gateSpacing * 0.28,
          x: (rng() - 0.5) * 1.1,
          reward,
          collected: false,
          bobPhase: rng() * Math.PI * 2,
        });
      } else if (
        (gateIndex === 1 && level === 1) ||
        (gateIndex > 0 && rng() < 0.26)
      ) {
        const puKind = rng() < 0.52 ? "shield" : "magnet";
        powerUps.push({
          id: nextId++,
          kind: puKind,
          z: z + gateSpacing * 0.3,
          x: (rng() - 0.5) * 1.05,
          collected: false,
          bobPhase: rng() * Math.PI * 2,
        });
      }

      // Spawn a Mid-Track Mini Enemy Patrol (starting level 2, or late level 1)
      const spawnPatrol =
        (level >= 2 || gateIndex >= 2) && rng() < 0.32;

      if (spawnPatrol) {
        const patrolX = rng() < 0.5 ? -0.45 : 0.45;
        const patrolCount = Math.max(
          4,
          Math.round(4 + level * 1.15 + rng() * (4 + level * 0.5))
        );
        patrols.push({
          id: nextId++,
          z: midZ,
          x: patrolX,
          count: patrolCount,
          initialCount: patrolCount,
          rewardCoins: Math.round(6 + level * 2),
          defeated: false,
        });

        // Put a tempting gold coin trail on the opposite or behind the patrol
        const trailX = -patrolX;
        for (let c = 0; c < 4; c++) {
          coins.push({
            id: nextId++,
            z: midZ - 4 + c * 2.8,
            x: trailX,
            value: 2 + Math.floor(level / 4),
            collected: false,
            bobPhase: c * 0.6,
          });
        }
      } else {
        // Place Obstacles (saw, barrel, wall, or new spiked roller)
        const obsChance =
          level === 1 ? 0.5 : Math.min(0.88, 0.58 + level * 0.025);
        if (rng() < obsChance) {
          const obsRoll = rng();
          if (obsRoll < 0.3) {
            const movingSaw = level >= 2 && rng() < 0.65;
            const baseX = movingSaw ? 0 : rng() < 0.5 ? -0.45 : 0.45;
            obstacles.push({
              id: nextId++,
              kind: "saw",
              z: midZ,
              x: baseX,
              baseX,
              width: 0.34,
              damage: Math.max(4, Math.round(4 + level * 0.8)),
              moving: movingSaw,
              moveSpeed: 1.45 + rng() * 0.95,
              moveAmp: movingSaw ? 0.56 : 0,
              movePhase: rng() * Math.PI * 2,
              spinAngle: 0,
              triggered: false,
              hitCooldown: 0,
            });
          } else if (obsRoll < 0.55) {
            // Spiked Roller
            const side = rng() < 0.5 ? -0.42 : 0.42;
            const movingRoller = level >= 3 && rng() < 0.5;
            obstacles.push({
              id: nextId++,
              kind: "roller",
              z: midZ,
              x: side,
              baseX: movingRoller ? 0 : side,
              width: 0.46,
              damage: Math.max(5, Math.round(5 + level * 0.9)),
              moving: movingRoller,
              moveSpeed: 1.35 + rng() * 0.7,
              moveAmp: movingRoller ? 0.44 : 0,
              movePhase: rng() * Math.PI * 2,
              spinAngle: 0,
              triggered: false,
              hitCooldown: 0,
            });
          } else if (obsRoll < 0.8) {
            // Explosive Barrel(s)
            const barrelX = (rng() - 0.5) * 1.1;
            obstacles.push({
              id: nextId++,
              kind: "barrel",
              z: midZ,
              x: barrelX,
              baseX: barrelX,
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
            if (level >= 4 && rng() < 0.48) {
              const secondX = barrelX > 0 ? barrelX - 0.72 : barrelX + 0.72;
              obstacles.push({
                id: nextId++,
                kind: "barrel",
                z: midZ + 3,
                x: Math.max(-0.76, Math.min(0.76, secondX)),
                baseX: Math.max(-0.76, Math.min(0.76, secondX)),
                width: 0.28,
                damage: Math.max(5, Math.round(5 + level * 0.95)),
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
            // Narrowing Wall Barrier
            const side = rng() < 0.5 ? -0.52 : 0.52;
            obstacles.push({
              id: nextId++,
              kind: "wall",
              z: midZ,
              x: side,
              baseX: side,
              width: 0.5,
              damage: Math.max(5, Math.round(5 + level * 0.85)),
              moving: level >= 6 && rng() < 0.4,
              moveSpeed: 1.3,
              moveAmp: 0.2,
              movePhase: rng() * Math.PI * 2,
              spinAngle: 0,
              triggered: false,
              hitCooldown: 0,
            });
          }
        }

        // Coin arc along the track
        const coinLane = (rng() - 0.5) * 1.1;
        const coinCount = 5 + Math.floor(rng() * 3);
        for (let c = 0; c < coinCount; c++) {
          const cz = z + 6 + c * 2.8;
          if (cz < length - 16) {
            coins.push({
              id: nextId++,
              z: cz,
              x: Math.max(
                -0.75,
                Math.min(0.75, coinLane + Math.sin(c * 0.65) * 0.16)
              ),
              value: 2 + Math.floor(level / 4),
              collected: false,
              bobPhase: c * 0.55,
            });
          }
        }
      }
    }

    gateIndex++;
  }

  const isBoss = level % 3 === 0 || level === 20;
  const baseEnemyPower = Math.round(14 + Math.pow(level, 1.36) * 6.2);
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

  const stairDefs = [
    { multiplier: 1.5, label: "x1.5", color: "#22c55e" },
    { multiplier: 2, label: "x2", color: "#06b6d4" },
    { multiplier: 3, label: "x3", color: "#f59e0b" },
    { multiplier: 5, label: "x5", color: "#f43f5e" },
  ];

  const bonusStairs: BonusStair[] = stairDefs.map((s, idx) => ({
    index: idx,
    z: length + 18 + idx * 15,
    multiplier: s.multiplier,
    label: s.label,
    color: s.color,
    unitCost: Math.max(3, Math.round((idx + 1) * (3 + level * 0.45))),
    reached: false,
  }));

  const baseReward = Math.round(40 + level * 15);

  return {
    levelNumber: level,
    isEndless,
    theme,
    length,
    speed,
    gates,
    obstacles,
    coins,
    powerUps,
    mysteryBoxes,
    patrols,
    scenery,
    encounter,
    bonusStairs,
    baseReward,
  };
}
