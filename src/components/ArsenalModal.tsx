"use client";

import { useState } from "react";
import {
  Check,
  Coins,
  Crosshair,
  Crown,
  Footprints,
  Lock,
  Shield,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  getCannonText,
  getHeroText,
  getKingDoctrineText,
  getSkinText,
  useLang,
} from "@/lib/i18n";
import {
  CANNON_DEFINITIONS,
  HERO_DEFINITIONS,
  KING_DOCTRINE_DEFINITIONS,
  SKIN_DEFINITIONS,
  type CannonId,
  type GameMode,
  type HeroId,
  type KingDoctrineId,
  type PlayerProfile,
  type SkinId,
  type UpgradeKey,
} from "@/lib/types";
import { UpgradeShop } from "./UpgradeShop";

interface ArsenalModalProps {
  profile: PlayerProfile;
  mode: GameMode;
  onClose: () => void;
  onSelectOrBuyCannon: (id: CannonId) => void;
  onSelectOrBuySkin: (id: SkinId) => void;
  onSelectOrBuyHero: (id: HeroId) => void;
  onSelectOrBuyKingDoctrine: (id: KingDoctrineId) => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
}

export function ArsenalModal({
  profile,
  mode,
  onClose,
  onSelectOrBuyCannon,
  onSelectOrBuySkin,
  onSelectOrBuyHero,
  onSelectOrBuyKingDoctrine,
  onBuyUpgrade,
}: ArsenalModalProps) {
  const { lang, locale, t } = useLang();
  const [upgradeMode, setUpgradeMode] = useState<GameMode>(mode);
  const [tab, setTab] = useState<"heroes" | "cannons" | "king" | "skins">(
    mode === "king" ? "king" : mode === "cannon" ? "cannons" : "heroes"
  );

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop flex max-h-[88%] w-full max-w-[372px] flex-col overflow-hidden rounded-3xl border border-white/20 bg-slate-900 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/20 text-amber-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-black leading-tight">
                {t("Arsenal & Geliştirmeler", "Arsenal & Upgrades")}
              </h2>
              <div className="flex items-center gap-1 text-[11px] font-bold text-amber-300 tabular-nums">
                <Coins className="h-3 w-3" />
                <span>
                  {profile.coins.toLocaleString(locale)} {t("Altın", "Gold")}
                </span>
              </div>
            </div>
          </div>

          <button
            id="btn-close-arsenal"
            type="button"
            onClick={onClose}
            aria-label={t("Kapat", "Close")}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Per-Game Permanent Upgrades Selector & Bar */}
        <div className="border-b border-white/10 bg-slate-950/45 p-2.5">
          <div className="mb-2 grid grid-cols-3 gap-1 rounded-xl bg-slate-900/90 p-1 ring-1 ring-white/10">
            <button
              type="button"
              onClick={() => {
                setUpgradeMode("runner");
                setTab("heroes");
              }}
              className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[10px] font-black transition ${
                upgradeMode === "runner"
                  ? "bg-sky-500 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Footprints className="h-3 w-3" />
              <span>{t("Kapı Koşusu", "Gate Runner")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUpgradeMode("cannon");
                setTab("cannons");
              }}
              className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[10px] font-black transition ${
                upgradeMode === "cannon"
                  ? "bg-rose-500 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Crosshair className="h-3 w-3" />
              <span>{t("Ordu Topu", "Mob Cannon")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUpgradeMode("king");
                setTab("king");
              }}
              className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[10px] font-black transition ${
                upgradeMode === "king"
                  ? "bg-emerald-500 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Crown className="h-3 w-3" />
              <span>{t("Kral Savun", "King Defense")}</span>
            </button>
          </div>

          <UpgradeShop
            profile={profile}
            mode={upgradeMode}
            onBuyUpgrade={onBuyUpgrade}
            compact
          />
        </div>

        {/* 4-Tab Equipment Switcher */}
        <div className="grid grid-cols-4 gap-1 border-b border-white/10 bg-slate-950/60 p-2">
          <button
            type="button"
            onClick={() => setTab("heroes")}
            className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-black transition ${
              tab === "heroes"
                ? "bg-sky-500 text-white shadow"
                : "bg-slate-800/70 text-slate-300 hover:text-white"
            }`}
          >
            <Shield className="h-3 w-3 shrink-0" />
            <span>{t("Kahraman", "Heroes")}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("cannons")}
            className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-black transition ${
              tab === "cannons"
                ? "bg-rose-500 text-white shadow"
                : "bg-slate-800/70 text-slate-300 hover:text-white"
            }`}
          >
            <Crosshair className="h-3 w-3 shrink-0" />
            <span>{t("Toplar", "Cannons")}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("king")}
            className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-black transition ${
              tab === "king"
                ? "bg-emerald-500 text-white shadow"
                : "bg-slate-800/70 text-slate-300 hover:text-white"
            }`}
          >
            <Crown className="h-3 w-3 shrink-0" />
            <span>{t("Kraliyet", "Royals")}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("skins")}
            className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-black transition ${
              tab === "skins"
                ? "bg-amber-500 text-slate-950 shadow"
                : "bg-slate-800/70 text-slate-300 hover:text-white"
            }`}
          >
            <Users className="h-3 w-3 shrink-0" />
            <span>{t("Kostüm", "Skins")}</span>
          </button>
        </div>

        {/* Item List */}
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {tab === "heroes"
            ? HERO_DEFINITIONS.map((h) => {
                const unlocked = profile.unlocked_heroes.includes(h.id);
                const equipped = profile.equipped_hero === h.id;
                const canAfford = profile.coins >= h.cost;
                const txt = getHeroText(h.id, lang);

                return (
                  <div
                    key={h.id}
                    className={`flex items-center justify-between gap-2.5 rounded-2xl p-3 transition ${
                      equipped
                        ? "bg-sky-500/20 ring-2 ring-sky-400"
                        : "bg-slate-800/75 ring-1 ring-white/10"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl shadow-inner ring-2 ring-white/25"
                        style={{
                          background: `linear-gradient(135deg, ${h.accentColor}, ${h.bodyColor})`,
                        }}
                      >
                        {h.emoji}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-black text-white">
                          {txt.name}
                        </div>
                        <div className="mt-0.5 inline-block rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-300">
                          {txt.perk}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-slate-400">
                          {txt.desc}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!unlocked && !canAfford}
                      onClick={() => onSelectOrBuyHero(h.id)}
                      className={`flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-black transition active:scale-95 ${
                        equipped
                          ? "bg-emerald-500 text-white"
                          : unlocked
                          ? "bg-sky-500 text-white hover:bg-sky-400"
                          : canAfford
                          ? "bg-amber-400 text-slate-950 hover:bg-amber-300"
                          : "cursor-not-allowed bg-slate-700 text-slate-400"
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>{t("Aktif", "Active")}</span>
                        </>
                      ) : unlocked ? (
                        <span>{t("Seç", "Equip")}</span>
                      ) : (
                        <>
                          {!canAfford && <Lock className="h-3 w-3" />}
                          <Coins className="h-3 w-3" />
                          <span>{h.cost}</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            : tab === "cannons"
            ? CANNON_DEFINITIONS.map((c) => {
                const unlocked = profile.unlocked_cannons.includes(c.id);
                const equipped = profile.equipped_cannon === c.id;
                const canAfford = profile.coins >= c.cost;
                const txt = getCannonText(c.id, lang);

                return (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between gap-2.5 rounded-2xl p-3 transition ${
                      equipped
                        ? "bg-rose-500/20 ring-2 ring-rose-400"
                        : "bg-slate-800/75 ring-1 ring-white/10"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl shadow-inner ring-2 ring-white/25"
                        style={{
                          background: `linear-gradient(135deg, ${c.accentColor}, ${c.bodyColor})`,
                        }}
                      >
                        <div className="flex gap-1">
                          <span className="h-6 w-2.5 rounded-sm bg-slate-950/75" />
                          {c.barrels === 2 && (
                            <span className="h-6 w-2.5 rounded-sm bg-slate-950/75" />
                          )}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-black text-white">
                          {txt.name}
                        </div>
                        <div className="mt-0.5 inline-block rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-300">
                          {txt.perk}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-slate-400">
                          {txt.desc}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!unlocked && !canAfford}
                      onClick={() => onSelectOrBuyCannon(c.id)}
                      className={`flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-black transition active:scale-95 ${
                        equipped
                          ? "bg-emerald-500 text-white"
                          : unlocked
                          ? "bg-sky-500 text-white hover:bg-sky-400"
                          : canAfford
                          ? "bg-amber-400 text-slate-950 hover:bg-amber-300"
                          : "cursor-not-allowed bg-slate-700 text-slate-400"
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>{t("Aktif", "Active")}</span>
                        </>
                      ) : unlocked ? (
                        <span>{t("Seç", "Equip")}</span>
                      ) : (
                        <>
                          {!canAfford && <Lock className="h-3 w-3" />}
                          <Coins className="h-3 w-3" />
                          <span>{c.cost}</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            : tab === "king"
            ? KING_DOCTRINE_DEFINITIONS.map((d) => {
                const unlocked = (profile.unlocked_king_doctrines ?? ["royal"]).includes(d.id);
                const equipped = (profile.equipped_king_doctrine ?? "royal") === d.id;
                const canAfford = profile.coins >= d.cost;
                const txt = getKingDoctrineText(d.id, lang);

                return (
                  <div
                    key={d.id}
                    className={`flex items-center justify-between gap-2.5 rounded-2xl p-3 transition ${
                      equipped
                        ? "bg-emerald-500/20 ring-2 ring-emerald-400"
                        : "bg-slate-800/75 ring-1 ring-white/10"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl shadow-inner ring-2 ring-white/25"
                        style={{
                          background: `linear-gradient(135deg, ${d.accentColor}, ${d.bodyColor})`,
                        }}
                      >
                        {d.emoji}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-black text-white">
                          {txt.name}
                        </div>
                        <div className="mt-0.5 inline-block rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-300">
                          {txt.perk}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-slate-400">
                          {txt.desc}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!unlocked && !canAfford}
                      onClick={() => onSelectOrBuyKingDoctrine(d.id)}
                      className={`flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-black transition active:scale-95 ${
                        equipped
                          ? "bg-emerald-500 text-white"
                          : unlocked
                          ? "bg-sky-500 text-white hover:bg-sky-400"
                          : canAfford
                          ? "bg-amber-400 text-slate-950 hover:bg-amber-300"
                          : "cursor-not-allowed bg-slate-700 text-slate-400"
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>{t("Aktif", "Active")}</span>
                        </>
                      ) : unlocked ? (
                        <span>{t("Seç", "Equip")}</span>
                      ) : (
                        <>
                          {!canAfford && <Lock className="h-3 w-3" />}
                          <Coins className="h-3 w-3" />
                          <span>{d.cost}</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            : SKIN_DEFINITIONS.map((s) => {
                const unlocked = profile.unlocked_skins.includes(s.id);
                const equipped = profile.equipped_skin === s.id;
                const canAfford = profile.coins >= s.cost;
                const txt = getSkinText(s.id, lang);

                return (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-2.5 rounded-2xl p-3 transition ${
                      equipped
                        ? "bg-amber-500/20 ring-2 ring-amber-400"
                        : "bg-slate-800/75 ring-1 ring-white/10"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <div
                        className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl shadow-inner ring-2 ring-white/25"
                        style={{
                          background: `linear-gradient(135deg, ${s.headColor}, ${s.bodyColor})`,
                        }}
                      >
                        <span className="h-3 w-3 rounded-full bg-white/90" />
                        <span className="mt-0.5 h-4 w-5 rounded-t-md bg-slate-950/35" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-black text-white">
                          {txt.name}
                        </div>
                        <div className="mt-0.5 inline-block rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                          {txt.perk}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-slate-400">
                          {txt.desc}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!unlocked && !canAfford}
                      onClick={() => onSelectOrBuySkin(s.id)}
                      className={`flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-black transition active:scale-95 ${
                        equipped
                          ? "bg-emerald-500 text-white"
                          : unlocked
                          ? "bg-sky-500 text-white hover:bg-sky-400"
                          : canAfford
                          ? "bg-amber-400 text-slate-950 hover:bg-amber-300"
                          : "cursor-not-allowed bg-slate-700 text-slate-400"
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>{t("Aktif", "Active")}</span>
                        </>
                      ) : unlocked ? (
                        <span>{t("Seç", "Equip")}</span>
                      ) : (
                        <>
                          {!canAfford && <Lock className="h-3 w-3" />}
                          <Coins className="h-3 w-3" />
                          <span>{s.cost}</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
        </div>
      </div>
    </div>
  );
}
