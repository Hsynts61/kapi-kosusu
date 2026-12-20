"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { soundEngine } from "@/audio/soundEngine";
import { GameEngine } from "@/game/engine";
import type { HudSnapshot, PlayerConfig, RunSummary } from "@/game/types";
import {
  createDefaultProfile,
  getIncomeMultiplier,
  getStartingSquadSize,
  getUnitPower,
  getUpgradeCost,
  sanitizeUsername,
  UPGRADE_DEFINITIONS,
  type PlayerProfile,
  type UpgradeKey,
} from "@/lib/types";
import { EndLevelModal } from "./EndLevelModal";
import { GameHud } from "./GameHud";
import { LeaderboardModal } from "./LeaderboardModal";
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

function buildPlayerConfig(profile: PlayerProfile): PlayerConfig {
  return {
    levelNumber: profile.current_level,
    startingSquad: getStartingSquadSize(profile.upgrade_squad),
    incomeMultiplier: getIncomeMultiplier(profile.upgrade_income),
    unitPower: getUnitPower(profile.upgrade_power),
  };
}

const INITIAL_SSR_PROFILE: PlayerProfile = {
  player_id: "init-placeholder",
  username: "Komutan",
  current_level: 1,
  coins: 0,
  high_score: 0,
  upgrade_squad: 1,
  upgrade_income: 1,
  upgrade_power: 1,
};

export function GameShell() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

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
  const [muted, setMuted] = useState(false);

  const syncProfileToServer = useCallback(async (nextProfile: PlayerProfile) => {
    try {
      await fetch("/api/player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextProfile),
      });
    } catch {
      // Offline / fallback mode: localStorage already has the latest profile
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

  // Hydrate profile from localStorage & Neon Postgres on mount, then boot Canvas engine
  useEffect(() => {
    const initial = loadLocalProfile();
    profileRef.current = initial;
    queueMicrotask(() => {
      setProfile(initial);
      setMuted(soundEngine.isMuted());
    });

    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new GameEngine(canvas, buildPlayerConfig(initial), {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onRunComplete: (summary) => {
        const cur = profileRef.current;
        const beatHighScore = summary.score > cur.high_score;
        setIsNewHighScore(beatHighScore);
        setRunSummary(summary);

        const updated: PlayerProfile = {
          ...cur,
          current_level: summary.won ? cur.current_level + 1 : cur.current_level,
          coins: cur.coins + summary.totalCoinsEarned,
          high_score: Math.max(cur.high_score, summary.score),
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
      },
    });

    engineRef.current = engine;
    engine.startLoop();

    // Background sync with Neon Postgres (if DATABASE_URL is connected)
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
            current_level: Math.max(initial.current_level, remote.current_level),
            coins: Math.max(initial.coins, remote.coins),
            high_score: Math.max(initial.high_score, remote.high_score),
            upgrade_squad: Math.max(initial.upgrade_squad, remote.upgrade_squad),
            upgrade_income: Math.max(initial.upgrade_income, remote.upgrade_income),
            upgrade_power: Math.max(initial.upgrade_power, remote.upgrade_power),
          };
          profileRef.current = merged;
          setProfile(merged);
          saveLocalProfile(merged);
          engineRef.current?.updateReadySquad(buildPlayerConfig(merged));
        } else if (data.storage === "neon") {
          void syncProfileToServer(initial);
        }
      } catch {
        // Ignore network error in offline mode
      }
    })();

    return () => {
      cancelled = true;
      engine.destroy();
      engineRef.current = null;
    };
  }, [commitProfile, syncProfileToServer]);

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
      engineRef.current?.updateReadySquad(buildPlayerConfig(updated));
    },
    [commitProfile]
  );

  const handleContinueAfterRun = useCallback(() => {
    soundEngine.playClick();
    setRunSummary(null);
    setIsNewHighScore(false);
    engineRef.current?.resetForConfig(buildPlayerConfig(profileRef.current));
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
  }, []);

  const handleUpdateUsername = useCallback(
    async (newName: string) => {
      const cleaned = sanitizeUsername(newName);
      const updated: PlayerProfile = {
        ...profileRef.current,
        username: cleaned,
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

      {/* 9:16 Mobile-First Game Viewport (Full-screen on mobile, sleek phone frame on desktop) */}
      <div className="relative h-full w-full overflow-hidden bg-slate-900 sm:aspect-[9/16] sm:h-[min(94dvh,840px)] sm:w-auto sm:max-w-[475px] sm:rounded-[38px] sm:border-[6px] sm:border-slate-800 sm:shadow-[0_28px_80px_rgba(0,0,0,0.78)]">
        {/* Desktop Phone Speaker Notch Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1.5 z-50 hidden h-1.5 w-20 -translate-x-1/2 rounded-full bg-slate-950/50 sm:block"
        />

        {/* 60 FPS 2.5D HTML5 Canvas */}
        <canvas
          ref={canvasRef}
          id="game-canvas"
          className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
        />

        {/* Top HUD */}
        <GameHud
          hud={hud}
          totalCoins={profile.coins}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenLeaderboard={() => {
            soundEngine.playClick();
            setLeaderboardOpen(true);
          }}
        />

        {/* Instant Start Overlay (shown only before first drag/move) */}
        {hud.phase === "ready" && (
          <StartOverlay
            profile={profile}
            onBuyUpgrade={handleBuyUpgrade}
            onStart={() => engineRef.current?.startRun()}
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

        {/* Top 50 Leaderboard & Nickname Modal */}
        {leaderboardOpen && (
          <LeaderboardModal
            profile={profile}
            onClose={() => {
              soundEngine.playClick();
              setLeaderboardOpen(false);
            }}
            onUpdateUsername={handleUpdateUsername}
          />
        )}
      </div>
    </main>
  );
}
