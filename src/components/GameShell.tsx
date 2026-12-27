"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Flame } from "lucide-react";
import { soundEngine } from "@/audio/soundEngine";
import { recordDdaRun } from "@/game/core/balance";
import {
  DEFAULT_GAME_SETTINGS,
  loadGameSettings,
  saveGameSettings,
  triggerHaptic,
  type GameSettings,
} from "@/game/core/settings";
import type { MobControlConfig } from "@/game/mobControl/mobEngine";
import { King3DEngine, type KingDefenseConfig } from "@/game/three/king3dEngine";
import { Mob3DEngine } from "@/game/three/mob3dEngine";
import { Runner3DEngine } from "@/game/three/runner3dEngine";
import type { HudSnapshot, PlayerConfig, RunSummary } from "@/game/types";
import { analytics } from "@/lib/analytics";
import { useLang } from "@/lib/i18n";
import { verifySignedSave, wrapSignedSave } from "@/lib/integrity";
import {
  countUnclaimedDailyRewards,
  loadDailyState,
  saveDailyState,
  STREAK_REWARDS,
  type DailyQuestItem,
  type DailyState,
} from "@/lib/quests";
import {
  CHAPTER_DEFINITIONS,
  createDefaultProfile,
  getCannonDef,
  getCannonFireRate,
  getHeroDef,
  getIncomeMultiplier,
  getKingCastleBonusHp,
  getKingDoctrineDef,
  getKingStartingGold,
  getKingTowerPower,
  getMobChampChargeBonus,
  getSkinDef,
  getStartingSquadSize,
  getUnitPower,
  getUpgradeCost,
  sanitizeAvatar,
  sanitizeCannon,
  sanitizeCannonList,
  sanitizeClaimedChapters,
  sanitizeHero,
  sanitizeHeroList,
  sanitizeKingDoctrine,
  sanitizeKingDoctrineList,
  sanitizeLevelStars,
  sanitizeSkin,
  sanitizeSkinList,
  sanitizeUsername,
  UPGRADE_DEFINITIONS,
  type AvatarId,
  type CannonId,
  type GameMode,
  type HeroId,
  type KingDoctrineId,
  type PlayerProfile,
  type SkinId,
  type UpgradeKey,
} from "@/lib/types";
import { GameHud } from "./GameHud";
import { StartOverlay } from "./StartOverlay";

// Code-split modals so initial game boot stays fast (<2s)
const ArsenalModal = dynamic(() => import("./ArsenalModal").then((m) => m.ArsenalModal), { ssr: false });
const CampaignMapModal = dynamic(() => import("./CampaignMapModal").then((m) => m.CampaignMapModal), { ssr: false });
const EndLevelModal = dynamic(() => import("./EndLevelModal").then((m) => m.EndLevelModal), { ssr: false });
const LeaderboardModal = dynamic(() => import("./LeaderboardModal").then((m) => m.LeaderboardModal), { ssr: false });
const ProfileModal = dynamic(() => import("./ProfileModal").then((m) => m.ProfileModal), { ssr: false });
const QuestsModal = dynamic(() => import("./QuestsModal").then((m) => m.QuestsModal), { ssr: false });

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
      const parsedRaw = JSON.parse(raw) as unknown;
      const { profile: parsed } = verifySignedSave(parsedRaw);
      if (parsed && typeof parsed.player_id === "string" && parsed.player_id.length >= 6) {
        return {
          ...createDefaultProfile(parsed.player_id),
          ...parsed,
          avatar: sanitizeAvatar(parsed.avatar),
          equipped_cannon: sanitizeCannon(parsed.equipped_cannon),
          unlocked_cannons: sanitizeCannonList(parsed.unlocked_cannons),
          equipped_skin: sanitizeSkin(parsed.equipped_skin),
          unlocked_skins: sanitizeSkinList(parsed.unlocked_skins),
          equipped_hero: sanitizeHero(parsed.equipped_hero),
          unlocked_heroes: sanitizeHeroList(parsed.unlocked_heroes),
          equipped_king_doctrine: sanitizeKingDoctrine(parsed.equipped_king_doctrine),
          unlocked_king_doctrines: sanitizeKingDoctrineList(parsed.unlocked_king_doctrines),
          level_stars: sanitizeLevelStars(parsed.level_stars),
          claimed_chapters: sanitizeClaimedChapters(parsed.claimed_chapters),
        };
      }
    }
  } catch {
    // ignore corrupted storage
  }
  const fresh = createDefaultProfile(getOrCreatePlayerId());
  try {
    window.localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(wrapSignedSave(fresh)));
  } catch {
    // ignore
  }
  return fresh;
}

