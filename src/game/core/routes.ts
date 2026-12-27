/**
 * Centralized multi-route & path topology generator for all 3 game modes:
 * - Runner 3D: Classic Highway, S-Curve Canyon, Split Twin Bridges, Chokepoint Gauntlet, Zigzag Siege
 * - Mob Control 3D: Open Arena, Twin Lanes, Center Island Flank, S-Baffle Maze, Triple Siege Lanes
 * - King Defense 3D: Single Valley, Dual Valley Lanes, Serpentine River, North Flank Bridge, Triple Pincer
 *
 * Designed around the "sweet spot" fairness rule: progressive tactical difficulty
 * that is never impossible and never trivial.
 */

export type RunnerRouteId =
  | "classic"
  | "s_curve"
  | "split_bridge"
  | "chokepoint"
  | "zigzag";

export interface RunnerRouteProfile {
  id: RunnerRouteId;
  nameTr: string;
  nameEn: string;
  curveAmp: number;
  curveFreq: number;
  baseHalfWidth: number;
  minHalfWidth: number;
  hasSplitGap: boolean;
  gapHalfWidth: number;
  /** Z range (negative values) where split gap or chokepoint is active */
  featureStartZ: number;
  featureEndZ: number;
  /** Gentle difficulty fairness multiplier (keeps harder layouts fair) */
  enemyHpScale: number;
}

export function getRunnerRouteForLevel(
  levelNumber: number,
  trackLength: number
): RunnerRouteProfile {
  const lvl = Math.max(1, Math.floor(levelNumber));
  const tier = Math.min(1, (lvl - 1) / 18); // 0..1 smooth progression

  let id: RunnerRouteId;
  if (lvl <= 1) {
    id = "classic";
  } else {
    const cycle: RunnerRouteId[] = [
      "s_curve",
      "split_bridge",
      "chokepoint",
      "zigzag",
      "s_curve",
      "split_bridge",
    ];
    id = cycle[(lvl - 2) % cycle.length];
  }

  const featureStartZ = -Math.round(trackLength * 0.24);
  const featureEndZ = -Math.round(trackLength * 0.78);

  switch (id) {
    case "classic":
      return {
        id,
        nameTr: "Klasik Otoban",
        nameEn: "Classic Highway",
        curveAmp: 0,
        curveFreq: 0,
        baseHalfWidth: 4.2,
        minHalfWidth: 4.2,
        hasSplitGap: false,
        gapHalfWidth: 0,
        featureStartZ,
        featureEndZ,
        enemyHpScale: 1.0,
      };
    case "s_curve":
      return {
        id,
        nameTr: "S-Virajlı Kanyon",
        nameEn: "S-Curve Canyon",
        curveAmp: Number((1.65 + tier * 1.15).toFixed(2)),
        curveFreq: Number((0.036 + tier * 0.012).toFixed(4)),
        baseHalfWidth: 4.2,
        minHalfWidth: 3.9,
        hasSplitGap: false,
        gapHalfWidth: 0,
        featureStartZ,
        featureEndZ,
        enemyHpScale: 0.96,
      };
    case "split_bridge":
      return {
        id,
        nameTr: "Çift Köprü Ayrımı",
        nameEn: "Twin Split Bridges",
        curveAmp: Number((0.45 + tier * 0.45).toFixed(2)),
        curveFreq: 0.028,
        baseHalfWidth: 4.45,
        minHalfWidth: 4.35,
        hasSplitGap: true,
        gapHalfWidth: Number((0.78 + tier * 0.22).toFixed(2)),
        featureStartZ,
        featureEndZ,
        enemyHpScale: 0.93,
      };
    case "chokepoint":
      return {
        id,
        nameTr: "Daralan Geçitler",
        nameEn: "Narrow Chokepoints",
        curveAmp: Number((0.85 + tier * 0.65).toFixed(2)),
        curveFreq: 0.042,
        baseHalfWidth: 4.2,
        minHalfWidth: Number((2.85 - tier * 0.35).toFixed(2)),
        hasSplitGap: false,
        gapHalfWidth: 0,
        featureStartZ,
        featureEndZ,
        enemyHpScale: 0.94,
      };
    case "zigzag":
      return {
        id,
        nameTr: "Zikzak Kuşatma",
        nameEn: "Zigzag Gauntlet",
        curveAmp: Number((2.1 + tier * 1.1).toFixed(2)),
        curveFreq: Number((0.052 + tier * 0.014).toFixed(4)),
        baseHalfWidth: 4.1,
        minHalfWidth: Number((3.15 - tier * 0.3).toFixed(2)),
        hasSplitGap: false,
        gapHalfWidth: 0,
        featureStartZ,
        featureEndZ,
        enemyHpScale: 0.92,
      };
  }
}

