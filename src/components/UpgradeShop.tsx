"use client";

import { Coins, Swords, TrendingUp, Users } from "lucide-react";
import {
  getCannonFireRate,
  getIncomeMultiplier,
  getStartingSquadSize,
  getUnitPower,
  getUpgradeCost,
  UPGRADE_DEFINITIONS,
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
  const getStatPreview = (key: UpgradeKey) => {
    if (key === "squad") {
      return mode === "cannon"
        ? `${getCannonFireRate(profile.upgrade_squad)}/sn Atış`
        : `${getStartingSquadSize(profile.upgrade_squad)} Asker`;
    }
    if (key === "income") {
      return `${getIncomeMultiplier(profile.upgrade_income)}x Altın`;
    }
    return `${Math.round(getUnitPower(profile.upgrade_power) * 100)}% Güç`;
  };

  const getIcon = (key: UpgradeKey) => {
    if (key === "squad") return <Users className="h-4 w-4 text-sky-400" />;
    if (key === "income") return <TrendingUp className="h-4 w-4 text-amber-400" />;
    return <Swords className="h-4 w-4 text-rose-400" />;
  };

  return (
    <div className="grid w-full grid-cols-3 gap-2">
      {UPGRADE_DEFINITIONS.map((def) => {
        const level = profile[def.field];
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
                Sv.{level}
              </span>
            </div>

            <div className="my-1 flex flex-col items-center">
              <span className="text-[11px] font-extrabold leading-tight text-white">
                {def.title}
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
              <span>{cost.toLocaleString("tr-TR")}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
