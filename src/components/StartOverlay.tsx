"use client";

import {
  Crosshair,
  Footprints,
  Gift,
  Hand,
  MoveHorizontal,
  Sparkles,
} from "lucide-react";
import {
  getCommanderRank,
  type GameMode,
  type PlayerProfile,
  type UpgradeKey,
} from "@/lib/types";
import { UpgradeShop } from "./UpgradeShop";

interface StartOverlayProps {
  profile: PlayerProfile;
  mode: GameMode;
  unclaimedRewards: number;
  onSelectMode: (mode: GameMode) => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onStart: () => void;
  onOpenProfile: () => void;
  onOpenArsenal: () => void;
  onOpenQuests: () => void;
}

export function StartOverlay({
  profile,
  mode,
  unclaimedRewards,
  onSelectMode,
  onBuyUpgrade,
  onStart,
  onOpenProfile,
  onOpenArsenal,
  onOpenQuests,
}: StartOverlayProps) {
  const rank = getCommanderRank(profile);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-20">
      {/* Compact Brand Title + Mode Switcher + Quick Action Pills */}
      <div className="flex flex-col items-center text-center">
        <h1 className="text-2xl font-black tracking-tight text-white drop-shadow-[0_4px_0_rgba(15,23,42,0.85)] sm:text-3xl">
          {mode === "runner" ? "KAPI KOŞUSU" : "ORDU TOPU"}
        </h1>
        <p className="mt-0.5 rounded-full bg-slate-900/65 px-3 py-0.5 text-[11px] font-bold text-sky-200 backdrop-blur-sm">
          {mode === "runner"
            ? "Ordunu büyüt, engelleri aş, Boss'u yen!"
            : "Topu sürükle, çarpan kapılarından asker fırlat, kaleyi yık!"}
        </p>

        {/* Sleek 2-Mode Switcher Pill */}
        <div className="pointer-events-auto mt-2 grid w-full max-w-[270px] grid-cols-2 gap-1 rounded-2xl bg-slate-950/75 p-1 shadow-xl ring-1 ring-white/20 backdrop-blur-md">
          <button
            id="btn-mode-runner"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode("runner");
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-black transition ${
              mode === "runner"
                ? "bg-sky-500 text-white shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Footprints className="h-3.5 w-3.5" />
            <span>Kapı Koşusu</span>
          </button>

          <button
            id="btn-mode-cannon"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode("cannon");
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-black transition ${
              mode === "cannon"
                ? "bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Ordu Topu</span>
          </button>
        </div>

        {/* Arsenal & Daily Quests Quick Pills */}
        <div className="pointer-events-auto mt-2 flex items-center gap-2">
          <button
            id="btn-open-arsenal"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenArsenal();
            }}
            className="flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3.5 py-1.5 text-xs font-black text-amber-300 shadow-lg ring-1 ring-amber-400/40 backdrop-blur-md transition active:scale-95 hover:bg-slate-800"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Arsenal</span>
          </button>

          <button
            id="btn-open-quests"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenQuests();
            }}
            className="relative flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3.5 py-1.5 text-xs font-black text-emerald-300 shadow-lg ring-1 ring-emerald-400/40 backdrop-blur-md transition active:scale-95 hover:bg-slate-800"
          >
            <Gift className="h-3.5 w-3.5" />
            <span>Görevler</span>
            {unclaimedRewards > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white shadow">
                {unclaimedRewards}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Sliding Hand Prompt */}
      <div className="flex flex-col items-center justify-center">
        <button
          id="btn-start-drag-prompt"
          type="button"
          onClick={onStart}
          onTouchStart={onStart}
          className="pointer-events-auto flex flex-col items-center gap-1.5 rounded-3xl bg-slate-900/60 px-6 py-3 shadow-xl ring-1 ring-white/25 backdrop-blur-sm transition active:scale-95"
        >
          <div className="relative flex h-10 w-36 items-center justify-center">
            <div className="h-1.5 w-28 rounded-full bg-white/30" />
            <div className="animate-hand-slide absolute flex h-9 w-9 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-lg ring-2 ring-white">
              <Hand className="h-5 w-5" />
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-sm font-black tracking-wide text-white">
            <MoveHorizontal className="h-4 w-4 text-amber-300" />
            <span>
              {mode === "runner"
                ? "Başlamak için Sürükle!"
                : "Ateşlemek için Sürükle!"}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-slate-200/90">
            Dokun, kaydır veya A / D • ← / → kullan
          </span>
        </button>
      </div>

      {/* Bottom Permanent Upgrade Shop */}
      <div className="pointer-events-auto flex flex-col gap-1.5">
        <div className="flex items-center justify-between px-1 text-[11px] font-bold text-white drop-shadow">
          <span>Kalıcı Yükseltmeler</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenProfile();
            }}
            className="rounded-full bg-slate-900/70 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300 ring-1 ring-white/15 hover:bg-slate-800"
          >
            {profile.username} • {rank.title}
          </button>
        </div>
        <UpgradeShop
          profile={profile}
          mode={mode}
          onBuyUpgrade={onBuyUpgrade}
          compact
        />
      </div>
    </div>
  );
}
