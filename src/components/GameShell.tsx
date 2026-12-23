"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Flame } from "lucide-react";
import { soundEngine } from "@/audio/soundEngine";
import type { MobControlConfig } from "@/game/mobControl/mobEngine";
import { Mob3DEngine } from "@/game/three/mob3dEngine";
import { Runner3DEngine } from "@/game/three/runner3dEngine";
import type { HudSnapshot, PlayerConfig, RunSummary } from "@/game/types";
import {
  countUnclaimedDailyRewards,
  loadDailyState,
  saveDailyState,
  STREAK_REWARDS,
  type DailyQuestItem,
  type DailyState,
} from "@/lib/quests";
import {
  createDefaultProfile,
  getCannonDef,
  getCannonFireRate,
  getIncomeMultiplier,
  getSkinDef,
  getStartingSquadSize,
  getUnitPower,
  getUpgradeCost,
  sanitizeAvatar,
  sanitizeCannon,
  sanitizeCannonList,
  sanitizeSkin,
  sanitizeSkinList,
  sanitizeUsername,
  UPGRADE_DEFINITIONS,
  type AvatarId,
  type CannonId,
  type GameMode,
  type PlayerProfile,
  type SkinId,
  type UpgradeKey,
} from "@/lib/types";
import { ArsenalModal } from "./ArsenalModal";
import { EndLevelModal } from "./EndLevelModal";
import { GameHud } from "./GameHud";
import { LeaderboardModal } from "./LeaderboardModal";
import { ProfileModal } from "./ProfileModal";
import { QuestsModal } from "./QuestsModal";
import { StartOverlay } from "./StartOverlay";

const STORAGE_PROFILE_KEY = "kapi_kosusu_profile_v1";

function getOrCreatePlayerId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function loadLocalProfile(): PlayerProfile {
  if (typeof window === "undefined") {
    return createDefaultProfile("ssr-temp-id");
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      if (parsed && typeof parsed.player_id === "string" && parsed.player_id.length >= 6) {
        return {
          ...createDefaultProfile(parsed.player_id),
          ...parsed,
          avatar: sanitizeAvatar(parsed.avatar),
          equipped_cannon: sanitizeCannon(parsed.equipped_cannon),
          unlocked_cannons: sanitizeCannonList(parsed.unlocked_cannons),
          equipped_skin: sanitizeSkin(parsed.equipped_skin),
          unlocked_skins: sanitizeSkinList(parsed.unlocked_skins),
        };
      }
    }
  } catch {
    // ignore corrupted storage
  }
  const fresh = createDefaultProfile(getOrCreatePlayerId());
  try {
    window.localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(fresh));
  } catch {
    // ignore quota errors
  }
  return fresh;
}

