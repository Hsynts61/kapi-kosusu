"use client";

import {
  Crosshair,
  Footprints,
  Gift,
  Hand,
  Play,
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
  const isCannon = mode === "cannon";

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-20">
      {/* Top Cinematic 3D Title Stage & Mode Switcher */}
      <div className="flex flex-col items-center text-center">
        <div className="animate-float-3d flex flex-col items-center">
          <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-slate-950/65 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-[0.18em] text-amber-300 ring-1 ring-amber-400/40 backdrop-blur-md">
            <span>3D WEBGL ARENA</span>
          </div>
          <h1 className="title-3d-extrude text-[30px] font-black leading-none tracking-tight text-white sm:text-[34px]">
            {isCannon ? "ORDU TOPU 3D" : "KAPI KOŞUSU 3D"}
          </h1>
          <p className="mt-1.5 rounded-full bg-slate-950/55 px-3 py-0.5 text-[11px] font-bold text-sky-100 backdrop-blur-sm">
            {isCannon
              ? "3D topu sürükle, çarpan kapılarından fırlat, kaleyi yık!"
              : "Ateş et, kırmızı kapıları maviye çevir, Boss'u indir!"}
          </p>
        </div>

        {/* 3D Tactile Mode Switcher */}
        <div className="pointer-events-auto mt-2.5 grid w-full max-w-[276px] grid-cols-2 gap-1.5 rounded-2xl border-b-4 border-slate-950 bg-slate-900/80 p-1.5 shadow-2xl ring-1 ring-white/20 backdrop-blur-md">
          <button
            id="btn-mode-runner"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode("runner");
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-black transition active:translate-y-0.5 ${
              !isCannon
                ? "border-b-2 border-sky-700 bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-lg"
                : "text-slate-300 hover:bg-white/5 hover:text-white"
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
            className={`flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-black transition active:translate-y-0.5 ${
              isCannon
                ? "border-b-2 border-rose-800 bg-gradient-to-b from-amber-400 to-rose-600 text-white shadow-lg"
                : "text-slate-300 hover:bg-white/5 hover:text-white"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Ordu Topu</span>
          </button>
        </div>

        {/* Floating 3D Side Action Pills (Arsenal & Quests) */}
        <div className="pointer-events-auto mt-2 flex items-center gap-2">
          <button
            id="btn-open-arsenal"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenArsenal();
            }}
            className="flex items-center gap-1.5 rounded-xl border-b-[3px] border-amber-700 bg-gradient-to-b from-amber-400 to-amber-500 px-3.5 py-1.5 text-xs font-black text-slate-950 shadow-lg transition active:translate-y-0.5 hover:brightness-105"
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
            className="relative flex items-center gap-1.5 rounded-xl border-b-[3px] border-emerald-800 bg-gradient-to-b from-emerald-400 to-emerald-600 px-3.5 py-1.5 text-xs font-black text-white shadow-lg transition active:translate-y-0.5 hover:brightness-105"
          >
            <Gift className="h-3.5 w-3.5" />
            <span>Görevler</span>
            {unclaimedRewards > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white shadow ring-2 ring-white">
                {unclaimedRewards}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Open Center Window — shows live orbiting 3D WebGL squad/cannon stage clearly! */}
      <div className="flex flex-1 flex-col items-center justify-end pb-3">
        <div className="pointer-events-auto flex flex-col items-center gap-2">
          {/* Chunky 3D OYNA Hero Button with Sheen Sweep */}
          <button
            id="btn-start-drag-prompt"
            type="button"
            onClick={onStart}
            onTouchStart={onStart}
            className={`relative flex items-center justify-center gap-2.5 overflow-hidden rounded-2xl px-10 py-3.5 text-lg font-black tracking-wide text-white transition ${
              isCannon
                ? "btn-3d-play-cannon bg-gradient-to-b from-amber-400 via-orange-500 to-rose-600"
                : "btn-3d-play bg-gradient-to-b from-emerald-400 via-emerald-500 to-teal-600"
            }`}
          >
            <span
              aria-hidden="true"
              className="animate-sheen pointer-events-none absolute inset-y-0 left-0 w-16 bg-white/30 blur-[2px]"
            />
            <Play className="h-5 w-5 fill-white" />
            <span>OYNA</span>
          </button>

          {/* Compact Sliding Hand Drag Hint */}
          <div className="flex items-center gap-2 rounded-full bg-slate-950/60 px-3.5 py-1 text-[11px] font-bold text-white/95 ring-1 ring-white/15 backdrop-blur-sm">
            <div className="relative flex h-4 w-16 items-center justify-center">
              <div className="h-1 w-12 rounded-full bg-white/30" />
              <div className="animate-hand-slide absolute flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow">
                <Hand className="h-2.5 w-2.5" />
              </div>
            </div>
            <span>veya başlamak için sürükle</span>
          </div>
        </div>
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
            className="rounded-full border-b-2 border-slate-950 bg-slate-900/80 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300 ring-1 ring-white/20 hover:bg-slate-800"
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