/**
 * Smooth continuous road centerline X at world Z (Z goes negative as player runs forward).
 * Always returns 0 near start (z > -12) and smoothly flattens near boss arena.
 */
export function sampleRunnerRoadCenter(
  route: RunnerRouteProfile,
  z: number,
  trackLength: number
): number {
  if (route.curveAmp <= 0.01) return 0;
  const dist = Math.max(0, -z);
  // Smooth fade-in after start and fade-out before boss arena
  const fadeIn = Math.min(1, Math.max(0, (dist - 10) / 18));
  const fadeOut = Math.min(1, Math.max(0, (trackLength - 14 - dist) / 22));
  const envelope = fadeIn * fadeOut;
  if (envelope <= 0.001) return 0;

  if (route.id === "zigzag") {
    // Rounded triangle-like wave for crisp yet navigable zigzag turns
    const s = Math.sin(dist * route.curveFreq);
    const shaped = Math.sign(s) * Math.pow(Math.abs(s), 0.72);
    return shaped * route.curveAmp * envelope;
  }
  return Math.sin(dist * route.curveFreq) * route.curveAmp * envelope;
}

/**
 * Smooth road half-width at world Z.
 */
export function sampleRunnerRoadHalfWidth(
  route: RunnerRouteProfile,
  z: number,
  trackLength: number
): number {
  if (route.baseHalfWidth === route.minHalfWidth) return route.baseHalfWidth;
  const dist = Math.max(0, -z);
  const fadeIn = Math.min(1, Math.max(0, (dist - 14) / 16));
  const fadeOut = Math.min(1, Math.max(0, (trackLength - 18 - dist) / 20));
  const env = fadeIn * fadeOut;
  if (env <= 0.001) return route.baseHalfWidth;

  // Periodic narrowing pulses along the highway
  const squeeze = 0.5 + 0.5 * Math.sin(dist * 0.085 - Math.PI * 0.5);
  return route.baseHalfWidth - (route.baseHalfWidth - route.minHalfWidth) * squeeze * env;
}

/**
 * Returns true if the central split-bridge chasm is active at world Z.
 */
export function isRunnerSplitGapAt(route: RunnerRouteProfile, z: number): boolean {
  if (!route.hasSplitGap) return false;
  return z <= route.featureStartZ && z >= route.featureEndZ;
}

// ============================================================================
// MOB CONTROL 3D (ORDU TOPU 3D) — ARENA BARRIER & CORRIDOR TOPOLOGIES
// ============================================================================

export type MobArenaId =
  | "open"
  | "twin_lanes"
  | "center_island"
  | "staggered_baffles"
  | "triple_lanes";

export interface ArenaBarrier {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
}

export interface MobArenaProfile {
  id: MobArenaId;
  nameTr: string;
  nameEn: string;
  barriers: ArenaBarrier[];
  spawnLaneXs: number[];
  fortressHpScale: number;
}