function saveLocalProfile(profile: PlayerProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

function buildRunnerConfig(profile: PlayerProfile): PlayerConfig {
  const skin = getSkinDef(profile.equipped_skin);
  return {
    levelNumber: profile.current_level,
    startingSquad: getStartingSquadSize(profile.upgrade_squad),
    incomeMultiplier: getIncomeMultiplier(profile.upgrade_income, profile.equipped_skin),
    unitPower: getUnitPower(profile.upgrade_power, profile.equipped_skin),
    unitBodyColor: skin.bodyColor,
    unitHeadColor: skin.headColor,
  };
}

function buildCannonConfig(profile: PlayerProfile): MobControlConfig {
  const cannon = getCannonDef(profile.equipped_cannon);
  const skin = getSkinDef(profile.equipped_skin);
  return {
    levelNumber: profile.mob_level,
    fireRate: getCannonFireRate(profile.upgrade_squad),
    incomeMultiplier: getIncomeMultiplier(profile.upgrade_income, profile.equipped_skin),
    unitPower: getUnitPower(profile.upgrade_power, profile.equipped_skin),
    cannonBarrels: cannon.barrels,
    cannonFireRateMult: cannon.fireRateMult,
    championChargeMult: cannon.championChargeMult,
    cannonBodyColor: cannon.bodyColor,
    cannonAccentColor: cannon.accentColor,
    unitBodyColor: skin.bodyColor,
    unitHeadColor: skin.headColor,
  };
}

const INITIAL_SSR_PROFILE: PlayerProfile = {
  player_id: "init-placeholder",
  username: "Komutan",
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
  equipped_cannon: "classic",
  unlocked_cannons: ["classic"],
  equipped_skin: "blue",
  unlocked_skins: ["blue"],
};

const INITIAL_SSR_DAILY: DailyState = {
  dateKey: "2026-01-01",
  streakDay: 1,
  lastStreakClaimDate: "2026-01-01",
  quests: [],
};

export function GameShell() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runnerEngineRef = useRef<Runner3DEngine | null>(null);
  const cannonEngineRef = useRef<Mob3DEngine | null>(null);

  const [mode, setMode] = useState<GameMode>("runner");
  const modeRef = useRef<GameMode>("runner");

  const [profile, setProfile] = useState<PlayerProfile>(INITIAL_SSR_PROFILE);
  const profileRef = useRef<PlayerProfile>(profile);

  const [daily, setDaily] = useState<DailyState>(INITIAL_SSR_DAILY);
  const dailyRef = useRef<DailyState>(daily);

  const [hud, setHud] = useState<HudSnapshot>({
    phase: "ready",
    levelNumber: 1,
    isEndless: false,
    progress: 0,
    squadCount: 5,
    runCoins: 0,
    score: 0,
    enemyHp: 20,
    enemyMaxHp: 20,
    enemyName: "DÜŞMAN ORDUSU",
    isBossLevel: false,
    bonusMultiplier: 1,
    hasShield: false,
    magnetSeconds: 0,
    powerBoostSeconds: 0,
    comboCount: 0,
    ultiCharge: 40,
  });

  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [isNewHighScore, setIsNewHighScore] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [arsenalOpen, setArsenalOpen] = useState(false);
  const [questsOpen, setQuestsOpen] = useState(false);
  const [muted, setMuted] = useState(false);

  const syncProfileToServer = useCallback(async (nextProfile: PlayerProfile) => {
    try {
      await fetch("/api/player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextProfile),
      });
    } catch {
      // Offline / fallback mode
    }
  }, []);

  const commitProfile = useCallback(
    (next: PlayerProfile) => {
      profileRef.current = next;
      setProfile(next);
      saveLocalProfile(next);
      void syncProfileToServer(next);
    },
    [syncProfileToServer]
  );

  const commitDaily = useCallback((next: DailyState) => {
    dailyRef.current = next;
    setDaily(next);
    saveDailyState(next);
  }, []);

  // Hydrate profile, daily quests & Neon Postgres once on mount
  useEffect(() => {
    const initial = loadLocalProfile();
    const initialDaily = loadDailyState();
    profileRef.current = initial;
    dailyRef.current = initialDaily;
    queueMicrotask(() => {
      setProfile(initial);
      setDaily(initialDaily);
      setMuted(soundEngine.isMuted());
    });

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/player?player_id=${encodeURIComponent(initial.player_id)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          player: PlayerProfile | null;
          storage: "neon" | "local";
        };
        if (cancelled) return;

        if (data.player) {
          const remote = data.player;
          const mergedCannons = Array.from(
            new Set([
              ...initial.unlocked_cannons,
              ...(remote.unlocked_cannons ?? ["classic"]),
            ])
          ) as CannonId[];
          const mergedSkins = Array.from(
            new Set([
              ...initial.unlocked_skins,
              ...(remote.unlocked_skins ?? ["blue"]),
            ])
          ) as SkinId[];

          const merged: PlayerProfile = {
            ...initial,
            username: remote.username || initial.username,
            avatar: sanitizeAvatar(remote.avatar || initial.avatar),
            current_level: Math.max(initial.current_level, remote.current_level),
            mob_level: Math.max(initial.mob_level, remote.mob_level ?? 1),
            coins: Math.max(initial.coins, remote.coins),
            high_score: Math.max(initial.high_score, remote.high_score),
            mob_high_score: Math.max(initial.mob_high_score, remote.mob_high_score ?? 0),
            upgrade_squad: Math.max(initial.upgrade_squad, remote.upgrade_squad),
            upgrade_income: Math.max(initial.upgrade_income, remote.upgrade_income),
            upgrade_power: Math.max(initial.upgrade_power, remote.upgrade_power),
            games_played: Math.max(initial.games_played, remote.games_played ?? 0),
            total_wins: Math.max(initial.total_wins, remote.total_wins ?? 0),
            equipped_cannon: sanitizeCannon(remote.equipped_cannon || initial.equipped_cannon),
            unlocked_cannons: mergedCannons,
            equipped_skin: sanitizeSkin(remote.equipped_skin || initial.equipped_skin),
            unlocked_skins: mergedSkins,
          };
          profileRef.current = merged;
          setProfile(merged);
          saveLocalProfile(merged);
          runnerEngineRef.current?.updateReadySquad(buildRunnerConfig(merged));
          cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(merged));
        } else if (data.storage === "neon") {
          void syncProfileToServer(initial);
        }
      } catch {
        // Ignore network error in offline mode
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [syncProfileToServer]);

  // Mount & switch active Canvas game engine whenever `mode` changes
  useEffect(() => {
    modeRef.current = mode;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const activeProfile =
      profileRef.current.player_id === "init-placeholder"
        ? loadLocalProfile()
        : profileRef.current;

    const handleComplete = (summary: RunSummary) => {
      const cur = profileRef.current;
      const isCannon = modeRef.current === "cannon";
      const prevBest = isCannon ? cur.mob_high_score : cur.high_score;
      setIsNewHighScore(summary.score > prevBest);
      setRunSummary(summary);

      const updated: PlayerProfile = {
        ...cur,
        current_level:
          !isCannon && summary.won ? cur.current_level + 1 : cur.current_level,
        mob_level: isCannon && summary.won ? cur.mob_level + 1 : cur.mob_level,
        coins: cur.coins + summary.totalCoinsEarned,
        high_score: isCannon
          ? cur.high_score
          : Math.max(cur.high_score, summary.score),
        mob_high_score: isCannon
          ? Math.max(cur.mob_high_score, summary.score)
          : cur.mob_high_score,
        games_played: cur.games_played + 1,
        total_wins: cur.total_wins + (summary.won ? 1 : 0),
        updated_at: new Date().toISOString(),
      };
      commitProfile(updated);

      // Update Daily Quests progress!
      const curDaily = dailyRef.current;
      const nextQuests = curDaily.quests.map((q) => {
        if (q.id === "win_any" && summary.won) {
          return { ...q, progress: Math.min(q.target, q.progress + 1) };
        }
        if (q.id === "win_cannon" && isCannon && summary.won) {
          return { ...q, progress: Math.min(q.target, q.progress + 1) };
        }
        if (q.id === "high_score") {
          return { ...q, progress: Math.max(q.progress, Math.min(q.target, summary.score)) };
        }
        return q;
      });
      commitDaily({ ...curDaily, quests: nextQuests });
    };

    if (mode === "runner") {
      const engine = new Runner3DEngine(canvas, buildRunnerConfig(activeProfile), {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onRunComplete: handleComplete,
      });
      runnerEngineRef.current = engine;
      engine.startLoop();
      return () => {
        engine.destroy();
        runnerEngineRef.current = null;
      };
    } else {
      const engine = new Mob3DEngine(
        canvas,
        buildCannonConfig(activeProfile),
        {
          onHudUpdate: (snapshot) => setHud(snapshot),
          onRunComplete: handleComplete,
        }
      );
      cannonEngineRef.current = engine;
      engine.startLoop();
      return () => {
        engine.destroy();
        cannonEngineRef.current = null;
      };
    }
  }, [mode, commitProfile, commitDaily]);

  const handleBuyUpgrade = useCallback(
    (key: UpgradeKey) => {
      const def = UPGRADE_DEFINITIONS.find((u) => u.key === key);
      if (!def) return;
      const cur = profileRef.current;
      const currentLevel = cur[def.field];
      const cost = getUpgradeCost(key, currentLevel);
      if (cur.coins < cost) return;

      soundEngine.unlock();
      soundEngine.playUpgrade();

      const updated: PlayerProfile = {
        ...cur,
        coins: cur.coins - cost,
        [def.field]: currentLevel + 1,
        updated_at: new Date().toISOString(),
      };
      commitProfile(updated);
      runnerEngineRef.current?.updateReadySquad(buildRunnerConfig(updated));
      cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(updated));
    },
    [commitProfile]
  );

  const handleSelectOrBuyCannon = useCallback(
    (id: CannonId) => {
      const def = getCannonDef(id);
      const cur = profileRef.current;
      const owned = cur.unlocked_cannons.includes(id);

      if (!owned) {
        if (cur.coins < def.cost) return;
        soundEngine.playUpgrade();
        const updated: PlayerProfile = {
          ...cur,
          coins: cur.coins - def.cost,
          unlocked_cannons: [...cur.unlocked_cannons, id],
          equipped_cannon: id,
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
        cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(updated));
      } else {
        soundEngine.playClick();
        const updated: PlayerProfile = {
          ...cur,
          equipped_cannon: id,
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
        cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(updated));
      }
    },
    [commitProfile]
  );

  const handleSelectOrBuySkin = useCallback(
    (id: SkinId) => {
      const def = getSkinDef(id);
      const cur = profileRef.current;
      const owned = cur.unlocked_skins.includes(id);

      if (!owned) {
        if (cur.coins < def.cost) return;
        soundEngine.playUpgrade();
        const updated: PlayerProfile = {
          ...cur,
          coins: cur.coins - def.cost,
          unlocked_skins: [...cur.unlocked_skins, id],
          equipped_skin: id,
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
        runnerEngineRef.current?.updateReadySquad(buildRunnerConfig(updated));
        cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(updated));
      } else {
        soundEngine.playClick();
        const updated: PlayerProfile = {
          ...cur,
          equipped_skin: id,
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
        runnerEngineRef.current?.updateReadySquad(buildRunnerConfig(updated));
        cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(updated));
      }
    },
    [commitProfile]
  );

  const handleClaimStreak = useCallback(() => {
    const curDaily = dailyRef.current;
    if (curDaily.lastStreakClaimDate === curDaily.dateKey) return;
    const reward = STREAK_REWARDS[Math.max(0, Math.min(6, curDaily.streakDay - 1))];
    soundEngine.playVictory();
    commitDaily({
      ...curDaily,
      lastStreakClaimDate: curDaily.dateKey,
    });
    const cur = profileRef.current;
    commitProfile({
      ...cur,
      coins: cur.coins + reward,
      updated_at: new Date().toISOString(),
    });
  }, [commitDaily, commitProfile]);

  const handleClaimQuest = useCallback(
    (questId: DailyQuestItem["id"]) => {
      const curDaily = dailyRef.current;
      const target = curDaily.quests.find((q) => q.id === questId);
      if (!target || target.claimed || target.progress < target.target) return;

      soundEngine.playUpgrade();
      const nextQuests = curDaily.quests.map((q) =>
        q.id === questId ? { ...q, claimed: true } : q
      );
      commitDaily({ ...curDaily, quests: nextQuests });

      const cur = profileRef.current;
      commitProfile({
        ...cur,
        coins: cur.coins + target.reward,
        updated_at: new Date().toISOString(),
      });
    },
    [commitDaily, commitProfile]
  );

  const handleTriggerUlti = useCallback(() => {
    if (modeRef.current === "runner") {
      runnerEngineRef.current?.triggerUltimate();
    } else {
      cannonEngineRef.current?.triggerUltimate();
    }
  }, []);

  const handleContinueAfterRun = useCallback(() => {
    soundEngine.playClick();
    setRunSummary(null);
    setIsNewHighScore(false);
    if (modeRef.current === "runner") {
      runnerEngineRef.current?.resetForConfig(buildRunnerConfig(profileRef.current));
    } else {
      cannonEngineRef.current?.resetForConfig(buildCannonConfig(profileRef.current));
    }
  }, []);

  const handleSelectMode = useCallback((nextMode: GameMode) => {
    if (nextMode === modeRef.current) return;
    soundEngine.playClick();
    setRunSummary(null);
    setIsNewHighScore(false);
    setMode(nextMode);
  }, []);

  const handleStartActiveEngine = useCallback(() => {
    if (modeRef.current === "runner") {
      runnerEngineRef.current?.startRun();
    } else {
      cannonEngineRef.current?.startRun();
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
  }, []);

  const handleUpdateProfile = useCallback(
    async (patch: { username?: string; avatar?: AvatarId }) => {
      const cur = profileRef.current;
      const updated: PlayerProfile = {
        ...cur,
        username:
          patch.username !== undefined
            ? sanitizeUsername(patch.username)
            : cur.username,
        avatar:
          patch.avatar !== undefined ? sanitizeAvatar(patch.avatar) : cur.avatar,
        updated_at: new Date().toISOString(),
      };
      profileRef.current = updated;
      setProfile(updated);
      saveLocalProfile(updated);
      await syncProfileToServer(updated);
    },
    [syncProfileToServer]
  );

  const unclaimedRewards = countUnclaimedDailyRewards(daily);
  const showUltiButton = hud.phase === "running" || hud.phase === "clashing";
  const ultiReady = hud.ultiCharge >= 100;

  return (
    <main className="relative flex h-dvh w-screen items-center justify-center overflow-hidden bg-slate-950 select-none">
      {/* Subtle Desktop Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden sm:block absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgba(14,165,233,0.18),transparent_62%)]"
      />

      {/* 9:16 Mobile-First Game Viewport */}
      <div className="relative h-full w-full overflow-hidden bg-slate-900 sm:aspect-[9/16] sm:h-[min(94dvh,840px)] sm:w-auto sm:max-w-[475px] sm:rounded-[38px] sm:border-[6px] sm:border-slate-800 sm:shadow-[0_28px_80px_rgba(0,0,0,0.78)]">
        {/* Desktop Phone Speaker Notch Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1.5 z-50 hidden h-1.5 w-20 -translate-x-1/2 rounded-full bg-slate-950/50 sm:block"
        />

        {/* 60 FPS Three.js 3D WebGL Canvas */}
        <canvas
          key={mode}
          ref={canvasRef}
          id="game-canvas"
          className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
        />

        {/* Top HUD */}
        <GameHud
          hud={hud}
          mode={mode}
          profile={profile}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenLeaderboard={() => {
            soundEngine.playClick();
            setLeaderboardOpen(true);
          }}
          onOpenProfile={() => {
            soundEngine.playClick();
            setProfileOpen(true);
          }}
        />

        {/* Single-Thumb Ultimate Ability Button (Bottom Right during active play) */}
        {showUltiButton && (
          <button
            id="btn-ulti"
            type="button"
            disabled={!ultiReady}
            onClick={(e) => {
              e.stopPropagation();
              handleTriggerUlti();
            }}
            onTouchStart={(e) => {
              e.stopPropagation();
              if (ultiReady) handleTriggerUlti();
            }}
            className={`absolute bottom-6 right-4 z-20 flex h-16 w-16 flex-col items-center justify-center rounded-full shadow-2xl transition-all active:scale-90 ${
              ultiReady
                ? "animate-bounce bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 text-white ring-4 ring-amber-200/90"
                : "bg-slate-900/75 text-slate-300 ring-2 ring-white/25 backdrop-blur-md"
            }`}
          >
            <Flame
              className={`h-6 w-6 ${
                ultiReady ? "text-yellow-100" : "text-slate-400"
              }`}
            />
            <span className="text-[10px] font-black leading-none">
              {ultiReady
                ? mode === "runner"
                  ? "METEOR!"
                  : "SALDIRI!"
                : `${hud.ultiCharge}%`}
            </span>
          </button>
        )}

        {/* Instant Start Overlay with Mode Switcher, Arsenal & Quests */}
        {hud.phase === "ready" && (
          <StartOverlay
            profile={profile}
            mode={mode}
            unclaimedRewards={unclaimedRewards}
            onSelectMode={handleSelectMode}
            onBuyUpgrade={handleBuyUpgrade}
            onStart={handleStartActiveEngine}
            onOpenProfile={() => {
              soundEngine.playClick();
              setProfileOpen(true);
            }}
            onOpenArsenal={() => {
              soundEngine.playClick();
              setArsenalOpen(true);
            }}
            onOpenQuests={() => {
              soundEngine.playClick();
              setQuestsOpen(true);
            }}
          />
        )}

        {/* Victory / Defeat Modal */}
        {runSummary && (hud.phase === "victory" || hud.phase === "defeat") && (
          <EndLevelModal
            summary={runSummary}
            profile={profile}
            isNewHighScore={isNewHighScore}
            onContinue={handleContinueAfterRun}
            onBuyUpgrade={handleBuyUpgrade}
            onOpenLeaderboard={() => {
              soundEngine.playClick();
              setLeaderboardOpen(true);
            }}
          />
        )}

        {/* Arsenal Modal (Special Cannons & Unit Skins) */}
        {arsenalOpen && (
          <ArsenalModal
            profile={profile}
            onClose={() => {
              soundEngine.playClick();
              setArsenalOpen(false);
            }}
            onSelectOrBuyCannon={handleSelectOrBuyCannon}
            onSelectOrBuySkin={handleSelectOrBuySkin}
          />
        )}

        {/* Daily Quests & 7-Day Streak Modal */}
        {questsOpen && (
          <QuestsModal
            daily={daily}
            onClose={() => {
              soundEngine.playClick();
              setQuestsOpen(false);
            }}
            onClaimStreak={handleClaimStreak}
            onClaimQuest={handleClaimQuest}
          />
        )}

        {/* User Profile Modal */}
        {profileOpen && (
          <ProfileModal
            profile={profile}
            onClose={() => {
              soundEngine.playClick();
              setProfileOpen(false);
            }}
            onUpdateProfile={handleUpdateProfile}
          />
        )}

        {/* Top 50 Leaderboard Modal */}
        {leaderboardOpen && (
          <LeaderboardModal
            profile={profile}
            onClose={() => {
              soundEngine.playClick();
              setLeaderboardOpen(false);
            }}
            onUpdateUsername={(newName) => handleUpdateProfile({ username: newName })}
          />
        )}
      </div>
    </main>
  );
}
