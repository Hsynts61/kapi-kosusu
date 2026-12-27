"use client";

import {
  Coins,
  Crosshair,
  Crown,
  Flame,
  Shield,
  Swords,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import { getUpgradeLabel, useLang } from "@/lib/i18n";
import {
  getCannonFireRate,
  getIncomeMultiplier,
  getKingCastleBonusHp,
  getKingStartingGold,
  getKingTowerPower,
  getMobChampChargeBonus,
  getStartingSquadSize,
  getUnitPower,
  getUpgradeCost,
  getUpgradesForMode,
  type GameMode,
  type PlayerProfile,
  type UpgradeKey,
} from "@/lib/types";

interface UpgradeShopProps {
  profile: PlayerProfile;
  mode?: GameMode;
  onBuyUpgrade: (key: UpgradeKey) => void;
  compact?: boolean;
}

export function UpgradeShop({
  profile,
  mode = "runner",
  onBuyUpgrade,
  compact = false,
}: UpgradeShopProps) {
  const { lang, locale, t } = useLang();
  const upgrades = getUpgradesForMode(mode);

  const getStatPreview = (key: UpgradeKey) => {
    switch (key) {
      case "squad":
        return `${getStartingSquadSize(profile.upgrade_squad)} ${t("Asker", "Troops")}`;
      case "income":
        return `${getIncomeMultiplier(profile.upgrade_income)}x ${t("Altın", "Gold")}`;
      case "power":
        return `${Math.round(getUnitPower(profile.upgrade_power) * 100)}% ${t("Güç", "Power")}`;
      case "mob_rate":
        return `${getCannonFireRate(profile.mob_upgrade_rate ?? 1)}/s ${t("Atış", "Fire")}`;
      case "mob_champ":
        return `${Math.round(getMobChampChargeBonus(profile.mob_upgrade_champ ?? 1) * 100)}% ${t("Şarj", "Charge")}`;
      case "mob_power":
        return `${Math.round(getUnitPower(profile.mob_upgrade_power ?? 1) * 100)}% ${t("Hasar", "DMG")}`;
      case "king_tower":
        return `${Math.round(getKingTowerPower(profile.king_upgrade_tower ?? 1) * 100)}% ${t("Kule", "Tower")}`;
      case "king_castle":
        return `+${getKingCastleBonusHp(profile.king_upgrade_castle ?? 1)} ${t("Kale", "Castle")}`;
      case "king_hero":
        return `${getKingStartingGold(profile.king_upgrade_hero ?? 1)}🪙 ${t("Başla", "Start")}`;
    }
  };

  const getIcon = (key: UpgradeKey) => {
    switch (key) {
      case "squad":
        return <Users className="h-4 w-4 text-sky-400" />;
      case "income":
        return <TrendingUp className="h-4 w-4 text-amber-400" />;
      case "power":
        return <Swords className="h-4 w-4 text-rose-400" />;
      case "mob_rate":
        return <Crosshair className="h-4 w-4 text-orange-400" />;
      case "mob_champ":
        return <Zap className="h-4 w-4 text-yellow-400" />;
      case "mob_power":
        return <Flame className="h-4 w-4 text-rose-400" />;
      case "king_tower":
        return <Swords className="h-4 w-4 text-emerald-400" />;
      case "king_castle":
        return <Shield className="h-4 w-4 text-sky-400" />;
      case "king_hero":
        return <Crown className="h-4 w-4 text-amber-400" />;
    }
  };

  return (
    <div className="grid w-full grid-cols-3 gap-2">
      {upgrades.map((def) => {
        const level = profile[def.field] ?? 1;
        const cost = getUpgradeCost(def.key, level);
        const canAfford = profile.coins >= cost;

        return (
          <button
            key={def.key}
            id={`btn-upgrade-${def.key}`}
            type="button"
            disabled={!canAfford}
            onClick={(e) => {
              e.stopPropagation();
              onBuyUpgrade(def.key);
            }}
            className={`group flex flex-col items-center justify-between rounded-2xl border p-2 text-center shadow-lg transition-all ${
              canAfford
                ? "border-white/25 bg-slate-900/85 text-white hover:-translate-y-0.5 hover:bg-slate-800/95 active:scale-95"
                : "cursor-not-allowed border-white/10 bg-slate-900/55 text-slate-400 opacity-75"
            } ${compact ? "py-2" : "py-2.5"} backdrop-blur-md`}
          >
            <div className="flex w-full items-center justify-between px-0.5">
              {getIcon(def.key)}
              <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-black text-sky-200">
                {t("Sv.", "Lv.")}
                {level}
              </span>
            </div>

            <div className="my-1 flex flex-col items-center">
              <span className="text-[11px] font-extrabold leading-tight text-white">
                {getUpgradeLabel(def.key, lang)}
              </span>
              <span className="mt-0.5 text-[10px] font-semibold text-emerald-300">
                {getStatPreview(def.key)}
              </span>
            </div>

            <div
              className={`mt-0.5 flex w-full items-center justify-center gap-1 rounded-xl py-1 text-xs font-black tabular-nums ${
                canAfford
                  ? "bg-amber-400 text-slate-950 shadow-sm group-hover:bg-amber-300"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              <Coins className="h-3 w-3 shrink-0" />
              <span>{cost.toLocaleString(locale)}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