export function getMobArenaForLevel(levelNumber: number): MobArenaProfile {
  const lvl = Math.max(1, Math.floor(levelNumber));
  let id: MobArenaId;
  if (lvl <= 1) {
    id = "open";
  } else {
    const cycle: MobArenaId[] = [
      "twin_lanes",
      "center_island",
      "staggered_baffles",
      "triple_lanes",
    ];
    id = cycle[(lvl - 2) % cycle.length];
  }

  switch (id) {
    case "open":
      return {
        id,
        nameTr: "Açık Kanyon",
        nameEn: "Open Canyon",
        barriers: [],
        spawnLaneXs: [-2.4, 0, 2.4],
        fortressHpScale: 1.0,
      };
    case "twin_lanes":
      return {
        id,
        nameTr: "İkiz Koridor",
        nameEn: "Twin Corridors",
        barriers: [{ x: 0, z: -1.5, halfW: 0.58, halfD: 5.4, height: 1.55 }],
        spawnLaneXs: [-2.45, 2.45],
        fortressHpScale: 0.96,
      };
    case "center_island":
      return {
        id,
        nameTr: "Merkez Kale Adası",
        nameEn: "Center Bastion",
        barriers: [
          { x: 0, z: -2.2, halfW: 1.45, halfD: 2.1, height: 1.85 },
          { x: -3.55, z: 3.1, halfW: 0.95, halfD: 0.55, height: 1.3 },
          { x: 3.55, z: 3.1, halfW: 0.95, halfD: 0.55, height: 1.3 },
        ],
        spawnLaneXs: [-2.75, 2.75],
        fortressHpScale: 0.94,
      };
    case "staggered_baffles":
      return {
        id,
        nameTr: "S-Bariyer Labirenti",
        nameEn: "S-Baffle Maze",
        barriers: [
          { x: -1.55, z: -4.2, halfW: 2.25, halfD: 0.55, height: 1.5 },
          { x: 1.55, z: 1.3, halfW: 2.25, halfD: 0.55, height: 1.5 },
        ],
        spawnLaneXs: [-2.8, 2.4],
        fortressHpScale: 0.92,
      };
    case "triple_lanes":
      return {
        id,
        nameTr: "Üçlü Kuşatma Şeridi",
        nameEn: "Triple Siege Lanes",
        barriers: [
          { x: -1.65, z: -1.6, halfW: 0.36, halfD: 4.8, height: 1.45 },
          { x: 1.65, z: -1.6, halfW: 0.36, halfD: 4.8, height: 1.45 },
        ],
        spawnLaneXs: [-3.15, 0, 3.15],
        fortressHpScale: 0.91,
      };
  }
}

/**
 * Resolves smooth sliding collision against arena barriers so neither blue nor red units get stuck.
 */
export function resolveBarrierSlide(
  x: number,
  z: number,
  unitRadius: number,
  barriers: ArenaBarrier[],
  arenaHalfW: number
): { x: number; z: number; hit: boolean } {
  let nx = x;
  let nz = z;
  let hit = false;

  for (const b of barriers) {
    const padW = b.halfW + unitRadius;
    const padD = b.halfD + unitRadius;
    const dx = nx - b.x;
    const dz = nz - b.z;
    if (Math.abs(dx) < padW && Math.abs(dz) < padD) {
      hit = true;
      const penX = padW - Math.abs(dx);
      const penZ = padD - Math.abs(dz);
      if (penX <= penZ + 0.18) {
        // Prefer lateral slide around barrier so units keep advancing toward their target
        const dir = dx >= 0 ? 1 : -1;
        nx = b.x + dir * padW;
      } else {
        const dir = dz >= 0 ? 1 : -1;
        nz = b.z + dir * padD;
      }
    }
  }

  nx = Math.max(-arenaHalfW + 0.45, Math.min(arenaHalfW - 0.45, nx));
  return { x: nx, z: nz, hit };
}

// ============================================================================
// KING DEFENSE 3D (KRAL SAVUNMASI 3D) — MULTI-LANE INVASION ROUTES
// ============================================================================

export type KingRouteId =
  | "single_valley"
  | "dual_lanes"
  | "serpentine"
  | "flank_bridge"
  | "pincer_assault";

export interface RouteWaypoint {
  x: number;
  z: number;
}

export interface KingRouteProfile {
  id: KingRouteId;
  nameTr: string;
  nameEn: string;
  lanes: RouteWaypoint[][];
  hasNorthBridge: boolean;
  /** Slight enemy HP scaling so multi-lane levels stay challenging yet fair */
  enemyHpScale: number;
  bonusStartGold: number;
}

