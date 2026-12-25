"use client";

import { useState } from "react";
import { Calendar, Check, Coins, Gift, Sparkles, Target, X } from "lucide-react";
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
  const [spinning, setSpinning] = useState(false);
  const [wheelDeg, setWheelDeg] = useState(0);
  const [wonText, setWonText] = useState<string | null>(null);

  const streakClaimedToday = daily.lastStreakClaimDate === daily.dateKey;
  const wheelSpunToday = daily.lastWheelSpinDate === daily.dateKey;
  const todayReward = STREAK_REWARDS[Math.max(0, Math.min(6, daily.streakDay - 1))];

  const handleSpin = () => {
    if (spinning || wheelSpunToday) return;
    setSpinning(true);
    setWonText(null);
    const chosenIdx = Math.floor(Math.random() * WHEEL_PRIZES.length);
    const prize = WHEEL_PRIZES[chosenIdx];
    const sliceDeg = 360 / WHEEL_PRIZES.length;
    const targetRotation =
      wheelDeg + 1440 + (360 - (chosenIdx * sliceDeg + sliceDeg / 2));
    setWheelDeg(targetRotation);

    window.setTimeout(() => {
      setSpinning(false);
      setWonText(`TEBRİKLER! +${prize.coins} ALTIN!`);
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
                Görevler & Şans Çarkı
              </h2>
              <span className="text-[11px] font-semibold text-slate-400">
                Günlük ödüller, seri ve ücretsiz çark
              </span>
            </div>
          </div>

          <button
            id="btn-close-quests"
            type="button"
            onClick={onClose}
            aria-label="Kapat"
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
                <span>Günlük Şans Çarkı</span>
              </div>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                {wheelSpunToday ? "Yarın Tekrar" : "1 Ücretsiz Hak"}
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
                  {wonText ? (
                    <span className="font-black text-amber-300">{wonText}</span>
                  ) : (
                    "Çarkı çevir, 1.000 Altın Jackpot şansını yakala!"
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
                      ? "Dönüyor..."
                      : wheelSpunToday
                      ? "Bugün Çevrildi"
                      : "ÇARKI ÇEVİR!"}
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
                <span>7 Günlük Giriş Serisi</span>
              </div>
              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-300">
                Gün {daily.streakDay}/7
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
                    <span className="text-[9px] font-bold">G{dayNum}</span>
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
                  <span>Bugünkü Giriş Ödülü Alındı</span>
                </>
              ) : (
                <>
                  <Coins className="h-4 w-4" />
                  <span>Günlük Ödülü Al (+{todayReward} Altın)</span>
                </>
              )}
            </button>
          </div>

          {/* 3 Daily Quests */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Target className="h-3.5 w-3.5 text-sky-400" />
              <span>Bugünün Görevleri</span>
            </div>

            {daily.quests.map((q) => {
              const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
              const ready = !q.claimed && q.progress >= q.target;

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
                      <div className="text-xs font-black text-white">{q.title}</div>
                      <div className="text-[11px] text-slate-400">{q.desc}</div>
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
                          <span>Alındı</span>
                        </>
                      ) : ready ? (
                        <>
                          <Coins className="h-3 w-3" />
                          <span>Al +{q.reward}</span>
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
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-950/75">
                      <div
                        className={`h-full rounded-full transition-all ${
                          q.claimed || ready ? "bg-emerald-400" : "bg-sky-400"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-slate-300 tabular-nums">
                      {Math.min(q.progress, q.target)}/{q.target}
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
