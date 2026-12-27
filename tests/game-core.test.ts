import { describe, expect, it } from "vitest";
import {
  applyMathGate,
  computeDdaMultiplier,
  computeLevelReward,
  ensureFairGatePair,
  GAME_BALANCE,
} from "@/game/core/balance";
import { FixedTimestepAccumulator, GameFSM } from "@/game/core/fsm";
import {
  computeProfileChecksum,
  SAVE_SCHEMA_VERSION,
  verifySignedSave,
  wrapSignedSave,
} from "@/lib/integrity";
import { createDefaultProfile, getUpgradeCost } from "@/lib/types";
import {
  getKingRouteForLevel,
  getMobArenaForLevel,
  getRunnerRouteForLevel,
  isRunnerSplitGapAt,
  resolveBarrierSlide,
  sampleRunnerRoadCenter,
  sampleRunnerRoadHalfWidth,
} from "@/game/core/routes";

describe("Math Gate Fairness & Calculation", () => {
  it("prevents impossible double-negative traps via ensureFairGatePair", () => {
    const [left, right] = ensureFairGatePair(
      { op: "sub", value: 15 },
      { op: "div", value: 2 },
      5
    );
    expect(left.op).toBe("sub");
    expect(right.op).toBe("add");
    expect(right.value).toBeGreaterThanOrEqual(4);
  });

  it("keeps mixed or double-positive pairs untouched", () => {
    const [left, right] = ensureFairGatePair(
      { op: "add", value: 10 },
      { op: "mul", value: 2 },
      3
    );
    expect(left).toEqual({ op: "add", value: 10 });
    expect(right).toEqual({ op: "mul", value: 2 });
  });

  it("applies add, mul, sub, div gates within safe bounds", () => {
    expect(applyMathGate(10, { op: "add", value: 15 })).toBe(25);
    expect(applyMathGate(10, { op: "mul", value: 3 })).toBe(30);
    expect(applyMathGate(10, { op: "sub", value: 25 })).toBe(0);
    expect(applyMathGate(11, { op: "div", value: 2 })).toBe(5);
    expect(applyMathGate(1, { op: "div", value: 2 })).toBe(1);
    expect(applyMathGate(800, { op: "mul", value: 3 })).toBe(999);
  });
});

describe("Dynamic Difficulty Adjustment (DDA)", () => {
  it("returns neutral 1.0 when history is empty", () => {
    expect(computeDdaMultiplier([])).toBe(1.0);
  });

  it("softens difficulty to ddaMinMultiplier after 3 consecutive losses", () => {
    const mult = computeDdaMultiplier([
      { won: false, stars: 0 },
      { won: false, stars: 0 },
      { won: false, stars: 0 },
    ]);
    expect(mult).toBe(GAME_BALANCE.ddaMinMultiplier);
  });

  it("increases difficulty to ddaMaxMultiplier after 3 dominant 3-star wins", () => {
    const mult = computeDdaMultiplier([
      { won: true, stars: 3 },
      { won: true, stars: 3 },
      { won: true, stars: 3 },
    ]);
    expect(mult).toBe(GAME_BALANCE.ddaMaxMultiplier);
  });
});

describe("Deterministic GameFSM & Fixed 60Hz Timestep", () => {
  it("enforces valid FSM state transitions", () => {
    const fsm = new GameFSM();
    expect(fsm.state).toBe("boot");
    expect(fsm.transition("victory")).toBe(false);
    expect(fsm.transition("menu")).toBe(true);
    expect(fsm.transition("playing")).toBe(true);
    expect(fsm.transition("paused")).toBe(true);
    expect(fsm.transition("playing")).toBe(true);
    expect(fsm.transition("victory")).toBe(true);
    expect(fsm.state).toBe("victory");
  });

  it("produces identical physics step counts at 60Hz and 120Hz", () => {
    const acc60 = new FixedTimestepAccumulator();
    const acc120 = new FixedTimestepAccumulator();

    let steps60 = 0;
    let steps120 = 0;

    // Simulate 1 full second at 60 FPS (60 frames of 1/60s)
    for (let i = 0; i < 60; i++) {
      acc60.advance(1 / 60, () => {
        steps60 += 1;
      });
    }

    // Simulate 1 full second at 120 FPS (120 frames of 1/120s)
    for (let i = 0; i < 120; i++) {
      acc120.advance(1 / 120, () => {
        steps120 += 1;
      });
    }

    expect(Math.abs(steps60 - steps120)).toBeLessThanOrEqual(1);
    expect(steps60).toBeGreaterThanOrEqual(59);
    expect(steps120).toBeGreaterThanOrEqual(59);
  });
});