export function getKingRouteForLevel(levelNumber: number): KingRouteProfile {
  const lvl = Math.max(1, Math.floor(levelNumber));
  let id: KingRouteId;
  if (lvl <= 1) {
    id = "single_valley";
  } else {
    const cycle: KingRouteId[] = [
      "dual_lanes",
      "serpentine",
      "flank_bridge",
      "pincer_assault",
    ];
    id = cycle[(lvl - 2) % cycle.length];
  }

  switch (id) {
    case "single_valley":
      return {
        id,
        nameTr: "Klasik Vadi Yolu",
        nameEn: "Classic Valley Pass",
        lanes: [
          [
            { x: 4.9, z: -14.2 },
            { x: 4.9, z: -4.0 },
            { x: 4.9, z: 5.0 },
            { x: 4.9, z: 10.6 },
          ],
        ],
        hasNorthBridge: false,
        enemyHpScale: 1.0,
        bonusStartGold: 0,
      };
    case "dual_lanes":
      return {
        id,
        nameTr: "Çift Şeritli Vadi",
        nameEn: "Dual Valley Lanes",
        lanes: [
          [
            { x: 3.85, z: -14.2 },
            { x: 3.85, z: -2.5 },
            { x: 4.2, z: 6.5 },
            { x: 4.7, z: 10.6 },
          ],
          [
            { x: 6.15, z: -14.2 },
            { x: 6.15, z: -2.5 },
            { x: 5.7, z: 6.5 },
            { x: 5.1, z: 10.6 },
          ],
        ],
        hasNorthBridge: false,
        enemyHpScale: 0.95,
        bonusStartGold: 10,
      };
    case "serpentine":
      return {
        id,
        nameTr: "Kıvrımlı Nehir Yolu",
        nameEn: "Serpentine River",
        lanes: [
          [
            { x: 6.2, z: -14.2 },
            { x: 3.55, z: -7.5 },
            { x: 6.3, z: -0.5 },
            { x: 3.65, z: 5.8 },
            { x: 4.9, z: 10.6 },
          ],
          [
            { x: 3.7, z: -14.2 },
            { x: 6.25, z: -7.2 },
            { x: 3.65, z: -0.2 },
            { x: 6.0, z: 5.8 },
            { x: 4.9, z: 10.6 },
          ],
        ],
        hasNorthBridge: false,
        enemyHpScale: 0.94,
        bonusStartGold: 15,
      };
    case "flank_bridge":
      return {
        id,
        nameTr: "Pusu Köprüsü (Çift Cephe)",
        nameEn: "Ambush Bridge (Dual Front)",
        lanes: [
          [
            { x: 5.1, z: -14.2 },
            { x: 5.1, z: -2.0 },
            { x: 5.0, z: 10.6 },
          ],
          // Second front crosses the north stone bridge onto the plateau edge
          [
            { x: 4.5, z: -14.0 },
            { x: 0.4, z: -9.8 },
            { x: 0.4, z: 2.2 },
            { x: 3.9, z: 8.6 },
            { x: 4.7, z: 10.6 },
          ],
        ],
        hasNorthBridge: true,
        enemyHpScale: 0.92,
        bonusStartGold: 20,
      };
    case "pincer_assault":
      return {
        id,
        nameTr: "Üçlü Kıskaç Kuşatması",
        nameEn: "Triple Pincer Siege",
        lanes: [
          [
            { x: 3.9, z: -14.2 },
            { x: 3.9, z: 0.0 },
            { x: 4.7, z: 10.6 },
          ],
          [
            { x: 6.25, z: -14.2 },
            { x: 6.25, z: 0.0 },
            { x: 5.1, z: 10.6 },
          ],
          [
            { x: 4.4, z: -14.0 },
            { x: 0.35, z: -9.8 },
            { x: 0.35, z: 2.5 },
            { x: 3.9, z: 8.8 },
            { x: 4.8, z: 10.6 },
          ],
        ],
        hasNorthBridge: true,
        enemyHpScale: 0.9,
        bonusStartGold: 25,
      };
  }
}
