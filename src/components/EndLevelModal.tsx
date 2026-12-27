"use client";

import { ArrowRight, Coins, RotateCcw, Sparkles, Star, Trophy } from "lucide-react";
import type { RunSummary } from "@/game/types";
import type { GameMode, PlayerProfile, UpgradeKey } from "@/lib/types";
import { UpgradeShop } from "./UpgradeShop";

interface EndLevelModalProps {
  summary: RunSummary;
  profile: PlayerProfile;
  mode: GameMode;
  isNewHighScore: boolean;
  onContinue: () => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onOpenLeaderboard: () => void;
}

export function EndLevelModal({
  summary,
  profile,
  mode,
  isNewHighScore,
  onContinue,
  onBuyUpgrade,
  onOpenLeaderboard,
}: EndLevelModalProps) {
  const { won } = summary;
  const stars = summary.starsEarned ?? (won ? 3 : 0);

  const defeatTitle =
    mode === "king"
      ? "KALE DÜŞTÜ!"
      : mode === "cannon"
      ? "SAVUNMA AŞILDI!"
      : "ORDUN TÜKENDİ!";

  const victoryTitle =
    mode === "king"
      ? "KALE SAVUNULDU!"
      : mode === "cannon"
      ? "KIZIL KALE YIKILDI!"
      : "BÖLÜM TAMAMLANDI!";

  const upgradeHeader =
    mode === "king"
      ? "Kral Savunması Geliştirmeleri"
      : mode === "cannon"
      ? "Ordu Topu Geliştirmeleri"
      : "Kapı Koşusu Geliştirmeleri";

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
      <div className="animate-modal-pop flex w-full max-w-[355px] flex-col gap-3.5 rounded-3xl border border-white/20 bg-slate-900/95 p-4 text-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-col items-center text-center">
          {won ? (
            <div className="mb-1.5 flex items-center gap-1.5">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`h-8 w-8 transition-transform ${
                    s <= stars
                      ? "scale-110 fill-amber-400 text-amber-300 drop-shadow-[0_0_12px_rgba(250,204,21,0.7)]"
                      : "text-slate-700"
                  }`}
                />
              ))}
            </div>
          ) : (
            <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-red-700 text-white shadow-lg">
              <RotateCcw className="h-7 w-7" />
            </div>
          )}

          <h2 className="flex items-center gap-1.5 text-2xl font-black tracking-tight">
            {won && <Sparkles className="h-5 w-5 text-amber-300" />}
            <span>{won ? victoryTitle : defeatTitle}</span>
          </h2>

          <p className="mt-0.5 text-xs font-semibold text-slate-300">
            {won
              ? summary.isEndless
                ? `Sonsuz Mod #${summary.levelNumber - 20} geçildi!`
                : `${summary.levelNumber}. Bölüm zaferle tamamlandı!`
              : mode === "king"
              ? "Kulelerini ve kaleni güçlendirip tekrar savun!"
              : "Ordunu güçlendirip tekrar saldırabilirsin."}
          </p>

          {isNewHighScore && (
            <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-3 py-0.5 text-xs font-black text-amber-300 ring-1 ring-amber-400/50">
              <Trophy className="h-3.5 w-3.5" />
              <span>YENİ REKOR SKOR!</span>
            </div>
          )}
        </div>

        {/* Reward Breakdown */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-800/80 p-3 text-xs">
          <div className="flex flex-col">
            <span className="text-slate-400">Kazanılan Altın</span>
            <div className="mt-0.5 flex items-center gap-1 text-lg font-black text-amber-400 tabular-nums">
              <Coins className="h-4 w-4" />
              <span>+{summary.totalCoinsEarned.toLocaleString("tr-TR")}</span>
            </div>
          </div>

          <div className="flex flex-col items-end">
            <span className="text-slate-400">Bölüm Skoru</span>
            <span className="mt-0.5 text-lg font-black text-sky-300 tabular-nums">
              {summary.score.toLocaleString("tr-TR")}
            </span>
          </div>

          {won && (
            <div className="col-span-2 mt-1 flex items-center justify-between border-t border-white/10 pt-2 text-[11px]">
              <span className="text-slate-300">
                {mode === "king" ? "Kale Bonusu:" : "Bonus Çarpanı:"}{" "}
                <strong className="text-emerald-400">x{summary.bonusMultiplier}</strong>
              </span>
              <span className="text-slate-300">
                Altın Çarpanı:{" "}
                <strong className="text-amber-300">x{summary.incomeMultiplier}</strong>
              </span>
            </div>
          )}
        </div>

        {/* Mode-Specific Inline Upgrades */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between px-0.5 text-[11px] font-bold text-slate-300">
            <span>{upgradeHeader}</span>
            <span className="flex items-center gap-1 text-amber-300 tabular-nums">
              <Coins className="h-3 w-3" />
              {profile.coins.toLocaleString("tr-TR")}
            </span>
          </div>
          <UpgradeShop
            profile={profile}
            mode={mode}
            onBuyUpgrade={onBuyUpgrade}
            compact
          />
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2 pt-1">
          <button
            id="btn-next-or-retry"
            type="button"
            onClick={onContinue}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-black text-white shadow-lg transition active:scale-95 ${
              won
                ? "bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400"
                : "bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500"
            }`}
          >
            <span>{won ? "Sonraki Bölüm" : "Tekrar Dene"}</span>
            {won ? <ArrowRight className="h-5 w-5" /> : <RotateCcw className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/15"
          >
            <Trophy className="h-3.5 w-3.5 text-amber-400" />
            <span>En İyiler Tablosunu Gör</span>
          </button>
        </div>
      </div>
    </div>
  );
}
