"use client";

import { Hand, MoveHorizontal } from "lucide-react";
import type { PlayerProfile, UpgradeKey } from "@/lib/types";
import { UpgradeShop } from "./UpgradeShop";

interface StartOverlayProps {
  profile: PlayerProfile;
  onBuyUpgrade: (key: UpgradeKey) => void;
}

export function StartOverlay({ profile, onBuyUpgrade }: StartOverlayProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between px-3 pb-4 pt-24">
      {/* Compact Brand Title */}
      <div className="flex flex-col items-center text-center">
        <h1 className="text-3xl font-black tracking-tight text-white drop-shadow-[0_4px_0_rgba(15,23,42,0.85)]">
          KAPI KOŞUSU
        </h1>
        <p className="mt-1 rounded-full bg-slate-900/65 px-3 py-0.5 text-xs font-bold text-sky-200 backdrop-blur-sm">
          Ordunu büyüt, engelleri aş, Boss&apos;u yen!
        </p>
      </div>

      {/* Sliding Hand Prompt — pointer-events-none so dragging immediately starts run */}
      <div className="flex flex-col items-center justify-center">
        <div className="flex flex-col items-center gap-2 rounded-3xl bg-slate-900/55 px-6 py-3.5 shadow-xl ring-1 ring-white/20 backdrop-blur-sm">
          <div className="relative flex h-11 w-36 items-center justify-center">
            <div className="h-1.5 w-28 rounded-full bg-white/30" />
            <div className="animate-hand-slide absolute flex h-10 w-10 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-lg ring-2 ring-white">
              <Hand className="h-5 w-5" />
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-sm font-black tracking-wide text-white">
            <MoveHorizontal className="h-4 w-4 text-amber-300" />
            <span>Başlamak için Sürükle!</span>
          </div>
          <span className="text-[11px] font-semibold text-slate-200/90">
            veya klavyeden A / D • ← / → tuşlarını kullan
          </span>
        </div>
      </div>

      {/* Bottom Permanent Upgrade Shop (interactive) */}
      <div className="pointer-events-auto flex flex-col gap-2">
        <div className="flex items-center justify-between px-1 text-[11px] font-bold text-white drop-shadow">
          <span>Kalıcı Yükseltmeler</span>
          <span className="text-sky-200">{profile.username}</span>
        </div>
        <UpgradeShop profile={profile} onBuyUpgrade={onBuyUpgrade} compact />
      </div>
    </div>
  );
}
