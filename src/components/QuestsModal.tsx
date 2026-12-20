"use client";

import { Calendar, Check, Coins, Gift, Target, X } from "lucide-react";
import { STREAK_REWARDS, type DailyQuestItem, type DailyState } from "@/lib/quests";

interface QuestsModalProps {
  daily: DailyState;
  onClose: () => void;
  onClaimStreak: () => void;
  onClaimQuest: (questId: DailyQuestItem["id"]) => void;
}

export function QuestsModal({
  daily,
  onClose,
  onClaimStreak,
  onClaimQuest,
}: QuestsModalProps) {
  const streakClaimedToday = daily.lastStreakClaimDate === daily.dateKey;
  const todayReward = STREAK_REWARDS[Math.max(0, Math.min(6, daily.streakDay - 1))];

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-3.5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop flex max-h-[86%] w-full max-w-[365px] flex-col overflow-hidden rounded-3xl border border-white/20 bg-slate-900 text-white shadow-2xl"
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
                Günlük Görevler
              </h2>
              <span className="text-[11px] font-semibold text-slate-400">
                Her gün yenilenen bonus altınlar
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

        <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
          {/* 7-Day Login Streak */}
          <div className="rounded-2xl bg-slate-800/80 p-3 ring-1 ring-amber-400/30">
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

                  {/* Progress bar */}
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
