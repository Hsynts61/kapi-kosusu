import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";

const PLAYER_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export function isValidPlayerId(raw: unknown): raw is string {
  return typeof raw === "string" && PLAYER_ID_REGEX.test(raw.trim());
}

/**
 * Produces a non-reversible public identifier for leaderboard rows so that
 * another player's private `player_id` is never leaked via /api/leaderboard.
 */
export function hashPublicPlayerId(playerId: string): string {
  const salt = process.env.LEADERBOARD_HASH_SALT || "kapi-kosusu-public-v1";
  return createHash("sha256")
    .update(`${salt}:${playerId}`)
    .digest("hex")
    .slice(0, 16);
}

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  return "unknown";
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();
const MAX_BUCKETS = 5000;

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();

  if (rateBuckets.size > MAX_BUCKETS) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }

  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}
