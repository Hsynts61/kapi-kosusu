export interface DailyQuestItem {
  id: "win_any" | "win_cannon" | "high_score";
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
  quests: DailyQuestItem[];
}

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
      return {
        dateKey: today,
        streakDay: Math.max(1, Math.min(7, Number(parsed.streakDay ?? 1))),
        lastStreakClaimDate: parsed.lastStreakClaimDate ?? null,
        quests: parsed.quests,
      };
    }

    // New day! Check if streak continues from yesterday
    const yesterday = getYesterdayKey();
    const continued = parsed.lastStreakClaimDate === yesterday;
    const nextDay = continued ? ((Number(parsed.streakDay ?? 1) % 7) + 1) : 1;
    const refreshed: DailyState = {
      dateKey: today,
      streakDay: nextDay,
      lastStreakClaimDate: parsed.lastStreakClaimDate ?? null,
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
  for (const q of state.quests) {
    if (!q.claimed && q.progress >= q.target) count++;
  }
  return count;
}
