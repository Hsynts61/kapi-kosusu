"use client";

import { useState } from "react";
import { Calendar, Check, Coins, Gift, Sparkles, Target, X } from "lucide-react";
import { getQuestText, useLang } from "@/lib/i18n";
import {
  STREAK_REWARDS,
  WHEEL_PRIZES,
  type DailyQuestItem,
  type DailyState,
} from "@/lib/quests";

interface QuestsModalProps {
  daily: DailyState;
  onClose: () => void;
  onClaimStreak: () => void;
  onClaimQuest: (questId: DailyQuestItem["id"]) => void;
  onSpinWheelWin: (coins: number) => void;
}

export function QuestsModal({
  daily,
  onClose,
  onClaimStreak,
  onClaimQuest,
  onSpinWheelWin,
}: QuestsModalProps) {
  const { lang, locale, t } = useLang();
  const [spinning, setSpinning] = useState(false);
  const [wheelDeg, setWheelDeg] = useState(0);
  const [wonCoins, setWonCoins] = useState<number | null>(null);

  const streakClaimedToday = daily.lastStreakClaimDate === daily.dateKey;
  const wheelSpunToday = daily.lastWheelSpinDate === daily.dateKey;
  const todayReward = STREAK_REWARDS[Math.max(0, Math.min(6, daily.streakDay - 1))];

  const handleSpin = () => {
    if (spinning || wheelSpunToday) return;
    setSpinning(true);
    setWonCoins(null);
    const chosenIdx = Math.floor(Math.random() * WHEEL_PRIZES.length);
    const prize = WHEEL_PRIZES[chosenIdx];
    const sliceDeg = 360 / WHEEL_PRIZES.length;
    const targetRotation =
      wheelDeg + 1440 + (360 - (chosenIdx * sliceDeg + sliceDeg / 2));
    setWheelDeg(targetRotation);

    window.setTimeout(() => {
      setSpinning(false);
      setWonCoins(prize.coins);
      onSpinWheelWin(prize.coins);
    }, 2600);
  };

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
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <Gift className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-black leading-tight">
                {t("Görevler & Şans Çarkı", "Quests & Lucky Wheel")}
              </h2>
              <span className="text-[11px] font-semibold text-slate-400">
                {t(
                  "Günlük ödüller, seri ve ücretsiz çark",
                  "Daily rewards, streak & free spin"
                )}
              </span>
            </div>
          </div>

          <button
            id="btn-close-quests"
            type="button"
            onClick={onClose}
            aria-label={t("Kapat", "Close")}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
          {/* Daily Lucky Spin Wheel */}
          <div className="rounded-2xl bg-slate-800/85 p-3 ring-1 ring-amber-400/35">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                <Sparkles className="h-4 w-4" />
                <span>{t("Günlük Şans Çarkı", "Daily Lucky Wheel")}</span>
              </div>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                {wheelSpunToday
                  ? t("Yarın Tekrar", "Tomorrow Again")
                  : t("1 Ücretsiz Hak", "1 Free Spin")}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              {/* Animated Conic Wheel */}
              <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
                <div className="absolute -top-1.5 z-10 h-0 w-0 border-x-[7px] border-t-[11px] border-x-transparent border-t-white drop-shadow" />
                <div
                  className="h-22 w-22 rounded-full border-4 border-amber-300 shadow-lg transition-transform duration-[2600ms] ease-out"
                  style={{
                    transform: `rotate(${wheelDeg}deg)`,
                    background: `conic-gradient(${WHEEL_PRIZES.map(
                      (p, idx) =>
                        `${p.color} ${(idx * 100) / WHEEL_PRIZES.length}% ${
                          ((idx + 1) * 100) / WHEEL_PRIZES.length
                        }%`
                    ).join(", ")})`,
                  }}
                />
                <div className="absolute flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-black text-amber-300 ring-2 ring-amber-300">
                  ★
                </div>
              </div>

              <div className="flex flex-1 flex-col gap-1.5">
                <div className="text-[11px] leading-snug text-slate-300">
                  {wonCoins !== null ? (
                    <span className="font-black text-amber-300">
                      {t(
                        `TEBRİKLER! +${wonCoins} ALTIN!`,
                        `CONGRATS! +${wonCoins} GOLD!`
                      )}
                    </span>
                  ) : (
                    t(
                      "Çarkı çevir, 1.000 Altın Jackpot şansını yakala!",
                      "Spin the wheel for a chance at the 1,000 Gold Jackpot!"
                    )
                  )}
                </div>
                <button
                  id="btn-spin-wheel"
                  type="button"
                  disabled={spinning || wheelSpunToday}
                  onClick={handleSpin}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-black transition active:scale-95 ${
                    wheelSpunToday && !spinning
                      ? "cursor-default bg-slate-700/70 text-slate-400"
                      : "bg-gradient-to-r from-amber-400 to-rose-500 text-white shadow-lg hover:brightness-105"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {spinning
                      ? t("Dönüyor...", "Spinning...")
                      : wheelSpunToday
                      ? t("Bugün Çevrildi", "Spun Today")
                      : t("ÇARKI ÇEVİR!", "SPIN WHEEL!")}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* 7-Day Login Streak */}
          <div className="rounded-2xl bg-slate-800/80 p-3 ring-1 ring-white/10">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                <Calendar className="h-4 w-4" />
                <span>{t("7 Günlük Giriş Serisi", "7-Day Login Streak")}</span>
              </div>
              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-300">
                {t(`Gün ${daily.streakDay}/7`, `Day ${daily.streakDay}/7`)}
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {STREAK_REWARDS.map((amt, idx) => {
                const dayNum = idx + 1;
                const isPast =
                  dayNum < daily.streakDay ||
                  (dayNum === daily.streakDay && streakClaimedToday);
                const isCurrent = dayNum === daily.streakDay && !streakClaimedToday;

                return (
                  <div
                    key={dayNum}
                    className={`flex flex-col items-center rounded-xl py-1.5 text-center ${
                      isCurrent
                        ? "bg-amber-400 text-slate-950 ring-2 ring-white"
                        : isPast
                        ? "bg-emerald-500/25 text-emerald-300"
                        : "bg-slate-900/70 text-slate-400"
                    }`}
                  >
                    <span className="text-[9px] font-bold">
                      {t(`G${dayNum}`, `D${dayNum}`)}
                    </span>
                    {isPast ? (
                      <Check className="mt-0.5 h-3.5 w-3.5" />
                    ) : (
                      <span className="mt-0.5 text-[10px] font-black tabular-nums">
                        {amt}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              id="btn-claim-streak"
              type="button"
              disabled={streakClaimedToday}
              onClick={onClaimStreak}
              className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-black transition active:scale-95 ${
                streakClaimedToday
                  ? "cursor-default bg-slate-700/70 text-slate-400"
                  : "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-lg hover:brightness-105"
              }`}
            >
              {streakClaimedToday ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>
                    {t("Bugünkü Giriş Ödülü Alındı", "Today's Login Reward Claimed")}
                  </span>
                </>
              ) : (
                <>
                  <Coins className="h-4 w-4" />
                  <span>
                    {t(
                      `Günlük Ödülü Al (+${todayReward} Altın)`,
                      `Claim Daily Reward (+${todayReward} Gold)`
                    )}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Daily Quests */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Target className="h-3.5 w-3.5 text-sky-400" />
              <span>{t("Bugünün Görevleri", "Today's Quests")}</span>
            </div>

            {daily.quests.map((q) => {
              const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
              const ready = !q.claimed && q.progress >= q.target;
              const qt = getQuestText(q.id, lang);

              return (
                <div
                  key={q.id}
                  className={`rounded-2xl p-3 ${
                    ready
                      ? "bg-emerald-500/15 ring-1 ring-emerald-400/60"
                      : "bg-slate-800/75 ring-1 ring-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-black text-white">{qt.title}</div>
                      <div className="text-[11px] text-slate-400">{qt.desc}</div>
                    </div>

                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => onClaimQuest(q.id)}
                      className={`flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-black transition active:scale-95 ${
                        q.claimed
                          ? "bg-slate-700/60 text-emerald-300"
                          : ready
                          ? "bg-emerald-500 text-white shadow-lg hover:bg-emerald-400"
                          : "bg-slate-900/70 text-amber-300/75"
                      }`}
                    >
                      {q.claimed ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>{t("Alındı", "Claimed")}</span>
                        </>
                      ) : (
                        <>
                          <Coins className="h-3 w-3" />
                          <span>+{q.reward}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-950/70">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-slate-300 tabular-nums">
                      {q.progress.toLocaleString(locale)}/{q.target.toLocaleString(locale)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
