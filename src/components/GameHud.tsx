"use client";

import {
  Coins,
  Crown,
  Flame,
  Magnet,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import type { HudSnapshot } from "@/game/types";
import { getAvatarOption, type GameMode, type PlayerProfile } from "@/lib/types";

interface GameHudProps {
  hud: HudSnapshot;
  mode: GameMode;
  profile: PlayerProfile;
  muted: boolean;
  onToggleMute: () => void;
  onOpenLeaderboard: () => void;
  onOpenProfile: () => void;
}

export function GameHud({
  hud,
  mode,
  profile,
  muted,
  onToggleMute,
  onOpenLeaderboard,
  onOpenProfile,
}: GameHudProps) {
  const levelLabel = hud.isEndless
    ? `SONSUZ #${hud.levelNumber - 20}`
    : `BÖLÜM ${hud.levelNumber}`;

  const isActiveRun =
    hud.phase === "running" ||
    hud.phase === "clashing" ||
    hud.phase === "bonus";

  const displayedCoins = isActiveRun ? profile.coins + hud.runCoins : profile.coins;
  const avatar = getAvatarOption(profile.avatar);

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-1.5 px-3 pt-3">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-1.5">
        {/* Left: Profile Avatar + Coins Pill */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            id="btn-profile"
            type="button"
            onClick={onOpenProfile}
            aria-label="Komutan Profili"
            title="Komutan Profili"
            className={`flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br ${avatar.bg} text-lg shadow-lg ring-2 ring-white/40 transition active:scale-90 hover:brightness-110`}
          >
            {avatar.emoji}
          </button>
          <div
            id="hud-coins"
            className="flex items-center gap-1 rounded-full bg-slate-900/75 px-2.5 py-1.5 text-amber-300 shadow-lg ring-1 ring-white/15 backdrop-blur-md"
          >
            <Coins className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="text-xs font-black tracking-tight text-white tabular-nums">
              {displayedCoins.toLocaleString("tr-TR")}
            </span>
          </div>
        </div>

        {/* Center Level Pill */}
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1 rounded-full bg-slate-900/80 px-3 py-1 text-xs font-black tracking-wider text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md">
            {hud.isEndless ? (
              <Flame className="h-3.5 w-3.5 text-orange-400" />
            ) : hud.isBossLevel ? (
              <Crown className="h-3.5 w-3.5 text-rose-400" />
            ) : null}
            <span>{levelLabel}</span>
            {hud.biomeName && (
              <span className="rounded bg-white/15 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-200">
                {hud.biomeName}
              </span>
            )}
          </div>
        </div>

        {/* Right Controls: Leaderboard & Sound */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            id="btn-leaderboard"
            type="button"
            onClick={onOpenLeaderboard}
            aria-label="En İyiler Liderlik Tablosu"
            title="En İyiler (Top 50)"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/75 text-amber-400 shadow-lg ring-1 ring-white/15 backdrop-blur-md transition active:scale-90 hover:bg-slate-800"
          >
            <Trophy className="h-4 w-4" />
          </button>
          <button
            id="btn-sound-toggle"
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? "Sesi Aç" : "Sesi Kapat"}
            title={muted ? "Sesi Aç" : "Sesi Kapat"}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/75 text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md transition active:scale-90 hover:bg-slate-800"
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-sky-400" />
            )}
          </button>
        </div>
      </div>

      {/* Track / Fortress Progress Bar */}
      <div className="mx-auto flex w-full max-w-[230px] items-center gap-2">
        <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-slate-900/65 p-0.5 ring-1 ring-white/20 backdrop-blur-sm">
          <div
            className={`h-full rounded-full transition-[width] duration-100 ${
              mode === "cannon"
                ? "bg-gradient-to-r from-amber-400 to-rose-500"
                : "bg-gradient-to-r from-sky-400 to-emerald-400"
            }`}
            style={{ width: `${Math.round(hud.progress * 100)}%` }}
          />
        </div>
        <div className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-[10px] font-black text-white shadow ring-1 ring-white/40">
          {mode === "cannon" ? "K" : hud.isBossLevel ? "B" : "!"}
        </div>
      </div>

      {/* Live Score & Active Buffs/Combo Pills */}
      {isActiveRun && (
        <div className="mx-auto flex flex-wrap items-center justify-center gap-1.5">
          <div className="rounded-full bg-slate-900/65 px-3 py-0.5 text-[11px] font-bold text-sky-200 backdrop-blur-sm">
            Skor:{" "}
            <span className="font-black text-white tabular-nums">
              {hud.score.toLocaleString("tr-TR")}
            </span>
          </div>

          {mode === "runner" && hud.weaponName && (
            <div className="rounded-full bg-amber-500/85 px-2.5 py-0.5 text-[11px] font-black text-slate-950 shadow ring-1 ring-white/40">
              {hud.weaponName}
            </div>
          )}

          {mode === "cannon" && (
            <div className="rounded-full bg-sky-600/85 px-2.5 py-0.5 text-[11px] font-black text-white shadow ring-1 ring-white/30">
              Ordu: {hud.squadCount}
            </div>
          )}

          {hud.hasShield && (
            <div className="flex items-center gap-1 rounded-full bg-sky-500/85 px-2.5 py-0.5 text-[11px] font-black text-white shadow ring-1 ring-sky-200/70">
              <Shield className="h-3 w-3" />
              <span>KALKAN</span>
            </div>
          )}

          {hud.magnetSeconds > 0 && (
            <div className="flex items-center gap-1 rounded-full bg-amber-500/90 px-2.5 py-0.5 text-[11px] font-black text-slate-950 shadow ring-1 ring-amber-200/70">
              <Magnet className="h-3 w-3" />
              <span className="tabular-nums">{hud.magnetSeconds}s</span>
            </div>
          )}

          {hud.powerBoostSeconds > 0 && (
            <div className="flex items-center gap-1 rounded-full bg-rose-500/90 px-2.5 py-0.5 text-[11px] font-black text-white shadow ring-1 ring-amber-300/80">
              <Flame className="h-3 w-3 text-amber-300" />
              <span className="tabular-nums">2x GÜÇ {hud.powerBoostSeconds}s</span>
            </div>
          )}

          {hud.comboCount >= 2 && (
            <div className="flex items-center gap-0.5 rounded-full bg-emerald-500/85 px-2.5 py-0.5 text-[11px] font-black text-white shadow ring-1 ring-emerald-200/70">
              <Zap className="h-3 w-3" />
              <span>{hud.comboCount}x KOMBO</span>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
