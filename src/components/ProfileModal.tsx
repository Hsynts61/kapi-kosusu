"use client";

import { useState } from "react";
import {
  Award,
  Check,
  Coins,
  Crosshair,
  Crown,
  Footprints,
  Pencil,
  ShieldCheck,
  Star,
  Trophy,
  X,
} from "lucide-react";
import {
  AVATAR_OPTIONS,
  getAvatarOption,
  getCommanderRank,
  type AvatarId,
  type PlayerProfile,
} from "@/lib/types";

interface ProfileModalProps {
  profile: PlayerProfile;
  onClose: () => void;
  onUpdateProfile: (patch: { username?: string; avatar?: AvatarId }) => Promise<void>;
}

export function ProfileModal({
  profile,
  onClose,
  onUpdateProfile,
}: ProfileModalProps) {
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.username);
  const [saving, setSaving] = useState(false);

  const currentAvatar = getAvatarOption(profile.avatar);
  const rank = getCommanderRank(profile);
  const winRate =
    profile.games_played > 0
      ? Math.round((profile.total_wins / profile.games_played) * 100)
      : 0;

  const totalUpgradeLevels =
    profile.upgrade_squad +
    profile.upgrade_income +
    profile.upgrade_power +
    (profile.mob_upgrade_rate ?? 1) +
    (profile.mob_upgrade_champ ?? 1) +
    (profile.mob_upgrade_power ?? 1) +
    (profile.king_upgrade_tower ?? 1) +
    (profile.king_upgrade_castle ?? 1) +
    (profile.king_upgrade_hero ?? 1) -
    9;

  const achievements = [
    {
      id: "first_win",
      title: "İlk Zafer",
      desc: "İlk bölümünü kazan",
      unlocked: profile.total_wins >= 1,
    },
    {
      id: "runner_5",
      title: "Kapı Fatihi",
      desc: "Kapı Koşusu 5. Bölüm",
      unlocked: profile.current_level >= 5,
    },
    {
      id: "cannon_3",
      title: "Topçu Ustası",
      desc: "Ordu Topu 3. Bölüm",
      unlocked: profile.mob_level >= 3,
    },
    {
      id: "king_3",
      title: "Kale Muhafızı",
      desc: "Kral Savunması 3. Bölüm",
      unlocked: (profile.king_level ?? 1) >= 3,
    },
    {
      id: "score_5k",
      title: "Yüksek Skor",
      desc: "5.000+ rekor skor",
      unlocked:
        Math.max(
          profile.high_score,
          profile.mob_high_score,
          profile.king_high_score ?? 0
        ) >= 5000,
    },
    {
      id: "upgrader",
      title: "Güçlü Ordu",
      desc: "Toplam 6+ yükseltme",
      unlocked: totalUpgradeLevels >= 6,
    },
  ];

  const handleSaveName = async () => {
    const trimmed = nameInput.trim();
    if (trimmed.length < 2) return;
    setSaving(true);
    try {
      await onUpdateProfile({ username: trimmed });
      setEditingName(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-3.5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop flex max-h-[88%] w-full max-w-[365px] flex-col overflow-hidden rounded-3xl border border-white/20 bg-slate-900 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-black">Komutan Profili</h2>
          </div>
          <button
            id="btn-close-profile"
            type="button"
            onClick={onClose}
            aria-label="Profili Kapat"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
          {/* Identity & Rank Hero Card */}
          <div className="rounded-2xl bg-slate-800/80 p-3.5 ring-1 ring-white/10">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${currentAvatar.bg} text-3xl shadow-lg ring-2 ring-white/30`}
              >
                {currentAvatar.emoji}
              </div>

              <div className="min-w-0 flex-1">
                {editingName ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      id="profile-input-username"
                      type="text"
                      maxLength={22}
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleSaveName();
                      }}
                      className="w-full rounded-xl border border-sky-400/60 bg-slate-900 px-2.5 py-1 text-xs font-bold text-white outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={saving || nameInput.trim().length < 2}
                      onClick={() => void handleSaveName()}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-white disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-base font-black text-white">
                      {profile.username}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNameInput(profile.username);
                        setEditingName(true);
                      }}
                      aria-label="Adı Düzenle"
                      className="rounded-lg bg-white/10 p-1 text-sky-300 hover:bg-white/20"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </div>
                )}

                <div className="mt-1 flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  <span>{rank.title}</span>
                  <span className="text-[10px] text-slate-400">
                    (Sv.{rank.tier})
                  </span>
                </div>
              </div>
            </div>

            {/* Rank XP Progress */}
            <div className="mt-3">
              <div className="mb-1 flex justify-between text-[10px] font-bold text-slate-400">
                <span>Rütbe İlerlemesi</span>
                <span className="tabular-nums text-sky-300">
                  {rank.currentXp.toLocaleString("tr-TR")} /{" "}
                  {rank.nextXp.toLocaleString("tr-TR")} XP
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-950/70">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 to-amber-400 transition-all"
                  style={{ width: `${Math.round(rank.progress * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Avatar Picker */}
          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Avatar Seç
            </div>
            <div className="grid grid-cols-4 gap-2">
              {AVATAR_OPTIONS.map((av) => {
                const selected = av.id === profile.avatar;
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => void onUpdateProfile({ avatar: av.id })}
                    className={`flex flex-col items-center gap-0.5 rounded-xl p-1.5 transition active:scale-95 ${
                      selected
                        ? "bg-sky-500/25 ring-2 ring-sky-400"
                        : "bg-slate-800/60 hover:bg-slate-800"
                    }`}
                  >
                    <span className="text-xl">{av.emoji}</span>
                    <span className="text-[10px] font-bold text-slate-200">
                      {av.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode-by-Mode Stats */}
          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Oyun İstatistikleri
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <div className="rounded-2xl bg-slate-800/70 p-2">
                <div className="flex items-center gap-1 text-[10px] font-bold text-sky-300">
                  <Footprints className="h-3 w-3 shrink-0" />
                  <span className="truncate">Kapı Koşusu</span>
                </div>
                <div className="mt-1 text-xs font-black text-white">
                  Sv.{profile.current_level}
                </div>
                <div className="truncate text-[10px] text-slate-400 tabular-nums">
                  {profile.high_score.toLocaleString("tr-TR")}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-800/70 p-2">
                <div className="flex items-center gap-1 text-[10px] font-bold text-rose-300">
                  <Crosshair className="h-3 w-3 shrink-0" />
                  <span className="truncate">Ordu Topu</span>
                </div>
                <div className="mt-1 text-xs font-black text-white">
                  Sv.{profile.mob_level}
                </div>
                <div className="truncate text-[10px] text-slate-400 tabular-nums">
                  {profile.mob_high_score.toLocaleString("tr-TR")}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-800/70 p-2">
                <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                  <Crown className="h-3 w-3 shrink-0" />
                  <span className="truncate">Kral Savun</span>
                </div>
                <div className="mt-1 text-xs font-black text-white">
                  Sv.{profile.king_level ?? 1}
                </div>
                <div className="truncate text-[10px] text-slate-400 tabular-nums">
                  {(profile.king_high_score ?? 0).toLocaleString("tr-TR")}
                </div>
              </div>
            </div>

            <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between rounded-2xl bg-slate-800/70 px-3 py-2">
                <span className="text-[11px] text-slate-400">Zafer / Maç</span>
                <span className="font-black text-emerald-400 tabular-nums">
                  {profile.total_wins}/{profile.games_played} ({winRate}%)
                </span>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-slate-800/70 px-3 py-2">
                <span className="flex items-center gap-1 text-[11px] text-slate-400">
                  <Coins className="h-3 w-3 text-amber-400" />
                  Altın
                </span>
                <span className="font-black text-amber-300 tabular-nums">
                  {profile.coins.toLocaleString("tr-TR")}
                </span>
              </div>
            </div>
          </div>

          {/* Achievements */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-1">
                <Award className="h-3.5 w-3.5 text-amber-400" />
                Başarımlar
              </span>
              <span className="text-sky-300">
                {achievements.filter((a) => a.unlocked).length}/
                {achievements.length}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {achievements.map((ach) => (
                <div
                  key={ach.id}
                  className={`flex items-center gap-2 rounded-xl p-2 text-left ${
                    ach.unlocked
                      ? "bg-emerald-500/15 ring-1 ring-emerald-400/40"
                      : "bg-slate-800/45 opacity-55"
                  }`}
                >
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      ach.unlocked
                        ? "bg-emerald-500/25 text-emerald-300"
                        : "bg-slate-700 text-slate-400"
                    }`}
                  >
                    <Trophy className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-extrabold text-white">
                      {ach.title}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {ach.desc}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