describe("Signed Save Integrity & Schema Migration", () => {
  it("verifies valid v2 signed save envelopes", () => {
    const profile = createDefaultProfile("11111111-1111-4111-8111-111111111111");
    profile.coins = 1250;
    profile.current_level = 7;

    const envelope = wrapSignedSave(profile);
    expect(envelope.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(envelope.checksum).toBe(computeProfileChecksum(profile));

    const result = verifySignedSave(envelope);
    expect(result.tampered).toBe(false);
    expect(result.migrated).toBe(false);
    expect(result.profile?.coins).toBe(1250);
  });

  it("detects tampered local saves", () => {
    const profile = createDefaultProfile("22222222-2222-4222-8222-222222222222");
    const envelope = wrapSignedSave(profile);
    envelope.profile = { ...envelope.profile, coins: 999999 };

    const result = verifySignedSave(envelope);
    expect(result.tampered).toBe(true);
  });

  it("migrates legacy v1 bare profiles cleanly", () => {
    const legacy = createDefaultProfile("33333333-3333-4333-8333-333333333333");
    const result = verifySignedSave(legacy);
    expect(result.tampered).toBe(false);
    expect(result.migrated).toBe(true);
    expect(result.profile?.player_id).toBe(legacy.player_id);
  });
});

describe("Economy Faucet & Sink Curve", () => {
  it("scales level rewards monotonically and keeps upgrade costs positive", () => {
    const r1 = computeLevelReward(1, 1, true);
    const r10 = computeLevelReward(10, 1, true);
    const r20 = computeLevelReward(20, 1, true);
    expect(r10).toBeGreaterThan(r1);
    expect(r20).toBeGreaterThan(r10);

    const c1 = getUpgradeCost("squad", 1);
    const c5 = getUpgradeCost("squad", 5);
    const c10 = getUpgradeCost("squad", 10);
    expect(c5).toBeGreaterThan(c1);
    expect(c10).toBeGreaterThan(c5);
  });
});

describe("Dynamic Multi-Route Topologies (All 3 Modes)", () => {
  it("rotates Runner 3D through distinct road layouts and keeps start/boss aligned", () => {
    const r1 = getRunnerRouteForLevel(1, 160);
    const r2 = getRunnerRouteForLevel(2, 170);
    const r3 = getRunnerRouteForLevel(3, 180);
    const r4 = getRunnerRouteForLevel(4, 190);
    const r5 = getRunnerRouteForLevel(5, 200);

    expect(new Set([r1.id, r2.id, r3.id, r4.id, r5.id]).size).toBe(5);
    // Start and boss arena always smoothly align to center x = 0
    expect(sampleRunnerRoadCenter(r2, 0, 170)).toBe(0);
    expect(sampleRunnerRoadCenter(r2, -170, 170)).toBe(0);
    expect(Math.abs(sampleRunnerRoadCenter(r2, -85, 170))).toBeGreaterThan(0);

    // Split bridge activates mid-track chasm
    expect(isRunnerSplitGapAt(r3, -90)).toBe(true);
    expect(isRunnerSplitGapAt(r3, -5)).toBe(false);

    // Chokepoint narrows safely without collapsing
    const minW = sampleRunnerRoadHalfWidth(r4, -95, 190);
    expect(minW).toBeGreaterThanOrEqual(2.4);
    expect(minW).toBeLessThanOrEqual(4.2);
  });

  it("rotates Mob Control 3D through 5 arenas and slides units smoothly around barriers", () => {
    const arenas = [1, 2, 3, 4, 5].map((l) => getMobArenaForLevel(l));
    expect(new Set(arenas.map((a) => a.id)).size).toBe(5);

    const twin = arenas[1];
    expect(twin.barriers.length).toBeGreaterThan(0);
    const slid = resolveBarrierSlide(0.1, -1.5, 0.45, twin.barriers, 4.6);
    expect(slid.hit).toBe(true);
    expect(Math.abs(slid.x)).toBeGreaterThanOrEqual(0.58 + 0.45 - 0.01);
  });

  it("rotates King Defense 3D through 5 invasion routes with fair HP scaling & bonus gold", () => {
    const routes = [1, 2, 3, 4, 5].map((l) => getKingRouteForLevel(l));
    expect(new Set(routes.map((r) => r.id)).size).toBe(5);
    expect(routes[0].lanes.length).toBe(1);
    expect(routes[3].hasNorthBridge).toBe(true);
    expect(routes[4].lanes.length).toBe(3);
    expect(routes[4].enemyHpScale).toBeLessThan(1.0);
    expect(routes[4].bonusStartGold).toBeGreaterThan(0);
  });
});
