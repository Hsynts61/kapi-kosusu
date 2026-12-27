"use client";

import { Check, Coins, Gift, Lock, Map, Play, Star, X } from "lucide-react";
import { getChapterName, useLang } from "@/lib/i18n";
import { CHAPTER_DEFINITIONS, type PlayerProfile } from "@/lib/types";

interface CampaignMapModalProps {
  profile: PlayerProfile;
  selectedLevel: number;
  onClose: () => void;
  onSelectLevel: (level: number) => void;
  onClaimChapterChest: (chapterId: number) => void;
}

export function CampaignMapModal({
  profile,
  selectedLevel,
  onClose,
  onSelectLevel,
  onClaimChapterChest,
}: CampaignMapModalProps) {
  const { lang, t } = useLang();
  const totalStars = Object.values(profile.level_stars).reduce((a, b) => a + b, 0);

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop flex max-h-[86%] w-full max-w-[368px] flex-col overflow-hidden rounded-3xl border border-white/20 bg-slate-900 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
              <Map className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-black leading-tight">
                {t("Dünya Sefer Haritası", "World Campaign Map")}
              </h2>
              <div className="flex items-center gap-1 text-[11px] font-bold text-amber-300">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                <span>
                  {totalStars} / 60 {t("Yıldız", "Stars")}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t("Haritayı Kapat", "Close Map")}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 4 Biome Chapters */}
        <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
          {CHAPTER_DEFINITIONS.map((ch) => {
            const levels = Array.from(
              { length: ch.endLevel - ch.startLevel + 1 },
              (_, i) => ch.startLevel + i
            );
            const chapterStars = levels.reduce(
              (sum, lvl) => sum + (profile.level_stars[String(lvl)] ?? 0),
              0
            );
            const chestClaimed = profile.claimed_chapters.includes(ch.id);
            const canClaimChest = !chestClaimed && chapterStars >= ch.starsRequired;

            return (
              <div
                key={ch.id}
                className="overflow-hidden rounded-2xl bg-slate-800/75 ring-1 ring-white/10"
              >
                {/* Chapter Banner */}
                <div
                  className={`flex items-center justify-between bg-gradient-to-r ${ch.accent} px-3 py-2`}
                >
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-wider text-white/80">
                      {t(
                        `Bölge ${ch.id} • Bölüm ${ch.startLevel}-${ch.endLevel}`,
                        `Chapter ${ch.id} • Stages ${ch.startLevel}-${ch.endLevel}`
                      )}
                    </div>
                    <div className="text-sm font-black text-white">
                      {getChapterName(ch.id, lang)}
                    </div>
                  </div>

                  {/* Chapter Chest */}
                  <button
                    type="button"
                    disabled={!canClaimChest}
                    onClick={() => onClaimChapterChest(ch.id)}
                    className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-black transition active:scale-95 ${
                      chestClaimed
                        ? "bg-slate-950/40 text-emerald-200"
                        : canClaimChest
                        ? "animate-pulse bg-amber-300 text-slate-950 shadow-lg ring-2 ring-white"
                        : "bg-slate-950/35 text-white/85"
                    }`}
                  >
                    {chestClaimed ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>{t("Açıldı", "Claimed")}</span>
                      </>
                    ) : canClaimChest ? (
                      <>
                        <Gift className="h-3.5 w-3.5" />
                        <span>+{ch.chestReward}</span>
                      </>
                    ) : (
                      <>
                        <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                        <span>
                          {chapterStars}/{ch.starsRequired}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {/* 5 Level Nodes */}
                <div className="grid grid-cols-5 gap-1.5 p-2.5">
                  {levels.map((lvl) => {
                    const unlocked = lvl <= profile.current_level;
                    const isCurrent = lvl === selectedLevel;
                    const stars = profile.level_stars[String(lvl)] ?? 0;

                    return (
                      <button
                        key={lvl}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => onSelectLevel(lvl)}
                        className={`flex flex-col items-center justify-center rounded-xl py-2 transition active:scale-95 ${
                          isCurrent
                            ? "bg-sky-500 text-white shadow-lg ring-2 ring-white"
                            : unlocked
                            ? "bg-slate-900/80 text-white hover:bg-slate-700"
                            : "cursor-not-allowed bg-slate-950/50 text-slate-500 opacity-60"
                        }`}
                      >
                        <span className="text-xs font-black">
                          {unlocked ? lvl : <Lock className="h-3.5 w-3.5" />}
                        </span>
                        {unlocked && (
                          <div className="mt-1 flex gap-0.5">
                            {[1, 2, 3].map((s) => (
                              <Star
                                key={s}
                                className={`h-2.5 w-2.5 ${
                                  s <= stars
                                    ? "fill-amber-400 text-amber-400"
                                    : "text-slate-600"
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {profile.current_level > 20 && (
            <button
              type="button"
              onClick={() => onSelectLevel(profile.current_level)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-600 py-3 text-xs font-black text-white shadow-lg"
            >
              <Play className="h-4 w-4 fill-white" />
              <span>
                {t(
                  `Sonsuz Mod: Bölüm ${profile.current_level} Oyna`,
                  `Endless Mode: Play Stage ${profile.current_level}`
                )}
              </span>
              <Coins className="h-3.5 w-3.5 text-amber-200" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
