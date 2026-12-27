"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type {
  AvatarId,
  CannonId,
  HeroId,
  KingDoctrineId,
  SkinId,
  UpgradeKey,
} from "./types";
import type { DailyQuestItem } from "./quests";

export type Lang = "tr" | "en";

const LANG_STORAGE_KEY = "kapi_kosusu_lang_v1";

interface LangContextValue {
  lang: Lang;
  locale: string;
  setLang: (next: Lang) => void;
  toggleLang: () => void;
  t: (trText: string, enText: string) => string;
}

const LangContext = createContext<LangContextValue>({
  lang: "tr",
  locale: "tr-TR",
  setLang: () => {},
  toggleLang: () => {},
  t: (trText) => trText,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("tr");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === "en" || saved === "tr") {
        queueMicrotask(() => setLangState(saved));
        document.documentElement.lang = saved;
      }
    } catch {
      // ignore
    }
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
    }
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === "tr" ? "en" : "tr");
  }, [lang, setLang]);

  const t = useCallback(
    (trText: string, enText: string) => (lang === "en" ? enText : trText),
    [lang]
  );

  return (
    <LangContext.Provider
      value={{
        lang,
        locale: lang === "en" ? "en-US" : "tr-TR",
        setLang,
        toggleLang,
        t,
      }}
    >
      {children}
    </LangContext.Provider>
  );
}

export function useLang(): LangContextValue {
  return useContext(LangContext);
}

// Structured entity translators so data definitions stay clean and DRY
export function getUpgradeLabel(key: UpgradeKey, lang: Lang): string {
  const map: Record<UpgradeKey, [string, string]> = {
    squad: ["Başlangıç Ordusu", "Starting Squad"],
    income: ["Altın Çarpanı", "Gold Multiplier"],
    power: ["Asker Gücü", "Squad Power"],
    mob_rate: ["Top Atış Hızı", "Fire Rate"],
    mob_champ: ["Şampiyon Şarjı", "Champion Charge"],
    mob_power: ["Kuşatma Gücü", "Siege Power"],
    king_tower: ["Kule Hasarı", "Tower Damage"],
    king_castle: ["Kale Zırhı", "Castle Armor"],
    king_hero: ["Kral & Hazine", "King & Gold"],
  };
  return lang === "en" ? map[key][1] : map[key][0];
}

export function getHeroText(
  id: HeroId,
  lang: Lang
): { name: string; perk: string; desc: string } {
  const map: Record<HeroId, { tr: [string, string, string]; en: [string, string, string] }> = {
    tank: {
      tr: ["Kalkanlı Tank", "2x Darbe Kalkanı", "Ordunun önünde yürür; ilk 2 engel veya Boss darbesini göğüsler!"],
      en: ["Shield Tank", "2x Hit Shield", "Leads your squad and absorbs the first 2 obstacle or Boss hits!"],
    },
    rocket: {
      tr: ["Roketçi Komando", "Otomatik 3D Roket", "Her 2.5 sn'de patlayıcı 3D roket fırlatır; kapıları ve varilleri hızla eritir!"],
      en: ["Rocket Commando", "Auto 3D Rockets", "Launches explosive 3D rockets every 2.5s to shred gates and barrels!"],
    },
    knight: {
      tr: ["Altın Şövalye", "Mıknatıs + Şok Dalgası", "Sürekli altın mıknatısı + her 4 sn'de düşmanları savuran şok dalgası!"],
      en: ["Golden Knight", "Magnet + Shockwave", "Permanent coin magnet + enemy-blasting shockwave every 4s!"],
    },
  };
  const [name, perk, desc] = map[id][lang];
  return { name, perk, desc };
}

export function getCannonText(
  id: CannonId,
  lang: Lang
): { name: string; perk: string; desc: string } {
  const map: Record<CannonId, { tr: [string, string, string]; en: [string, string, string] }> = {
    classic: {
      tr: ["Standart Top", "Dengeli Atış", "Dengeli ve güvenilir tek namlu atış."],
      en: ["Classic Cannon", "Balanced Fire", "Reliable and balanced single-barrel cannon."],
    },
    twin: {
      tr: ["Çift Namlu Top", "2x Paralel Namlu", "Aynı anda 2 paralel şeritten asker fırlatır!"],
      en: ["Twin-Barrel", "2x Parallel Barrels", "Launches troops down 2 parallel lanes simultaneously!"],
    },
    rapid: {
      tr: ["Hızlı Tarama", "+%35 Atış Hızı", "Seri atışla çarpan kapılarını doldurur."],
      en: ["Rapid Repeater", "+35% Fire Rate", "High-tempo bursts that flood multiplier gates."],
    },
    titan: {
      tr: ["Şampiyon Topu", "2x Dev Şampiyon", "Dev Şampiyon barını 2 kat hızlı doldurur!"],
      en: ["Titan Cannon", "2x Giant Champion", "Charges the Giant Champion meter twice as fast!"],
    },
  };
  const [name, perk, desc] = map[id][lang];
  return { name, perk, desc };
}

