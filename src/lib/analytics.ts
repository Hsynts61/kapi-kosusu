import { loadGameSettings } from "@/game/core/settings";

export type AnalyticsEventName =
  | "level_start"
  | "level_complete"
  | "level_fail"
  | "mode_switch"
  | "upgrade_buy"
  | "webgl_error";

export interface AnalyticsEvent {
  name: AnalyticsEventName;
  timestamp: string;
  props?: Record<string, string | number | boolean>;
}

const EVENT_BUFFER_KEY = "kapi_kosusu_telemetry_v1";

/**
 * Privacy-first, KVKK/GDPR consent-gated Analytics layer.
 * Records zero events unless the user explicitly enables analyticsConsent in Profile settings.
 */
class AnalyticsClient {
  public track(
    name: AnalyticsEventName,
    props?: Record<string, string | number | boolean>
  ): void {
    if (typeof window === "undefined") return;
    const settings = loadGameSettings();
    if (!settings.analyticsConsent) return;

    const entry: AnalyticsEvent = {
      name,
      timestamp: new Date().toISOString(),
      props,
    };

    try {
      const raw = window.localStorage.getItem(EVENT_BUFFER_KEY);
      const list = raw ? (JSON.parse(raw) as AnalyticsEvent[]) : [];
      list.push(entry);
      const trimmed = list.slice(-50);
      window.localStorage.setItem(EVENT_BUFFER_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage errors
    }
  }

  public clearAll(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(EVENT_BUFFER_KEY);
    } catch {
      // ignore
    }
  }
}

export const analytics = new AnalyticsClient();
