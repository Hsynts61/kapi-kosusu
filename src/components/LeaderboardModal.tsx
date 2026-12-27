"use client";

import { useEffect, useState } from "react";
import { Check, Cloud, Crown, HardDrive, Pencil, RefreshCw, Trophy, X } from "lucide-react";
import { getAvatarOption, type LeaderboardEntry, type PlayerProfile } from "@/lib/types";

interface LeaderboardModalProps {
  profile: PlayerProfile;
  onClose: () => void;
  onUpdateUsername: (newName: string) => Promise<void>;
}

export function LeaderboardModal({
  profile,
  onClose,
  onUpdateUsername,
}: LeaderboardModalProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [storageMode, setStorageMode] = useState<"neon" | "local">("local");
  const [loading, setLoading] = useState(true);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.username);
  const [savingName, setSavingName] = useState(false);

  const fetchLeaderboard = async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/leaderboard?viewer_id=${encodeURIComponent(profile.player_id)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          entries: LeaderboardEntry[];
          storage: "neon" | "local";
        };
        setEntries(data.entries || []);
        setStorageMode(data.storage === "neon" ? "neon" : "local");
      }
    } catch {
      setStorageMode("local");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/leaderboard?viewer_id=${encodeURIComponent(profile.player_id)}`,
          { cache: "no-store" }
        );
        if (res.ok && active) {
          const data = (await res.json()) as {
            entries: LeaderboardEntry[];
            storage: "neon" | "local";
          };
          setEntries(data.entries || []);
          setStorageMode(data.storage === "neon" ? "neon" : "local");
        }
      } catch {
        if (active) setStorageMode("local");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [profile.player_id]);

  const handleSaveName = async () => {
    const trimmed = nameInput.trim();
    if (trimmed.length < 2) return;
    setSavingName(true);
    try {
      await onUpdateUsername(trimmed);
      setEditingName(false);
      await fetchLeaderboard();
    } finally {
      setSavingName(false);
    }
  };

  const displayList: LeaderboardEntry[] =
    storageMode === "neon" && entries.length > 0
      ? entries
      : [
          {
            rank: 1,
            public_id: "local-self",
            is_self: true,
            username: profile.username,
            current_level: profile.current_level,
            high_score: profile.high_score,
            updated_at: profile.updated_at || new Date().toISOString(),
          },
        ];

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-3.5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop flex max-h-[86%] w-full max-w-[360px] flex-col overflow-hidden rounded-3xl border border-white/20 bg-slate-900 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/20 text-amber-400">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-black leading-tight">
                En İyiler (Top 50)
              </h2>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                {storageMode === "neon" ? (
                  <>
                    <Cloud className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-300">Canlı Neon Postgres</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="h-3 w-3 text-sky-400" />
                    <span className="text-sky-300">Yerel Mod (localStorage)</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={fetchLeaderboard}
              aria-label="Yenile"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              id="btn-close-leaderboard"
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Player Profile & Nickname Editor */}
        <div className="border-b border-white/10 bg-slate-800/60 px-4 py-2.5">
          <div className="flex items-center justify-between gap-2">
            {editingName ? (
              <div className="flex flex-1 items-center gap-1.5">
                <input
                  id="input-username"
                  type="text"
                  maxLength={22}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveName();
                  }}
                  placeholder="Takma adın..."
                  className="w-full rounded-xl border border-sky-400/50 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-sky-400"
                  autoFocus
                />
                <button
                  type="button"
                  disabled={savingName || nameInput.trim().length < 2}
                  onClick={handleSaveName}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Senin Profilin
                  </span>
                  <span className="text-sm font-black text-white">
                    {profile.username}
                  </span>
                </div>
                <button
                  id="btn-edit-username"
                  type="button"
                  onClick={() => {
                    setNameInput(profile.username);
                    setEditingName(true);
                  }}
                  className="flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-bold text-sky-300 transition hover:bg-white/20"
                >
                  <Pencil className="h-3 w-3" />
                  <span>Adı Değiştir</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Ranking List */}
        <div className="flex-1 overflow-y-auto px-3 py-2.5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 text-xs font-semibold text-slate-400">
              <RefreshCw className="mb-2 h-5 w-5 animate-spin text-sky-400" />
              <span>Sıralama yükleniyor...</span>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {displayList.map((entry) => {
                const isMe = Boolean(entry.is_self);
                const rankColor =
                  entry.rank === 1
                    ? "bg-amber-400 text-slate-950"
                    : entry.rank === 2
                    ? "bg-slate-300 text-slate-950"
                    : entry.rank === 3
                    ? "bg-orange-400 text-slate-950"
                    : "bg-slate-800 text-slate-300";

                return (
                  <div
                    key={`${entry.rank}-${entry.public_id}`}
                    className={`flex items-center justify-between rounded-2xl px-3 py-2 text-xs ${
                      isMe
                        ? "bg-sky-500/20 ring-1 ring-sky-400/60"
                        : "bg-slate-800/55"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-black ${rankColor}`}
                      >
                        {entry.rank === 1 ? (
                          <Crown className="h-3.5 w-3.5" />
                        ) : (
                          entry.rank
                        )}
                      </span>
                      <div className="truncate">
                        <div className="flex items-center gap-1 truncate font-extrabold text-white">
                          <span>{getAvatarOption(entry.avatar).emoji}</span>
                          <span className="truncate">{entry.username}</span>
                          {isMe && (
                            <span className="ml-1 rounded bg-sky-400/30 px-1 py-0.5 text-[9px] font-black text-sky-200">
                              SEN
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-semibold text-slate-400">
                          {entry.current_level > 20
                            ? `Sonsuz #${entry.current_level - 20}`
                            : `Koşu Sv.${entry.current_level}`}
                          {entry.mob_level ? ` • Top Sv.${entry.mob_level}` : ""}
                          {entry.king_level ? ` • Kral Sv.${entry.king_level}` : ""}
                        </div>
                      </div>
                    </div>

                    <div className="ml-2 text-right font-black text-amber-300 tabular-nums">
                      {entry.high_score.toLocaleString("tr-TR")}
                    </div>
                  </div>
                );
              })}

              {storageMode === "local" && (
                <p className="mt-2 rounded-xl bg-slate-800/60 p-2.5 text-center text-[11px] leading-relaxed text-slate-400">
                  Şu an çevrimdışı yerel moddasın. Vercel üzerinde{" "}
                  <strong className="text-sky-300">Neon Postgres</strong>{" "}
                  bağlandığında tüm oyuncularla canlı yarışabilirsin.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
