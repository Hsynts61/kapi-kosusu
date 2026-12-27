"use client";

import {
  Crosshair,
  Crown,
  Footprints,
  Gift,
  Hand,
  Map,
  Play,
  Sparkles,
  Swords,
  User,
} from "lucide-react";
import { getHeroText, useLang } from "@/lib/i18n";
import { getHeroDef, type GameMode, type PlayerProfile } from "@/lib/types";

interface StartOverlayProps {
  profile: PlayerProfile;
  mode: GameMode;
  selectedLevel: number;
  unclaimedRewards: number;
  onSelectMode: (mode: GameMode) => void;
  onStart: () => void;
  onOpenMap: () => void;
  onOpenArsenal: () => void;
  onOpenQuests: () => void;
  onOpenProfile: () => void;
}

export function StartOverlay({
  profile,
  mode,
  selectedLevel,
  unclaimedRewards,
  onSelectMode,
  onStart,
  onOpenMap,
  onOpenArsenal,
  onOpenQuests,
  onOpenProfile,
}: StartOverlayProps) {
  const { lang, t } = useLang();
  const isCannon = mode === "cannon";
  const isKing = mode === "king";
  const hero = getHeroDef(profile.equipped_hero);
  const heroText = getHeroText(hero.id, lang);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-14">
      {/* Top 3D Title & Clean 3-Mode Pill */}
      <div className="flex flex-col items-center text-center">
        <div className="animate-float-3d flex flex-col items-center">
          <h1 className="title-3d-extrude text-[28px] font-black leading-none tracking-tight text-white sm:text-[32px]">
            {isKing
              ? t("KRAL SAVUNMASI 3D", "KING DEFENSE 3D")
              : isCannon
              ? t("ORDU TOPU 3D", "MOB CANNON 3D")
              : t("KAPI KOŞUSU 3D", "GATE RUNNER 3D")}
          </h1>
          <p className="mt-1.5 rounded-full bg-slate-950/60 px-3 py-0.5 text-[11px] font-bold text-sky-100 backdrop-blur-sm">
            {isKing
              ? t(
                  `Bölüm ${profile.king_level} • Kuleleri kur, kaleyi savun!`,
                  `Stage ${profile.king_level} • Build towers, defend the castle!`
                )
              : isCannon
              ? t(
                  `Bölüm ${profile.mob_level} • Topu sürükle, kaleyi yık!`,
                  `Stage ${profile.mob_level} • Drag cannon, crush the fortress!`
                )
              : t(
                  `Bölüm ${selectedLevel} • Kahraman: ${hero.emoji} ${heroText.name}`,
                  `Stage ${selectedLevel} • Hero: ${hero.emoji} ${heroText.name}`
                )}
          </p>
        </div>

        {/* Sleek 3D 3-Mode Switcher */}
        <div className="pointer-events-auto mt-2.5 grid w-full max-w-[338px] grid-cols-3 gap-1 rounded-2xl border-b-4 border-slate-950 bg-slate-900/85 p-1 shadow-2xl ring-1 ring-white/20 backdrop-blur-md">
          <button
            id="btn-mode-runner"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode("runner");
            }}
            className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-black transition active:translate-y-0.5 ${
              mode === "runner"
                ? "border-b-2 border-sky-700 bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Footprints className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t("Kapı Koşusu", "Gate Runner")}</span>
          </button>

          <button
            id="btn-mode-cannon"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode("cannon");
            }}
            className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-black transition active:translate-y-0.5 ${
              isCannon
                ? "border-b-2 border-rose-800 bg-gradient-to-b from-amber-400 to-rose-600 text-white shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t("Ordu Topu", "Mob Cannon")}</span>
          </button>

          <button
            id="btn-mode-king"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode("king");
            }}
            className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-black transition active:translate-y-0.5 ${
              isKing
                ? "border-b-2 border-emerald-800 bg-gradient-to-b from-emerald-400 to-green-600 text-white shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Crown className="h-3.5 w-3.5 shrink-0 text-amber-200" />
            <span className="truncate">{t("Kral Savun", "King Defense")}</span>
          </button>
        </div>
      </div>

      {/* Wide Open Center Showcase */}
      <div className="flex flex-1 flex-col items-center justify-end pb-3.5">
        <div className="pointer-events-auto flex flex-col items-center gap-2">
          <button
            id="btn-start-drag-prompt"
            type="button"
            onClick={onStart}
            onTouchStart={onStart}
            className={`relative flex items-center justify-center gap-2.5 overflow-hidden rounded-2xl px-11 py-3.5 text-lg font-black tracking-wide text-white transition ${
              isKing
                ? "btn-3d-play bg-gradient-to-b from-amber-400 via-emerald-500 to-green-700"
                : isCannon
                ? "btn-3d-play-cannon bg-gradient-to-b from-amber-400 via-orange-500 to-rose-600"
                : "btn-3d-play bg-gradient-to-b from-emerald-400 via-emerald-500 to-teal-600"
            }`}
          >
            <span
              aria-hidden="true"
              className="animate-sheen pointer-events-none absolute inset-y-0 left-0 w-16 bg-white/30 blur-[2px]"
            />
            <Play className="h-5 w-5 fill-white" />
            <span>{t("OYNA", "PLAY")}</span>
          </button>

          <div className="flex items-center gap-2 rounded-full bg-slate-950/60 px-3.5 py-1 text-[11px] font-bold text-white/95 ring-1 ring-white/15 backdrop-blur-sm">
            <div className="relative flex h-4 w-14 items-center justify-center">
              <div className="h-1 w-10 rounded-full bg-white/30" />
              <div className="animate-hand-slide absolute flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow">
                <Hand className="h-2.5 w-2.5" />
              </div>
            </div>
            <span>{t("veya sürükleyerek başla", "or drag to start")}</span>
          </div>
        </div>
      </div>

      {/* Clean AAA Mobile 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label={t("Ana Menü", "Main Menu")}
        className="pointer-events-auto grid grid-cols-5 gap-1 rounded-2xl border-t border-white/15 bg-slate-950/90 p-1.5 shadow-2xl ring-1 ring-white/15 backdrop-blur-md"
      >
        <button
          type="button"
          onClick={onStart}
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl bg-sky-500/25 py-1.5 text-sky-300 ring-1 ring-sky-400/50"
        >
          <Swords className="h-4 w-4" />
          <span className="text-[10px] font-black">{t("Savaş", "Battle")}</span>
        </button>

        <button
          id="btn-nav-map"
          type="button"
          onClick={onOpenMap}
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          <Map className="h-4 w-4 text-emerald-400" />
          <span className="text-[10px] font-bold">{t("Harita", "Map")}</span>
        </button>

        <button
          id="btn-open-arsenal"
          type="button"
          onClick={onOpenArsenal}
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          <Sparkles className="h-4 w-4 text-amber-400" />
          <span className="text-[10px] font-bold">{t("Arsenal", "Arsenal")}</span>
        </button>

        <button
          id="btn-open-quests"
          type="button"
          onClick={onOpenQuests}
          className="relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          <Gift className="h-4 w-4 text-rose-400" />
          <span className="text-[10px] font-bold">{t("Görevler", "Quests")}</span>
          {unclaimedRewards > 0 && (
            <span className="absolute right-1.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white ring-1 ring-white">
              {unclaimedRewards}
            </span>
          )}
        </button>

        <button
          id="btn-nav-profile"
          type="button"
          onClick={onOpenProfile}
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          <User className="h-4 w-4 text-sky-400" />
          <span className="text-[10px] font-bold">{t("Profil", "Profile")}</span>
        </button>
      </nav>
    </div>
  );
}
