"use client";

import { Hand, MoveHorizontal } from "lucide-react";
import type { PlayerProfile, UpgradeKey } from "@/lib/types";
import { UpgradeShop } from "./UpgradeShop";

interface StartOverlayProps {
  profile: PlayerProfile;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onStart: () => void;
}

export function StartOverlay({
  profile,
  onBuyUpgrade,
  onStart,
}: StartOverlayProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-20">
      {/* Compact Brand Title */}
      <div className="flex flex-col items-center text-center">
        <h1 className="text-2xl font-black tracking-tight text-white drop-shadow-[0_4px_0_rgba(15,23,42,0.85)] sm:text-3xl">
          KAPI KOŞUSU
        </h1>
        <p className="mt-1 rounded-full bg-slate-900/65 px-3 py-0.5 text-[11px] font-bold text-sky-200 backdrop-blur-sm sm:text-xs">
          Ordunu büyüt, engelleri aş, Boss&apos;u yen!
        </p>
      </div>

      {/* Sliding Hand Prompt — tappable or draggable to immediately start */}
      <div className="flex flex-col items-center justify-center">
        <button
          id="btn-start-drag-prompt"
          type="button"
          onClick={onStart}
          onTouchStart={onStart}
          className="pointer-events-auto flex flex-col items-center gap-1.5 rounded-3xl bg-slate-900/60 px-6 py-3 shadow-xl ring-1 ring-white/25 backdrop-blur-sm transition active:scale-95"
        >
          <div className="relative flex h-10 w-36 items-center justify-center">
            <div className="h-1.5 w-28 rounded-full bg-white/30" />
            <div className="animate-hand-slide absolute flex h-9 w-9 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-lg ring-2 ring-white">
              <Hand className="h-5 w-5" />
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-sm font-black tracking-wide text-white">
            <MoveHorizontal className="h-4 w-4 text-amber-300" />
            <span>Başlamak için Sürükle!</span>
          </div>
          <span className="text-[11px] font-semibold text-slate-200/90">
            Dokun, kaydır veya A / D • ← / → kullan
          </span>
        </button>
      </div>

      {/* Bottom Permanent Upgrade Shop (interactive) */}
      <div className="pointer-events-auto flex flex-col gap-1.5">
        <div className="flex items-center justify-between px-1 text-[11px] font-bold text-white drop-shadow">
          <span>Kalıcı Yükseltmeler</span>
          <span className="text-sky-200">{profile.username}</span>
        </div>
        <UpgradeShop profile={profile} onBuyUpgrade={onBuyUpgrade} compact />
      </div>
    </div>
  );
}