export function getKingDoctrineText(
  id: KingDoctrineId,
  lang: Lang
): { name: string; perk: string; desc: string } {
  const map: Record<KingDoctrineId, { tr: [string, string, string]; en: [string, string, string] }> = {
    royal: {
      tr: ["Kraliyet Muhafızı", "Dengeli Okçu Kral", "Dengeli ok atışı ve güvenilir kale savunması."],
      en: ["Royal Warden", "Balanced Archer King", "Balanced rapid arrows and steady castle defense."],
    },
    frost: {
      tr: ["Buzul Kralı", "Buz Yavaşlatma Okları", "Kralın okları düşmanları %35 yavaşlatır ve buz kristali saçar!"],
      en: ["Frost King", "Chilling Arrows", "King's arrows slow enemies by 35% with frost bursts!"],
    },
    dragon: {
      tr: ["Ejderha Lordu", "2x Alev Oku + %25 Altın", "Kral aynı anda 2 alevli ok atar ve +%25 daha fazla kule altını toplar!"],
      en: ["Dragon Lord", "2x Flame Arrows +25% Gold", "Fires twin flaming arrows and collects +25% extra tower gold!"],
    },
  };
  const [name, perk, desc] = map[id][lang];
  return { name, perk, desc };
}

export function getSkinText(
  id: SkinId,
  lang: Lang
): { name: string; perk: string; desc: string } {
  const map: Record<SkinId, { tr: [string, string, string]; en: [string, string, string] }> = {
    blue: {
      tr: ["Mavi Lejyon", "Klasik Görünüm", "Klasik gök mavisi savaşçılar."],
      en: ["Blue Legion", "Classic Look", "Classic sky-blue warriors."],
    },
    fire: {
      tr: ["Ateş Lejyonu", "+%15 Birim Gücü", "Kızgın zırhıyla Boss ve kaleye ek hasar vurur."],
      en: ["Fire Legion", "+15% Unit Power", "Blazing armor dealing extra damage to Bosses and castles."],
    },
    gold: {
      tr: ["Altın Muhafız", "+%20 Altın Kazancı", "Her bölümden ekstra hazine çıkarır."],
      en: ["Gold Guard", "+20% Gold Earnings", "Extracts bonus treasure from every stage."],
    },
    neon: {
      tr: ["Siber Neon", "+%15 Güç & +%15 Altın", "Zümrüt-neon elit birlik: hem güç hem altın!"],
      en: ["Cyber Neon", "+15% Power & +15% Gold", "Emerald-neon elite squad boosting both power and gold!"],
    },
  };
  const [name, perk, desc] = map[id][lang];
  return { name, perk, desc };
}

export function getChapterName(id: number, lang: Lang): string {
  const map: Record<number, [string, string]> = {
    1: ["Çöl Kanyonu", "Desert Canyon"],
    2: ["Buzul Kalesi", "Glacier Fortress"],
    3: ["Lav Yanardağı", "Lava Volcano"],
    4: ["Siber Şehir", "Cyber City"],
  };
  const pair = map[id] ?? ["Bölge", "Region"];
  return lang === "en" ? pair[1] : pair[0];
}

export function getAvatarLabel(id: AvatarId, lang: Lang): string {
  const map: Record<AvatarId, [string, string]> = {
    helmet: ["Komutan", "Commander"],
    crown: ["Kral", "King"],
    bolt: ["Şimşek", "Bolt"],
    flame: ["Ateş", "Flame"],
    shield: ["Muhafız", "Warden"],
    lion: ["Aslan", "Lion"],
    rocket: ["Roket", "Rocket"],
    gem: ["Elmas", "Gem"],
  };
  return lang === "en" ? map[id][1] : map[id][0];
}

export function getRankTitle(tier: number, lang: Lang): string {
  const map: [string, string][] = [
    ["Acemi Er", "Recruit"],
    ["Onbaşı", "Corporal"],
    ["Çavuş", "Sergeant"],
    ["Teğmen", "Lieutenant"],
    ["Yüzbaşı", "Captain"],
    ["Binbaşı", "Major"],
    ["Albay", "Colonel"],
    ["General", "General"],
    ["Efsane Mareşal", "Grand Marshal"],
  ];
  const pair = map[Math.max(0, Math.min(map.length - 1, tier - 1))];
  return lang === "en" ? pair[1] : pair[0];
}

export function getQuestText(
  id: DailyQuestItem["id"],
  lang: Lang
): { title: string; desc: string } {
  const map: Record<DailyQuestItem["id"], { tr: [string, string]; en: [string, string] }> = {
    win_any: {
      tr: ["Bölüm Fatihi", "Herhangi bir modda 2 bölüm kazan"],
      en: ["Stage Conqueror", "Win 2 stages in any game mode"],
    },
    win_cannon: {
      tr: ["Kale Yıkıcı", "Ordu Topu modunda 1 Kızıl Kale yık"],
      en: ["Castle Crusher", "Destroy 1 Red Fortress in Mob Cannon"],
    },
    win_king: {
      tr: ["Kale Muhafızı", "Kral Savunması'nda 1 bölüm kazan"],
      en: ["Castle Warden", "Defend 1 stage in King Defense"],
    },
    high_score: {
      tr: ["Skor Avcısı", "Tek maçta 2.000+ skor yap"],
      en: ["Score Hunter", "Reach 2,000+ score in a single run"],
    },
  };
  const [title, desc] = map[id][lang];
  return { title, desc };
}
