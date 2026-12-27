/**
 * Persistent user graphics, ergonomics, accessibility, and privacy settings.
 */

export type GraphicsQuality = "low" | "medium" | "high";

export interface GameSettings {
  quality: GraphicsQuality;
  haptics: boolean;
  reducedMotion: boolean;
  dragSensitivity: number; // 0.6 .. 1.6
  analyticsConsent: boolean;
}

const SETTINGS_STORAGE_KEY = "kapi_kosusu_settings_v1";

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  quality: "high",
  haptics: true,
  reducedMotion: false,
  dragSensitivity: 1.0,
  analyticsConsent: false,
};

export function loadGameSettings(): GameSettings {
  if (typeof window === "undefined") return DEFAULT_GAME_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_GAME_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const quality: GraphicsQuality =
      parsed.quality === "low" || parsed.quality === "medium" || parsed.quality === "high"
        ? parsed.quality
        : "high";
    const sens = Number(parsed.dragSensitivity);
    return {
      quality,
      haptics: typeof parsed.haptics === "boolean" ? parsed.haptics : true,
      reducedMotion:
        typeof parsed.reducedMotion === "boolean"
          ? parsed.reducedMotion
          : window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false,
      dragSensitivity: Number.isFinite(sens) ? Math.max(0.6, Math.min(1.6, sens)) : 1.0,
      analyticsConsent:
        typeof parsed.analyticsConsent === "boolean" ? parsed.analyticsConsent : false,
    };
  } catch {
    return DEFAULT_GAME_SETTINGS;
  }
}

export function saveGameSettings(settings: GameSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function getEffectiveDpr(quality: GraphicsQuality): number {
  if (typeof window === "undefined") return 1;
  const nativeDpr = window.devicePixelRatio || 1;
  if (quality === "low") return Math.min(1.0, nativeDpr);
  if (quality === "medium") return Math.min(1.45, nativeDpr);
  return Math.min(2.0, nativeDpr);
}

export function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  const settings = loadGameSettings();
  if (!settings.haptics) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore unsupported browsers
  }
}
