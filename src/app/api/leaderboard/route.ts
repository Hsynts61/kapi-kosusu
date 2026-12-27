import { connection, NextRequest, NextResponse } from "next/server";
import { ensurePlayersTable, isDatabaseConfigured } from "@/lib/db";
import {
  checkRateLimit,
  getClientIp,
  hashPublicPlayerId,
  isValidPlayerId,
} from "@/lib/security";
import type { LeaderboardEntry } from "@/lib/types";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: NextRequest) {
  await connection();

  const ip = getClientIp(request);
  const rl = checkRateLimit(`lb:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Çok fazla istek gönderildi. Lütfen biraz bekleyin." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rl.retryAfterSec),
        },
      }
    );
  }

  const rawViewerId = request.nextUrl.searchParams.get("viewer_id")?.trim();
  const viewerId = isValidPlayerId(rawViewerId) ? rawViewerId : null;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        entries: [] as LeaderboardEntry[],
        storage: "local",
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  try {
    const sql = await ensurePlayersTable();
    if (!sql) {
      return NextResponse.json(
        {
          entries: [] as LeaderboardEntry[],
          storage: "local",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const rows = await sql`
      SELECT
        player_id,
        username,
        avatar,
        current_level,
        mob_level,
        king_level,
        GREATEST(high_score, mob_high_score, king_high_score) AS best_score,
        updated_at
      FROM players
      ORDER BY GREATEST(high_score, mob_high_score, king_high_score) DESC, GREATEST(current_level, mob_level, king_level) DESC, updated_at ASC
      LIMIT 50
    `;

    const entries: LeaderboardEntry[] = rows.map((row, idx) => {
      const pid = String(row.player_id);
      return {
        rank: idx + 1,
        public_id: hashPublicPlayerId(pid),
        is_self: Boolean(viewerId && viewerId === pid),
        username: String(row.username),
        avatar: String(row.avatar ?? "helmet"),
        current_level: Number(row.current_level),
        mob_level: Number(row.mob_level ?? 1),
        king_level: Number(row.king_level ?? 1),
        high_score: Number(row.best_score ?? 0),
        updated_at: row.updated_at
          ? new Date(row.updated_at as string).toISOString()
          : new Date().toISOString(),
      };
    });

    return NextResponse.json(
      {
        entries,
        storage: "neon",
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[GET /api/leaderboard] Veritabanı hatası, yerel moda dönülüyor:", error);
    return NextResponse.json(
      {
        entries: [] as LeaderboardEntry[],
        storage: "local",
        fallback: true,
      },
      { headers: NO_STORE_HEADERS }
    );
  }
}
