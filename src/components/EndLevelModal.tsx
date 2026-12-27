"use client";

import { useState } from "react";
import { ArrowRight, Check, Coins, RotateCcw, Share2, Sparkles, Star, Trophy } from "lucide-react";
import type { RunSummary } from "@/game/types";
import { useLang } from "@/lib/i18n";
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
  const { locale, t } = useLang();
  const [shared, setShared] = useState(false);
  const { won } = summary;
  const stars = summary.starsEarned ?? (won ? 3 : 0);

  const handleShareScore = async () => {
    const modeLabel =
      mode === "king"
        ? t("Kral Savunması 3D", "King Defense 3D")
        : mode === "cannon"
        ? t("Ordu Topu 3D", "Mob Cannon 3D")
        : t("Kapı Koşusu 3D", "Gate Runner 3D");
    const text = t(
      `${modeLabel} Bölüm ${summary.levelNumber}'de ${summary.score.toLocaleString("tr-TR")} skor yaptım! Beni geçebilir misin?`,
      `I scored ${summary.score.toLocaleString("en-US")} on Stage ${summary.levelNumber} in ${modeLabel}! Can you beat me?`
    );
    const url = "https://kapi-kosusu.vercel.app";
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: "Kapı Koşusu 3D", text, url });
        setShared(true);
      } else if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setShared(true);
      }
      window.setTimeout(() => setShared(false), 2200);
    } catch {
      // user cancelled share sheet
    }
  };

  const defeatTitle =
    mode === "king"
      ? t("KALE DÜŞTÜ!", "CASTLE FELL!")
      : mode === "cannon"
      ? t("SAVUNMA AŞILDI!", "DEFENSE BREACHED!")
      : t("ORDUN TÜKENDİ!", "SQUAD WIPED OUT!");

  const victoryTitle =
    mode === "king"
      ? t("KALE SAVUNULDU!", "CASTLE DEFENDED!")
      : mode === "cannon"
      ? t("KIZIL KALE YIKILDI!", "FORTRESS CRUSHED!")
      : t("BÖLÜM TAMAMLANDI!", "STAGE CLEARED!");

  const upgradeHeader =
    mode === "king"
      ? t("Kral Savunması Geliştirmeleri", "King Defense Upgrades")
      : mode === "cannon"
      ? t("Ordu Topu Geliştirmeleri", "Mob Cannon Upgrades")
      : t("Kapı Koşusu Geliştirmeleri", "Gate Runner Upgrades");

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
                ? t(
                    `Sonsuz Mod #${summary.levelNumber - 20} geçildi!`,
                    `Endless Mode #${summary.levelNumber - 20} cleared!`
                  )
                : t(
                    `${summary.levelNumber}. Bölüm zaferle tamamlandı!`,
                    `Stage ${summary.levelNumber} cleared with victory!`
                  )
              : mode === "king"
              ? t(
                  "Kulelerini ve kaleni güçlendirip tekrar savun!",
                  "Upgrade your towers & castle and defend again!"
                )
              : t(
                  "Ordunu güçlendirip tekrar saldırabilirsin.",
                  "Upgrade your army and strike back!"
                )}
          </p>

          {isNewHighScore && (
            <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-3 py-0.5 text-xs font-black text-amber-300 ring-1 ring-amber-400/50">
              <Trophy className="h-3.5 w-3.5" />
              <span>{t("YENİ REKOR SKOR!", "NEW HIGH SCORE!")}</span>
            </div>
          )}
        </div>

        {/* Reward Breakdown */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-800/80 p-3 text-xs">
          <div className="flex flex-col">
            <span className="text-slate-400">{t("Kazanılan Altın", "Gold Earned")}</span>
            <div className="mt-0.5 flex items-center gap-1 text-lg font-black text-amber-400 tabular-nums">
              <Coins className="h-4 w-4" />
              <span>+{summary.totalCoinsEarned.toLocaleString(locale)}</span>
            </div>
          </div>

          <div className="flex flex-col items-end">
            <span className="text-slate-400">{t("Bölüm Skoru", "Stage Score")}</span>
            <span className="mt-0.5 text-lg font-black text-sky-300 tabular-nums">
              {summary.score.toLocaleString(locale)}
            </span>
          </div>

          {won && (
            <div className="col-span-2 mt-1 flex items-center justify-between border-t border-white/10 pt-2 text-[11px]">
              <span className="text-slate-300">
                {mode === "king" ? t("Kale Bonusu:", "Castle Bonus:") : t("Bonus Çarpanı:", "Bonus Mult:")}{" "}
                <strong className="text-emerald-400">x{summary.bonusMultiplier}</strong>
              </span>
              <span className="text-slate-300">
                {t("Altın Çarpanı:", "Gold Mult:")}{" "}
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
              {profile.coins.toLocaleString(locale)}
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
            <span>{won ? t("Sonraki Bölüm", "Next Stage") : t("Tekrar Dene", "Try Again")}</span>
            {won ? <ArrowRight className="h-5 w-5" /> : <RotateCcw className="h-5 w-5" />}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/15"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <span>{t("En İyiler", "Leaderboard")}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShareScore()}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/20 py-2 text-xs font-bold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30"
            >
              {shared ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{t("Paylaşıldı!", "Copied!")}</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-sky-300" />
                  <span>{t("Skoru Paylaş", "Share Score")}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