function saveLocalProfile(profile: PlayerProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(wrapSignedSave(profile)));
  } catch {
    // ignore
  }
}

function buildRunnerConfig(profile: PlayerProfile, overrideLevel?: number): PlayerConfig {
  const skin = getSkinDef(profile.equipped_skin);
  return {
    levelNumber: overrideLevel ?? profile.current_level,
    startingSquad: getStartingSquadSize(profile.upgrade_squad),
    incomeMultiplier: getIncomeMultiplier(profile.upgrade_income, profile.equipped_skin),
    unitPower: getUnitPower(profile.upgrade_power, profile.equipped_skin),
    unitBodyColor: skin.bodyColor,
    unitHeadColor: skin.headColor,
    heroId: profile.equipped_hero,
  };
}

function buildCannonConfig(profile: PlayerProfile): MobControlConfig {
  const cannon = getCannonDef(profile.equipped_cannon);
  const skin = getSkinDef(profile.equipped_skin);
  return {
    levelNumber: profile.mob_level,
    fireRate: getCannonFireRate(profile.mob_upgrade_rate ?? 1),
    incomeMultiplier: getIncomeMultiplier(profile.upgrade_income, profile.equipped_skin),
    unitPower: getUnitPower(profile.mob_upgrade_power ?? 1, profile.equipped_skin),
    cannonBarrels: cannon.barrels,
    cannonFireRateMult: cannon.fireRateMult,
    championChargeMult:
      cannon.championChargeMult * getMobChampChargeBonus(profile.mob_upgrade_champ ?? 1),
    cannonBodyColor: cannon.bodyColor,
    cannonAccentColor: cannon.accentColor,
    unitBodyColor: skin.bodyColor,
    unitHeadColor: skin.headColor,
  };
}

