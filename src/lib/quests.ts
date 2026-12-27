export interface DailyQuestItem {
  id: "win_any" | "win_cannon" | "win_king" | "high_score";
  title: string;
  desc: string;
  target: number;
  progress: number;
  reward: number;
  claimed: boolean;
}

export interface DailyState {
  dateKey: string; // YYYY-MM-DD
  streakDay: number; // 1..7
  lastStreakClaimDate: string | null;
  lastWheelSpinDate: string | null;
  quests: DailyQuestItem[];
}

export interface WheelPrize {
  label: string;
  coins: number;
  color: string;
}

export const WHEEL_PRIZES: WheelPrize[] = [
  { label: "+100", coins: 100, color: "#0ea5e9" },
  { label: "+250", coins: 250, color: "#22c55e" },
  { label: "+150", coins: 150, color: "#f59e0b" },
  { label: "+500!", coins: 500, color: "#f43f5e" },
  { label: "+120", coins: 120, color: "#8b5cf6" },
  { label: "+1000 JACKPOT", coins: 1000, color: "#eab308" },
];

const DAILY_STORAGE_KEY = "kapi_kosusu_daily_v1";

export const STREAK_REWARDS = [75, 125, 200, 300, 450, 600, 1000];

export function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getYesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function createFreshQuests(): DailyQuestItem[] {
  return [
    {
      id: "win_any",
      title: "Bölüm Fatihi",
      desc: "Herhangi bir modda 2 bölüm kazan",
      target: 2,
      progress: 0,
      reward: 120,
      claimed: false,
    },
    {
      id: "win_cannon",
      title: "Kale Yıkıcı",
      desc: "Ordu Topu modunda 1 Kızıl Kale yık",
      target: 1,
      progress: 0,
      reward: 160,
      claimed: false,
    },
    {
      id: "win_king",
      title: "Kale Muhafızı",
      desc: "Kral Savunması'nda 1 bölüm kazan",
      target: 1,
      progress: 0,
      reward: 180,
      claimed: false,
    },
    {
      id: "high_score",
      title: "Skor Avcısı",
      desc: "Tek maçta 2.000+ skor yap",
      target: 2000,
      progress: 0,
      reward: 200,
      claimed: false,
    },
  ];
}

export function loadDailyState(): DailyState {
  const today = getTodayKey();
  const fallback: DailyState = {
    dateKey: today,
    streakDay: 1,
    lastStreakClaimDate: null,
    lastWheelSpinDate: null,
    quests: createFreshQuests(),
  };

  if (typeof window === "undefined") return fallback;

  try {
    const raw = window.localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) {
      saveDailyState(fallback);
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<DailyState>;
    if (parsed.dateKey === today && Array.isArray(parsed.quests)) {
      const quests = [...parsed.quests];
      if (!quests.some((q) => q.id === "win_king")) {
        quests.splice(2, 0, {
          id: "win_king",
          title: "Kale Muhafızı",
          desc: "Kral Savunması'nda 1 bölüm kazan",
          target: 1,
          progress: 0,
          reward: 180,
          claimed: false,
        });
      }
      return {
        dateKey: today,
        streakDay: Math.max(1, Math.min(7, Number(parsed.streakDay ?? 1))),
        lastStreakClaimDate: parsed.lastStreakClaimDate ?? null,
        lastWheelSpinDate: parsed.lastWheelSpinDate ?? null,
        quests,
      };
    }

    const yesterday = getYesterdayKey();
    const continued = parsed.lastStreakClaimDate === yesterday;
    const nextDay = continued ? (Number(parsed.streakDay ?? 1) % 7) + 1 : 1;
    const refreshed: DailyState = {
      dateKey: today,
      streakDay: nextDay,
      lastStreakClaimDate: parsed.lastStreakClaimDate ?? null,
      lastWheelSpinDate: parsed.lastWheelSpinDate ?? null,
      quests: createFreshQuests(),
    };
    saveDailyState(refreshed);
    return refreshed;
  } catch {
    return fallback;
  }
}

export function saveDailyState(state: DailyState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function countUnclaimedDailyRewards(state: DailyState): number {
  let count = 0;
  if (state.lastStreakClaimDate !== state.dateKey) count++;
  if (state.lastWheelSpinDate !== state.dateKey) count++;
  for (const q of state.quests) {
    if (!q.claimed && q.progress >= q.target) count++;
  }
  return count;
}
