import type { PlayerProfile } from "./types";

export const SAVE_SCHEMA_VERSION = 2;

export interface SignedSaveEnvelope {
  schemaVersion: number;
  checksum: string;
  profile: PlayerProfile;
}

/**
 * Deterministic lightweight integrity checksum (FNV-1a 64-bit split) for local save tamper detection.
 */
export function computeProfileChecksum(profile: PlayerProfile): string {
  const payload = [
    profile.player_id,
    profile.current_level,
    profile.mob_level,
    profile.king_level ?? 1,
    profile.coins,
    profile.high_score,
    profile.mob_high_score,
    profile.king_high_score ?? 0,
    profile.upgrade_squad,
    profile.upgrade_income,
    profile.upgrade_power,
    profile.mob_upgrade_rate ?? 1,
    profile.king_upgrade_tower ?? 1,
  ].join("|");

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export function wrapSignedSave(profile: PlayerProfile): SignedSaveEnvelope {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    checksum: computeProfileChecksum(profile),
    profile,
  };
}

export function verifySignedSave(raw: unknown): {
  profile: Partial<PlayerProfile> | null;
  tampered: boolean;
  migrated: boolean;
} {
  if (!raw || typeof raw !== "object") {
    return { profile: null, tampered: false, migrated: false };
  }
  const obj = raw as Record<string, unknown>;

  // Signed v2 envelope
  if (
    typeof obj.schemaVersion === "number" &&
    typeof obj.checksum === "string" &&
    obj.profile &&
    typeof obj.profile === "object"
  ) {
    const prof = obj.profile as PlayerProfile;
    const expected = computeProfileChecksum(prof);
    return {
      profile: prof,
      tampered: expected !== obj.checksum,
      migrated: obj.schemaVersion < SAVE_SCHEMA_VERSION,
    };
  }

  // Legacy v1 bare profile -> migrate cleanly to v2
  if (typeof obj.player_id === "string") {
    return {
      profile: obj as Partial<PlayerProfile>,
      tampered: false,
      migrated: true,
    };
  }

  return { profile: null, tampered: false, migrated: false };
}

export function downloadProfileJson(profile: PlayerProfile): void {
  if (typeof window === "undefined") return;
  const exportPayload = {
    exportedAt: new Date().toISOString(),
    schemaVersion: SAVE_SCHEMA_VERSION,
    game: "Kapı Koşusu 3D",
    profile,
  };
  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kapi-kosusu-profil-${profile.username.toLowerCase().replace(/[^a-z0-9]/g, "") || "player"}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
