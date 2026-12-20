"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { soundEngine } from "@/audio/soundEngine";
import { GameEngine } from "@/game/engine";
import {
  MobControlEngine,
  type MobControlConfig,
} from "@/game/mobControl/mobEngine";
import type { HudSnapshot, PlayerConfig, RunSummary } from "@/game/types";
import {
  createDefaultProfile,
  getCannonFireRate,
  getIncomeMultiplier,
  getStartingSquadSize,
  getUnitPower,
  getUpgradeCost,
  sanitizeAvatar,
  sanitizeUsername,
  UPGRADE_DEFINITIONS,
  type AvatarId,
  type GameMode,
  type PlayerProfile,
  type UpgradeKey,
} from "@/lib/types";
import { EndLevelModal } from "./EndLevelModal";
import { GameHud } from "./GameHud";
import { LeaderboardModal } from "./LeaderboardModal";
import { ProfileModal } from "./ProfileModal";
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
  return {
    levelNumber: profile.current_level,
    startingSquad: getStartingSquadSize(profile.upgrade_squad),
    incomeMultiplier: getIncomeMultiplier(profile.upgrade_income),
    unitPower: getUnitPower(profile.upgrade_power),
  };
}

function buildCannonConfig(profile: PlayerProfile): MobControlConfig {
  return {
    levelNumber: profile.mob_level,
    fireRate: getCannonFireRate(profile.upgrade_squad),
    incomeMultiplier: getIncomeMultiplier(profile.upgrade_income),
    unitPower: getUnitPower(profile.upgrade_power),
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
};

export function GameShell() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runnerEngineRef = useRef<GameEngine | null>(null);
  const cannonEngineRef = useRef<MobControlEngine | null>(null);

  const [mode, setMode] = useState<GameMode>("runner");
  const modeRef = useRef<GameMode>("runner");

  const [profile, setProfile] = useState<PlayerProfile>(INITIAL_SSR_PROFILE);
  const profileRef = useRef<PlayerProfile>(profile);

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
  });

  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [isNewHighScore, setIsNewHighScore] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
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

  // Hydrate profile from localStorage & Neon Postgres once on mount
  useEffect(() => {
    const initial = loadLocalProfile();
    profileRef.current = initial;
    queueMicrotask(() => {
      setProfile(initial);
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
    };

    if (mode === "runner") {
      const engine = new GameEngine(canvas, buildRunnerConfig(activeProfile), {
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
      const engine = new MobControlEngine(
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
  }, [mode, commitProfile]);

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

        {/* 60 FPS HTML5 Canvas */}
        <canvas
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

        {/* Instant Start Overlay with Mode Switcher */}
        {hud.phase === "ready" && (
          <StartOverlay
            profile={profile}
            mode={mode}
            onSelectMode={handleSelectMode}
            onBuyUpgrade={handleBuyUpgrade}
            onStart={handleStartActiveEngine}
            onOpenProfile={() => {
              soundEngine.playClick();
              setProfileOpen(true);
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