function buildKingConfig(profile: PlayerProfile): KingDefenseConfig {
  const skin = getSkinDef(profile.equipped_skin);
  return {
    levelNumber: profile.king_level ?? 1,
    startingGold: getKingStartingGold(profile.king_upgrade_hero ?? 1),
    castleBonusHp: getKingCastleBonusHp(profile.king_upgrade_castle ?? 1),
    towerPower: getKingTowerPower(profile.king_upgrade_tower ?? 1, profile.equipped_skin),
    heroLevel: profile.king_upgrade_hero ?? 1,
    incomeMultiplier: getIncomeMultiplier(profile.upgrade_income, profile.equipped_skin),
    doctrine: profile.equipped_king_doctrine ?? "royal",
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
  king_level: 1,
  coins: 0,
  high_score: 0,
  mob_high_score: 0,
  king_high_score: 0,
  upgrade_squad: 1,
  upgrade_income: 1,
  upgrade_power: 1,
  mob_upgrade_rate: 1,
  mob_upgrade_champ: 1,
  mob_upgrade_power: 1,
  king_upgrade_tower: 1,
  king_upgrade_castle: 1,
  king_upgrade_hero: 1,
  games_played: 0,
  total_wins: 0,
  equipped_cannon: "classic",
  unlocked_cannons: ["classic"],
  equipped_skin: "blue",
  unlocked_skins: ["blue"],
  equipped_hero: "tank",
  unlocked_heroes: ["tank"],
  equipped_king_doctrine: "royal",
  unlocked_king_doctrines: ["royal"],
  level_stars: {},
  claimed_chapters: [],
};

const INITIAL_SSR_DAILY: DailyState = {
  dateKey: "2026-01-01",
  streakDay: 1,
  lastStreakClaimDate: "2026-01-01",
  lastWheelSpinDate: "2026-01-01",
  quests: [],
};

export function GameShell() {
  const { t } = useLang();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runnerEngineRef = useRef<Runner3DEngine | null>(null);
  const cannonEngineRef = useRef<Mob3DEngine | null>(null);
  const kingEngineRef = useRef<King3DEngine | null>(null);

  const [mode, setMode] = useState<GameMode>("runner");
  const modeRef = useRef<GameMode>("runner");

  const [profile, setProfile] = useState<PlayerProfile>(INITIAL_SSR_PROFILE);
  const profileRef = useRef<PlayerProfile>(profile);

  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const selectedLevelRef = useRef<number>(1);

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
    enemyName: "KANYON TİTANI",
    isBossLevel: true,
    bonusMultiplier: 1,
    hasShield: false,
    magnetSeconds: 0,
    powerBoostSeconds: 0,
    comboCount: 0,
    ultiCharge: 45,
    biomeName: "Çöl Kanyonu",
  });

  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [isNewHighScore, setIsNewHighScore] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [arsenalOpen, setArsenalOpen] = useState(false);
  const [questsOpen, setQuestsOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);
  const [gameSettings, setGameSettings] = useState<GameSettings>(DEFAULT_GAME_SETTINGS);

  useEffect(() => {
    const loaded = loadGameSettings();
    queueMicrotask(() => setGameSettings(loaded));

    const onVisChange = () => {
      const hidden = document.visibilityState === "hidden";
      runnerEngineRef.current?.setPaused(hidden);
      cannonEngineRef.current?.setPaused(hidden);
      kingEngineRef.current?.setPaused(hidden);
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => document.removeEventListener("visibilitychange", onVisChange);
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    setGameSettings((prev) => {
      const next = { ...prev, ...patch };
      saveGameSettings(next);
      if (patch.analyticsConsent === false) {
        analytics.clearAll();
      }
      runnerEngineRef.current?.applySettings(next);
      cannonEngineRef.current?.applySettings(next);
      kingEngineRef.current?.applySettings(next);
      return next;
    });
  }, []);

  const handleDeleteAccount = useCallback(async () => {
    const pid = profileRef.current.player_id;
    try {
      await fetch(`/api/player?player_id=${encodeURIComponent(pid)}`, {
        method: "DELETE",
      });
    } catch {
      // ignore offline error
    }
    try {
      window.localStorage.removeItem(STORAGE_PROFILE_KEY);
      window.localStorage.removeItem("kapi_kosusu_daily_v1");
      window.localStorage.removeItem("kapi_kosusu_dda_history_v1");
      analytics.clearAll();
    } catch {
      // ignore
    }
    window.location.reload();
  }, []);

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
    selectedLevelRef.current = initial.current_level;
    dailyRef.current = initialDaily;
    queueMicrotask(() => {
      setProfile(initial);
      setSelectedLevel(initial.current_level);
      setDaily(initialDaily);
      setMuted(soundEngine.isMuted());
      setMusicMuted(soundEngine.isMusicMuted());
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
          const mergedStars = { ...initial.level_stars };
          for (const [k, v] of Object.entries(remote.level_stars ?? {})) {
            mergedStars[k] = Math.max(mergedStars[k] ?? 0, v);
          }

          const merged: PlayerProfile = {
            ...initial,
            username: remote.username || initial.username,
            avatar: sanitizeAvatar(remote.avatar || initial.avatar),
            current_level: Math.max(initial.current_level, remote.current_level),
            mob_level: Math.max(initial.mob_level, remote.mob_level ?? 1),
            king_level: Math.max(initial.king_level ?? 1, remote.king_level ?? 1),
            coins: Math.max(initial.coins, remote.coins),
            high_score: Math.max(initial.high_score, remote.high_score),
            mob_high_score: Math.max(initial.mob_high_score, remote.mob_high_score ?? 0),
            king_high_score: Math.max(initial.king_high_score ?? 0, remote.king_high_score ?? 0),
            upgrade_squad: Math.max(initial.upgrade_squad, remote.upgrade_squad),
            upgrade_income: Math.max(initial.upgrade_income, remote.upgrade_income),
            upgrade_power: Math.max(initial.upgrade_power, remote.upgrade_power),
            mob_upgrade_rate: Math.max(initial.mob_upgrade_rate ?? 1, remote.mob_upgrade_rate ?? 1),
            mob_upgrade_champ: Math.max(initial.mob_upgrade_champ ?? 1, remote.mob_upgrade_champ ?? 1),
            mob_upgrade_power: Math.max(initial.mob_upgrade_power ?? 1, remote.mob_upgrade_power ?? 1),
            king_upgrade_tower: Math.max(initial.king_upgrade_tower ?? 1, remote.king_upgrade_tower ?? 1),
            king_upgrade_castle: Math.max(initial.king_upgrade_castle ?? 1, remote.king_upgrade_castle ?? 1),
            king_upgrade_hero: Math.max(initial.king_upgrade_hero ?? 1, remote.king_upgrade_hero ?? 1),
            games_played: Math.max(initial.games_played, remote.games_played ?? 0),
            total_wins: Math.max(initial.total_wins, remote.total_wins ?? 0),
            equipped_cannon: sanitizeCannon(remote.equipped_cannon || initial.equipped_cannon),
            unlocked_cannons: Array.from(
              new Set([...initial.unlocked_cannons, ...(remote.unlocked_cannons ?? ["classic"])])
            ) as CannonId[],
            equipped_skin: sanitizeSkin(remote.equipped_skin || initial.equipped_skin),
            unlocked_skins: Array.from(
              new Set([...initial.unlocked_skins, ...(remote.unlocked_skins ?? ["blue"])])
            ) as SkinId[],
            equipped_hero: sanitizeHero(remote.equipped_hero || initial.equipped_hero),
            unlocked_heroes: Array.from(
              new Set([...initial.unlocked_heroes, ...(remote.unlocked_heroes ?? ["tank"])])
            ) as HeroId[],
            equipped_king_doctrine: sanitizeKingDoctrine(
              remote.equipped_king_doctrine || initial.equipped_king_doctrine
            ),
            unlocked_king_doctrines: Array.from(
              new Set([
                ...(initial.unlocked_king_doctrines ?? ["royal"]),
                ...(remote.unlocked_king_doctrines ?? ["royal"]),
              ])
            ) as KingDoctrineId[],
            level_stars: mergedStars,
            claimed_chapters: Array.from(
              new Set([...initial.claimed_chapters, ...(remote.claimed_chapters ?? [])])
            ),
          };
          profileRef.current = merged;
          selectedLevelRef.current = merged.current_level;
          setProfile(merged);
          setSelectedLevel(merged.current_level);
          saveLocalProfile(merged);
          runnerEngineRef.current?.updateReadySquad(buildRunnerConfig(merged, merged.current_level));
          cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(merged));
          kingEngineRef.current?.updateReadyConfig(buildKingConfig(merged));
        } else if (data.storage === "neon") {
          void syncProfileToServer(initial);
        }
      } catch {
        // Ignore offline error
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [syncProfileToServer]);

  // Mount & switch active 3D WebGL engine whenever `mode` changes
  useEffect(() => {
    modeRef.current = mode;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const activeProfile =
      profileRef.current.player_id === "init-placeholder"
        ? loadLocalProfile()
        : profileRef.current;
    const activeLvl =
      selectedLevelRef.current > 0
        ? selectedLevelRef.current
        : activeProfile.current_level;

    const handleComplete = (summary: RunSummary) => {
      const cur = profileRef.current;
      const isCannon = modeRef.current === "cannon";
      const isKing = modeRef.current === "king";
      const isRunner = modeRef.current === "runner";
      const prevBest = isKing
        ? cur.king_high_score ?? 0
        : isCannon
        ? cur.mob_high_score
        : cur.high_score;
      setIsNewHighScore(summary.score > prevBest);
      setRunSummary(summary);
      recordDdaRun(summary.won, summary.starsEarned ?? 0);
      triggerHaptic(summary.won ? [25, 40, 60] : [80]);
      analytics.track(summary.won ? "level_complete" : "level_fail", {
        mode: modeRef.current,
        level: summary.levelNumber,
        score: summary.score,
      });

      const nextStars = { ...cur.level_stars };
      if (isRunner && summary.won) {
        const key = String(summary.levelNumber);
        nextStars[key] = Math.max(nextStars[key] ?? 0, summary.starsEarned ?? 1);
      }

      const nextCurrentLevel =
        isRunner && summary.won
          ? Math.max(cur.current_level, summary.levelNumber + 1)
          : cur.current_level;

      if (isRunner && summary.won) {
        selectedLevelRef.current = summary.levelNumber + 1;
        setSelectedLevel(summary.levelNumber + 1);
      }

      const updated: PlayerProfile = {
        ...cur,
        current_level: nextCurrentLevel,
        mob_level: isCannon && summary.won ? cur.mob_level + 1 : cur.mob_level,
        king_level: isKing && summary.won ? (cur.king_level ?? 1) + 1 : (cur.king_level ?? 1),
        coins: cur.coins + summary.totalCoinsEarned,
        high_score: isRunner
          ? Math.max(cur.high_score, summary.score)
          : cur.high_score,
        mob_high_score: isCannon
          ? Math.max(cur.mob_high_score, summary.score)
          : cur.mob_high_score,
        king_high_score: isKing
          ? Math.max(cur.king_high_score ?? 0, summary.score)
          : (cur.king_high_score ?? 0),
        games_played: cur.games_played + 1,
        total_wins: cur.total_wins + (summary.won ? 1 : 0),
        level_stars: nextStars,
        updated_at: new Date().toISOString(),
      };
      commitProfile(updated);

      const curDaily = dailyRef.current;
      const nextQuests = curDaily.quests.map((q) => {
        if (q.id === "win_any" && summary.won) {
          return { ...q, progress: Math.min(q.target, q.progress + 1) };
        }
        if (q.id === "win_cannon" && isCannon && summary.won) {
          return { ...q, progress: Math.min(q.target, q.progress + 1) };
        }
        if (q.id === "win_king" && isKing && summary.won) {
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
      const engine = new Runner3DEngine(
        canvas,
        buildRunnerConfig(activeProfile, activeLvl),
        {
          onHudUpdate: (snapshot) => setHud(snapshot),
          onRunComplete: handleComplete,
        }
      );
      runnerEngineRef.current = engine;
      engine.startLoop();
      return () => {
        engine.destroy();
        runnerEngineRef.current = null;
      };
    } else if (mode === "cannon") {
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
    } else {
      const engine = new King3DEngine(
        canvas,
        buildKingConfig(activeProfile),
        {
          onHudUpdate: (snapshot) => setHud(snapshot),
          onRunComplete: handleComplete,
        }
      );
      kingEngineRef.current = engine;
      engine.startLoop();
      return () => {
        engine.destroy();
        kingEngineRef.current = null;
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
      runnerEngineRef.current?.updateReadySquad(
        buildRunnerConfig(updated, selectedLevelRef.current)
      );
      cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(updated));
      kingEngineRef.current?.updateReadyConfig(buildKingConfig(updated));
    },
    [commitProfile]
  );

  const handleSelectOrBuyKingDoctrine = useCallback(
    (id: KingDoctrineId) => {
      const def = getKingDoctrineDef(id);
      const cur = profileRef.current;
      const unlocked = cur.unlocked_king_doctrines ?? ["royal"];
      const owned = unlocked.includes(id);

      if (!owned) {
        if (cur.coins < def.cost) return;
        soundEngine.playUpgrade();
        const updated: PlayerProfile = {
          ...cur,
          coins: cur.coins - def.cost,
          unlocked_king_doctrines: [...unlocked, id],
          equipped_king_doctrine: id,
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
        kingEngineRef.current?.updateReadyConfig(buildKingConfig(updated));
      } else {
        soundEngine.playClick();
        const updated: PlayerProfile = {
          ...cur,
          equipped_king_doctrine: id,
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
        kingEngineRef.current?.updateReadyConfig(buildKingConfig(updated));
      }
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
        runnerEngineRef.current?.updateReadySquad(
          buildRunnerConfig(updated, selectedLevelRef.current)
        );
        cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(updated));
      } else {
        soundEngine.playClick();
        const updated: PlayerProfile = {
          ...cur,
          equipped_skin: id,
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
        runnerEngineRef.current?.updateReadySquad(
          buildRunnerConfig(updated, selectedLevelRef.current)
        );
        cannonEngineRef.current?.updateReadyConfig(buildCannonConfig(updated));
      }
    },
    [commitProfile]
  );

  const handleSelectOrBuyHero = useCallback(
    (id: HeroId) => {
      const def = getHeroDef(id);
      const cur = profileRef.current;
      const owned = cur.unlocked_heroes.includes(id);

      if (!owned) {
        if (cur.coins < def.cost) return;
        soundEngine.playUpgrade();
        const updated: PlayerProfile = {
          ...cur,
          coins: cur.coins - def.cost,
          unlocked_heroes: [...cur.unlocked_heroes, id],
          equipped_hero: id,
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
        runnerEngineRef.current?.updateReadySquad(
          buildRunnerConfig(updated, selectedLevelRef.current)
        );
      } else {
        soundEngine.playClick();
        const updated: PlayerProfile = {
          ...cur,
          equipped_hero: id,
          updated_at: new Date().toISOString(),
        };
        commitProfile(updated);
        runnerEngineRef.current?.updateReadySquad(
          buildRunnerConfig(updated, selectedLevelRef.current)
        );
      }
    },
    [commitProfile]
  );

  const handleSelectCampaignLevel = useCallback((level: number) => {
    soundEngine.playClick();
    selectedLevelRef.current = level;
    setSelectedLevel(level);
    setMapOpen(false);
    setRunSummary(null);
    if (modeRef.current !== "runner") {
      setMode("runner");
    } else {
      runnerEngineRef.current?.resetForConfig(
        buildRunnerConfig(profileRef.current, level)
      );
    }
  }, []);

  const handleClaimChapterChest = useCallback(
    (chapterId: number) => {
      const ch = CHAPTER_DEFINITIONS.find((c) => c.id === chapterId);
      if (!ch) return;
      const cur = profileRef.current;
      if (cur.claimed_chapters.includes(chapterId)) return;

      soundEngine.playVictory();
      commitProfile({
        ...cur,
        coins: cur.coins + ch.chestReward,
        claimed_chapters: [...cur.claimed_chapters, chapterId],
        updated_at: new Date().toISOString(),
      });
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

  const handleSpinWheelWin = useCallback(
    (coinsWon: number) => {
      const curDaily = dailyRef.current;
      soundEngine.playVictory();
      commitDaily({
        ...curDaily,
        lastWheelSpinDate: curDaily.dateKey,
      });
      const cur = profileRef.current;
      commitProfile({
        ...cur,
        coins: cur.coins + coinsWon,
        updated_at: new Date().toISOString(),
      });
    },
    [commitDaily, commitProfile]
  );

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
    } else if (modeRef.current === "cannon") {
      cannonEngineRef.current?.triggerUltimate();
    } else {
      kingEngineRef.current?.triggerUltimate();
    }
  }, []);

  const handleContinueAfterRun = useCallback(() => {
    soundEngine.playClick();
    setRunSummary(null);
    setIsNewHighScore(false);
    if (modeRef.current === "runner") {
      runnerEngineRef.current?.resetForConfig(
        buildRunnerConfig(profileRef.current, selectedLevelRef.current)
      );
    } else if (modeRef.current === "cannon") {
      cannonEngineRef.current?.resetForConfig(buildCannonConfig(profileRef.current));
    } else {
      kingEngineRef.current?.resetForConfig(buildKingConfig(profileRef.current));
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
    } else if (modeRef.current === "cannon") {
      cannonEngineRef.current?.startRun();
    } else {
      kingEngineRef.current?.startRun();
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  const handleToggleMusic = useCallback(() => {
    setMusicMuted(soundEngine.toggleMusic());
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
  const showFeverVignette = hud.powerBoostSeconds > 0 || hud.comboCount >= 3;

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

        {/* Layer 12: Cinematic Color Grading & Filmic Vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 shadow-[inset_0_0_88px_rgba(2,6,23,0.42)]"
          style={{
            background:
              mode === "king"
                ? "radial-gradient(circle at 50% 45%, transparent 56%, rgba(16, 42, 24, 0.24) 100%)"
                : mode === "cannon"
                ? "radial-gradient(circle at 50% 45%, transparent 56%, rgba(69, 26, 3, 0.24) 100%)"
                : "radial-gradient(circle at 50% 45%, transparent 56%, rgba(15, 23, 42, 0.28) 100%)",
          }}
        />

        {/* Layer 11: Dynamic Motion-Blur Speed-Lines during Sprints & Fever */}
        {hud.phase === "running" && (mode === "runner" || showFeverVignette) && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
            style={{
              opacity: showFeverVignette ? 0.34 : 0.14,
              background:
                "repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.22) 0deg 1.5deg, transparent 1.5deg 15deg)",
              WebkitMaskImage:
                "radial-gradient(circle at 50% 50%, transparent 52%, black 96%)",
              maskImage:
                "radial-gradient(circle at 50% 50%, transparent 52%, black 96%)",
            }}
          />
        )}

        {/* AAA Screen-Edge Hit & Fever Vignette Feedback */}
        {hud.hitVignette && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 shadow-[inset_0_0_70px_rgba(239,68,68,0.8)] transition-opacity"
          />
        )}
        {!hud.hitVignette && showFeverVignette && showUltiButton && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-15 shadow-[inset_0_0_55px_rgba(250,204,21,0.45)]"
          />
        )}

        {/* Top Single-Line HUD */}
        <GameHud
          hud={hud}
          mode={mode}
          profile={profile}
          muted={muted}
          musicMuted={musicMuted}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
          onOpenLeaderboard={() => {
            soundEngine.playClick();
            setLeaderboardOpen(true);
          }}
          onOpenProfile={() => {
            soundEngine.playClick();
            setProfileOpen(true);
          }}
        />

        {/* Single-Thumb Ultimate Ability Button */}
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
                  ? t("METEOR!", "METEOR!")
                  : mode === "king"
                  ? t("OKLAR!", "ARROWS!")
                  : t("SALDIRI!", "STRIKE!")
                : `${hud.ultiCharge}%`}
            </span>
          </button>
        )}

        {/* Clean 3D Lobby with 5-Tab Bottom Navigation Bar */}
        {hud.phase === "ready" && (
          <StartOverlay
            profile={profile}
            mode={mode}
            selectedLevel={selectedLevel}
            unclaimedRewards={unclaimedRewards}
            onSelectMode={handleSelectMode}
            onStart={handleStartActiveEngine}
            onOpenMap={() => {
              soundEngine.playClick();
              setMapOpen(true);
            }}
            onOpenArsenal={() => {
              soundEngine.playClick();
              setArsenalOpen(true);
            }}
            onOpenQuests={() => {
              soundEngine.playClick();
              setQuestsOpen(true);
            }}
            onOpenProfile={() => {
              soundEngine.playClick();
              setProfileOpen(true);
            }}
          />
        )}

        {/* Victory / Defeat Modal with 1-3 Stars */}
        {runSummary && (hud.phase === "victory" || hud.phase === "defeat") && (
          <EndLevelModal
            summary={runSummary}
            profile={profile}
            mode={mode}
            isNewHighScore={isNewHighScore}
            onContinue={handleContinueAfterRun}
            onBuyUpgrade={handleBuyUpgrade}
            onOpenLeaderboard={() => {
              soundEngine.playClick();
              setLeaderboardOpen(true);
            }}
          />
        )}

        {/* 3-Star Campaign Map Modal */}
        {mapOpen && (
          <CampaignMapModal
            profile={profile}
            selectedLevel={selectedLevel}
            onClose={() => {
              soundEngine.playClick();
              setMapOpen(false);
            }}
            onSelectLevel={handleSelectCampaignLevel}
            onClaimChapterChest={handleClaimChapterChest}
          />
        )}

        {/* Arsenal Modal (Heroes, Cannons, King Doctrines, Skins & Per-Game Upgrades) */}
        {arsenalOpen && (
          <ArsenalModal
            profile={profile}
            mode={mode}
            onClose={() => {
              soundEngine.playClick();
              setArsenalOpen(false);
            }}
            onSelectOrBuyCannon={handleSelectOrBuyCannon}
            onSelectOrBuySkin={handleSelectOrBuySkin}
            onSelectOrBuyHero={handleSelectOrBuyHero}
            onSelectOrBuyKingDoctrine={handleSelectOrBuyKingDoctrine}
            onBuyUpgrade={handleBuyUpgrade}
          />
        )}

        {/* Daily Quests, 7-Day Streak & Lucky Spin Wheel Modal */}
        {questsOpen && (
          <QuestsModal
            daily={daily}
            onClose={() => {
              soundEngine.playClick();
              setQuestsOpen(false);
            }}
            onClaimStreak={handleClaimStreak}
            onClaimQuest={handleClaimQuest}
            onSpinWheelWin={handleSpinWheelWin}
          />
        )}

        {/* User Profile & Settings Modal */}
        {profileOpen && (
          <ProfileModal
            profile={profile}
            settings={gameSettings}
            onClose={() => {
              soundEngine.playClick();
              setProfileOpen(false);
            }}
            onUpdateProfile={handleUpdateProfile}
            onUpdateSettings={handleUpdateSettings}
            onDeleteAccount={handleDeleteAccount}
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
