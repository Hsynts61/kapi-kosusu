"use client";

import { useState } from "react";
import {
  Award,
  Check,
  Coins,
  Crosshair,
  Crown,
  Download,
  Footprints,
  Globe,
  Pencil,
  ShieldCheck,
  Sliders,
  Star,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import type { GameSettings, GraphicsQuality } from "@/game/core/settings";
import { getAvatarLabel, getRankTitle, useLang } from "@/lib/i18n";
import { downloadProfileJson } from "@/lib/integrity";
import {
  AVATAR_OPTIONS,
  getAvatarOption,
  getCommanderRank,
  type AvatarId,
  type PlayerProfile,
} from "@/lib/types";

interface ProfileModalProps {
  profile: PlayerProfile;
  settings: GameSettings;
  onClose: () => void;
  onUpdateProfile: (patch: { username?: string; avatar?: AvatarId }) => Promise<void>;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onDeleteAccount: () => Promise<void>;
}

export function ProfileModal({
  profile,
  settings,
  onClose,
  onUpdateProfile,
  onUpdateSettings,
  onDeleteAccount,
}: ProfileModalProps) {
  const { lang, locale, setLang, t } = useLang();
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.username);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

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
      title: t("İlk Zafer", "First Victory"),
      desc: t("İlk bölümünü kazan", "Win your first stage"),
      unlocked: profile.total_wins >= 1,
    },
    {
      id: "runner_5",
      title: t("Kapı Fatihi", "Gate Conqueror"),
      desc: t("Kapı Koşusu 5. Bölüm", "Gate Runner Stage 5"),
      unlocked: profile.current_level >= 5,
    },
    {
      id: "cannon_3",
      title: t("Topçu Ustası", "Cannon Master"),
      desc: t("Ordu Topu 3. Bölüm", "Mob Cannon Stage 3"),
      unlocked: profile.mob_level >= 3,
    },
    {
      id: "king_3",
      title: t("Kale Muhafızı", "Castle Warden"),
      desc: t("Kral Savunması 3. Bölüm", "King Defense Stage 3"),
      unlocked: (profile.king_level ?? 1) >= 3,
    },
    {
      id: "score_5k",
      title: t("Yüksek Skor", "High Scorer"),
      desc: t("5.000+ rekor skor", "5,000+ best score"),
      unlocked:
        Math.max(
          profile.high_score,
          profile.mob_high_score,
          profile.king_high_score ?? 0
        ) >= 5000,
    },
    {
      id: "upgrader",
      title: t("Güçlü Ordu", "Mighty Army"),
      desc: t("Toplam 6+ yükseltme", "6+ total upgrades"),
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
            <h2 className="text-base font-black">
              {t("Komutan Profili", "Commander Profile")}
            </h2>
          </div>
          <button
            id="btn-close-profile"
            type="button"
            onClick={onClose}
            aria-label={t("Profili Kapat", "Close Profile")}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
          {/* Language Switcher Card */}
          <div className="flex items-center justify-between rounded-2xl bg-slate-800/75 px-3 py-2 ring-1 ring-white/10">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
              <Globe className="h-4 w-4 text-sky-400" />
              <span>{t("Oyun Dili", "Language")}</span>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950/80 p-1">
              <button
                type="button"
                onClick={() => setLang("tr")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                  lang === "tr"
                    ? "bg-sky-500 text-white shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Türkçe
              </button>
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                  lang === "en"
                    ? "bg-sky-500 text-white shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                English
              </button>
            </div>
          </div>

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
                      aria-label={t("Adı Düzenle", "Edit Name")}
                      className="rounded-lg bg-white/10 p-1 text-sky-300 hover:bg-white/20"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </div>
                )}

                <div className="mt-1 flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  <span>{getRankTitle(rank.tier, lang)}</span>
                  <span className="text-[10px] text-slate-400">
                    ({t("Sv.", "Lv.")}
                    {rank.tier})
                  </span>
                </div>
              </div>
            </div>

            {/* Rank XP Progress */}
            <div className="mt-3">
              <div className="mb-1 flex justify-between text-[10px] font-bold text-slate-400">
                <span>{t("Rütbe İlerlemesi", "Rank Progress")}</span>
                <span className="tabular-nums text-sky-300">
                  {rank.currentXp.toLocaleString(locale)} /{" "}
                  {rank.nextXp.toLocaleString(locale)} XP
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
              {t("Avatar Seç", "Choose Avatar")}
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
                      {getAvatarLabel(av.id, lang)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode-by-Mode Stats */}
          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t("Oyun İstatistikleri", "Game Statistics")}
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <div className="rounded-2xl bg-slate-800/70 p-2">
                <div className="flex items-center gap-1 text-[10px] font-bold text-sky-300">
                  <Footprints className="h-3 w-3 shrink-0" />
                  <span className="truncate">{t("Kapı Koşusu", "Gate Runner")}</span>
                </div>
                <div className="mt-1 text-xs font-black text-white">
                  {t("Sv.", "Lv.")}
                  {profile.current_level}
                </div>
                <div className="truncate text-[10px] text-slate-400 tabular-nums">
                  {profile.high_score.toLocaleString(locale)}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-800/70 p-2">
                <div className="flex items-center gap-1 text-[10px] font-bold text-rose-300">
                  <Crosshair className="h-3 w-3 shrink-0" />
                  <span className="truncate">{t("Ordu Topu", "Mob Cannon")}</span>
                </div>
                <div className="mt-1 text-xs font-black text-white">
                  {t("Sv.", "Lv.")}
                  {profile.mob_level}
                </div>
                <div className="truncate text-[10px] text-slate-400 tabular-nums">
                  {profile.mob_high_score.toLocaleString(locale)}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-800/70 p-2">
                <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                  <Crown className="h-3 w-3 shrink-0" />
                  <span className="truncate">{t("Kral Savun", "King Defense")}</span>
                </div>
                <div className="mt-1 text-xs font-black text-white">
                  {t("Sv.", "Lv.")}
                  {profile.king_level ?? 1}
                </div>
                <div className="truncate text-[10px] text-slate-400 tabular-nums">
                  {(profile.king_high_score ?? 0).toLocaleString(locale)}
                </div>
              </div>
            </div>

            <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between rounded-2xl bg-slate-800/70 px-3 py-2">
                <span className="text-[11px] text-slate-400">
                  {t("Zafer / Maç", "Wins / Runs")}
                </span>
                <span className="font-black text-emerald-400 tabular-nums">
                  {profile.total_wins}/{profile.games_played} ({winRate}%)
                </span>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-slate-800/70 px-3 py-2">
                <span className="flex items-center gap-1 text-[11px] text-slate-400">
                  <Coins className="h-3 w-3 text-amber-400" />
                  {t("Altın", "Gold")}
                </span>
                <span className="font-black text-amber-300 tabular-nums">
                  {profile.coins.toLocaleString(locale)}
                </span>
              </div>
            </div>
          </div>

          {/* Achievements */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-1">
                <Award className="h-3.5 w-3.5 text-amber-400" />
                {t("Başarımlar", "Achievements")}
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

          {/* Graphics, Ergonomics & KVKK/GDPR Privacy Settings */}
          <div className="space-y-2.5 rounded-2xl bg-slate-800/75 p-3 ring-1 ring-white/10">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <Sliders className="h-3.5 w-3.5 text-sky-400" />
              <span>{t("Grafik, Kontrol & Gizlilik", "Graphics, Controls & Privacy")}</span>
            </div>

            {/* Graphics Quality Preset */}
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-300">
                {t("Grafik Kalitesi", "Graphics Quality")}
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-950/80 p-1">
                {(["low", "medium", "high"] as GraphicsQuality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onUpdateSettings({ quality: q })}
                    className={`rounded-lg px-2 py-1 text-[10px] font-black transition ${
                      settings.quality === q
                        ? "bg-sky-500 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {q === "low"
                      ? t("Düşük", "Low")
                      : q === "medium"
                      ? t("Orta", "Med")
                      : t("Yüksek", "High")}
                  </button>
                ))}
              </div>
            </div>

            {/* Drag Sensitivity */}
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-300">
                {t("Hassasiyet", "Sensitivity")} ({settings.dragSensitivity.toFixed(1)}x)
              </span>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.1}
                value={settings.dragSensitivity}
                onChange={(e) =>
                  onUpdateSettings({ dragSensitivity: Number(e.target.value) })
                }
                className="w-28 accent-sky-400"
              />
            </div>

            {/* Toggles: Haptics, Reduced Motion, Analytics Consent */}
            <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => onUpdateSettings({ haptics: !settings.haptics })}
                className={`rounded-xl py-1.5 transition ${
                  settings.haptics
                    ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60"
                    : "bg-slate-900/70 text-slate-400"
                }`}
              >
                {t("Titreşim", "Haptics")}: {settings.haptics ? t("Açık", "On") : t("Kapalı", "Off")}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ reducedMotion: !settings.reducedMotion })
                }
                className={`rounded-xl py-1.5 transition ${
                  settings.reducedMotion
                    ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/60"
                    : "bg-slate-900/70 text-slate-400"
                }`}
              >
                {t("Az Hareket", "Low Motion")}:{" "}
                {settings.reducedMotion ? t("Açık", "On") : t("Kapalı", "Off")}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ analyticsConsent: !settings.analyticsConsent })
                }
                className={`rounded-xl py-1.5 transition ${
                  settings.analyticsConsent
                    ? "bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/60"
                    : "bg-slate-900/70 text-slate-400"
                }`}
              >
                {t("Analitik", "Analytics")}:{" "}
                {settings.analyticsConsent ? t("Açık", "On") : t("Kapalı", "Off")}
              </button>
            </div>

            {/* KVKK / GDPR Data Export & Account Deletion */}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => downloadProfileJson(profile)}
                className="flex items-center justify-center gap-1 rounded-xl bg-white/10 py-1.5 text-[11px] font-bold text-sky-200 transition hover:bg-white/15"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t("Veriyi İndir (JSON)", "Export Data")}</span>
              </button>

              {confirmDelete ? (
                <button
                  type="button"
                  onClick={() => void onDeleteAccount()}
                  className="flex items-center justify-center gap-1 rounded-xl bg-rose-600 py-1.5 text-[11px] font-black text-white transition hover:bg-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t("Emin misin? Sil", "Confirm Delete")}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center justify-center gap-1 rounded-xl bg-rose-500/15 py-1.5 text-[11px] font-bold text-rose-300 ring-1 ring-rose-400/30 transition hover:bg-rose-500/25"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t("Hesabı Sil", "Delete Account")}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
