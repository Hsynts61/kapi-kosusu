"use client";

import {
  Coins,
  Crown,
  Flame,
  Magnet,
  Music,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import type { HudSnapshot } from "@/game/types";
import { useLang } from "@/lib/i18n";
import { getAvatarOption, type GameMode, type PlayerProfile } from "@/lib/types";

interface GameHudProps {
  hud: HudSnapshot;
  mode: GameMode;
  profile: PlayerProfile;
  muted: boolean;
  musicMuted: boolean;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onOpenLeaderboard: () => void;
  onOpenProfile: () => void;
}

export function GameHud({
  hud,
  mode,
  profile,
  muted,
  musicMuted,
  onToggleMute,
  onToggleMusic,
  onOpenLeaderboard,
  onOpenProfile,
}: GameHudProps) {
  const { lang, locale, toggleLang, t } = useLang();

  const levelLabel = hud.isEndless
    ? `${t("SONSUZ", "ENDLESS")} #${hud.levelNumber - 20}`
    : `${t("SV.", "LV.")}${hud.levelNumber}`;

  const isActiveRun =
    hud.phase === "running" ||
    hud.phase === "clashing" ||
    hud.phase === "bonus";

  const displayedCoins =
    isActiveRun && mode !== "king" ? profile.coins + hud.runCoins : profile.coins;
  const avatar = getAvatarOption(profile.avatar);

  const translateBiomeBadge = (raw?: string) => {
    if (!raw || lang === "tr") return raw;
    if (raw === "Çöl Kanyonu") return "Desert Canyon";
    if (raw === "Buzul Kalesi") return "Glacier Fort";
    if (raw === "Lav Yanardağı") return "Lava Volcano";
    if (raw === "Siber Şehir") return "Cyber City";
    if (raw === "Kanyon Arenası") return "Canyon Arena";
    if (raw.startsWith("Dalga ")) return raw.replace("Dalga ", "Wave ");
    return raw;
  };

  const translateWeaponBadge = (raw?: string) => {
    if (!raw || lang === "tr") return raw;
    if (raw.includes("Tabanca")) return raw.replace("Tabanca", "Pistol");
    if (raw.includes("Taarruz Tüfeği")) return raw.replace("Taarruz Tüfeği", "Assault Rifle");
    if (raw.includes("Pompalı")) return raw.replace("3'lü Pompalı", "Triple Shotgun");
    if (raw.includes("Lazer Topu")) return raw.replace("Lazer Topu", "Laser Cannon");
    return raw;
  };

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-1.5 px-2.5 pt-2.5">
      {/* Top Bar — single-line locked so mobile never wraps */}
      <div className="flex items-center justify-between gap-1">
        {/* Left: Profile Avatar + Coins Pill */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1">
          <button
            id="btn-profile"
            type="button"
            onClick={onOpenProfile}
            aria-label={t("Komutan Profili", "Commander Profile")}
            title={t("Komutan Profili", "Commander Profile")}
            className={`flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br ${avatar.bg} text-base shadow-lg ring-2 ring-white/40 transition active:scale-90`}
          >
            {avatar.emoji}
          </button>
          <div
            id="hud-coins"
            className="flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-900/80 px-2 py-1 text-amber-300 shadow-lg ring-1 ring-white/15 backdrop-blur-md"
          >
            <Coins className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="text-xs font-black tracking-tight text-white tabular-nums">
              {displayedCoins.toLocaleString(locale)}
            </span>
          </div>
        </div>

        {/* Center Level + Biome Pill (guaranteed single-line!) */}
        <div className="flex min-w-0 flex-col items-center justify-center gap-0.5">
          <div className="flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-900/80 px-2 py-1 text-[11px] font-black tracking-wide text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md">
            {hud.isEndless ? (
              <Flame className="h-3 w-3 shrink-0 text-orange-400" />
            ) : (
              <Crown className="h-3 w-3 shrink-0 text-amber-400" />
            )}
            <span>{levelLabel}</span>
            {hud.biomeName && (
              <span className="max-w-[74px] truncate rounded bg-white/15 px-1 py-0.5 text-[9px] font-extrabold text-sky-200">
                {translateBiomeBadge(hud.biomeName)}
              </span>
            )}
          </div>
          {hud.routeName && (
            <span className="max-w-[175px] truncate rounded-full bg-amber-500/20 px-2 py-0.5 text-[9px] font-extrabold tracking-wide text-amber-200 ring-1 ring-amber-400/30 backdrop-blur-sm">
              {lang === "en" && hud.routeNameEn ? hud.routeNameEn : hud.routeName}
            </span>
          )}
        </div>

        {/* Right Controls: Language, Leaderboard, Music, SFX */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1">
          <button
            id="btn-lang-toggle"
            type="button"
            onClick={toggleLang}
            aria-label={t("İngilizceye geç", "Switch to Turkish")}
            title={t("Dil: Türkçe (EN için dokun)", "Language: English (tap for TR)")}
            className="flex h-8 items-center justify-center rounded-full bg-slate-900/80 px-2 text-[10px] font-black tracking-wider text-sky-200 shadow-lg ring-1 ring-white/15 backdrop-blur-md transition hover:bg-slate-800 active:scale-90"
          >
            {lang === "tr" ? "TR" : "EN"}
          </button>
          <button
            id="btn-leaderboard"
            type="button"
            onClick={onOpenLeaderboard}
            aria-label={t("En İyiler", "Leaderboard")}
            title={t("En İyiler (Top 50)", "Leaderboard (Top 50)")}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/80 text-amber-400 shadow-lg ring-1 ring-white/15 backdrop-blur-md transition active:scale-90"
          >
            <Trophy className="h-3.5 w-3.5" />
          </button>
          <button
            id="btn-music-toggle"
            type="button"
            onClick={onToggleMusic}
            aria-label={
              musicMuted ? t("Müziği Aç", "Enable Music") : t("Müziği Kapat", "Mute Music")
            }
            title={
              musicMuted ? t("Müziği Aç", "Enable Music") : t("Müziği Kapat", "Mute Music")
            }
            className={`flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/80 shadow-lg ring-1 ring-white/15 backdrop-blur-md transition active:scale-90 ${
              musicMuted ? "text-slate-500" : "text-emerald-400"
            }`}
          >
            <Music className="h-3.5 w-3.5" />
          </button>
          <button
            id="btn-sound-toggle"
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? t("Sesi Aç", "Enable SFX") : t("Sesi Kapat", "Mute SFX")}
            title={muted ? t("Sesi Aç", "Enable SFX") : t("Sesi Kapat", "Mute SFX")}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/80 text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md transition active:scale-90"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-sky-400" />
            )}
          </button>
        </div>
      </div>

      {/* Track / Fortress / Wave Progress Bar */}
      {isActiveRun && (
        <>
          <div className="mx-auto flex w-full max-w-[230px] items-center gap-2">
            <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-slate-900/65 p-0.5 ring-1 ring-white/20 backdrop-blur-sm">
              <div
                className={`h-full rounded-full transition-[width] duration-100 ${
                  mode === "king"
                    ? "bg-gradient-to-r from-emerald-400 to-amber-400"
                    : mode === "cannon"
                    ? "bg-gradient-to-r from-amber-400 to-rose-500"
                    : "bg-gradient-to-r from-sky-400 to-emerald-400"
                }`}
                style={{ width: `${Math.round(hud.progress * 100)}%` }}
              />
            </div>
            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-[10px] font-black text-white shadow ring-1 ring-white/40">
              {mode === "king" ? "👑" : mode === "cannon" ? "K" : "B"}
            </div>
          </div>

          <div className="mx-auto flex flex-wrap items-center justify-center gap-1.5">
            <div className="rounded-full bg-slate-900/70 px-3 py-0.5 text-[11px] font-bold text-sky-200 backdrop-blur-sm">
              {t("Skor:", "Score:")}{" "}
              <span className="font-black text-white tabular-nums">
                {hud.score.toLocaleString(locale)}
              </span>
            </div>

            {mode === "king" && (
              <>
                <div className="rounded-full bg-amber-500/90 px-2.5 py-0.5 text-[11px] font-black text-slate-950 shadow ring-1 ring-white/40 tabular-nums">
                  🪙 {hud.runCoins}
                </div>
                <div className="rounded-full bg-blue-600/90 px-2.5 py-0.5 text-[11px] font-black text-white shadow ring-1 ring-white/30 tabular-nums">
                  🏰 {t("Kale:", "Castle:")} {hud.squadCount}
                </div>
              </>
            )}

            {mode === "runner" && hud.weaponName && (
              <div className="rounded-full bg-amber-500/90 px-2.5 py-0.5 text-[11px] font-black text-slate-950 shadow ring-1 ring-white/40">
                {translateWeaponBadge(hud.weaponName)}
              </div>
            )}

            {mode === "cannon" && (
              <div className="rounded-full bg-sky-600/85 px-2.5 py-0.5 text-[11px] font-black text-white shadow ring-1 ring-white/30">
                {t("Ordu:", "Army:")} {hud.squadCount}
              </div>
            )}

            {hud.hasShield && (
              <div className="flex items-center gap-1 rounded-full bg-sky-500/85 px-2.5 py-0.5 text-[11px] font-black text-white shadow ring-1 ring-sky-200/70">
                <Shield className="h-3 w-3" />
                <span>{t("KALKAN", "SHIELD")}</span>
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
                <span className="tabular-nums">
                  {t("2x GÜÇ", "2x POWER")} {hud.powerBoostSeconds}s
                </span>
              </div>
            )}

            {hud.comboCount >= 2 && (
              <div className="flex items-center gap-0.5 rounded-full bg-emerald-500/85 px-2.5 py-0.5 text-[11px] font-black text-white shadow ring-1 ring-emerald-200/70">
                <Zap className="h-3 w-3" />
                <span className="tabular-nums">x{hud.comboCount}</span>
              </div>
            )}
          </div>
        </>
      )}
    </header>
  );
}
