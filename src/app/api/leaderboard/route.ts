import { connection, NextResponse } from "next/server";
import { ensurePlayersTable, isDatabaseConfigured } from "@/lib/db";
import type { LeaderboardEntry } from "@/lib/types";

export async function GET() {
  await connection();
  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      entries: [] as LeaderboardEntry[],
      storage: "local",
    });
  }

  try {
    const sql = await ensurePlayersTable();
    if (!sql) {
      return NextResponse.json({
        entries: [] as LeaderboardEntry[],
        storage: "local",
      });
    }

    const rows = await sql`
      SELECT
        player_id,
        username,
        avatar,
        current_level,
        mob_level,
        GREATEST(high_score, mob_high_score) AS best_score,
        updated_at
      FROM players
      ORDER BY GREATEST(high_score, mob_high_score) DESC, GREATEST(current_level, mob_level) DESC, updated_at ASC
      LIMIT 50
    `;

    const entries: LeaderboardEntry[] = rows.map((row, idx) => ({
      rank: idx + 1,
      player_id: String(row.player_id),
      username: String(row.username),
      avatar: String(row.avatar ?? "helmet"),
      current_level: Number(row.current_level),
      mob_level: Number(row.mob_level ?? 1),
      high_score: Number(row.best_score ?? 0),
      updated_at: row.updated_at
        ? new Date(row.updated_at as string).toISOString()
        : new Date().toISOString(),
    }));

    return NextResponse.json({
      entries,
      storage: "neon",
    });
  } catch (error) {
    console.error("[GET /api/leaderboard] Veritabanı hatası, yerel moda dönülüyor:", error);
    return NextResponse.json({
      entries: [] as LeaderboardEntry[],
      storage: "local",
      fallback: true,
    });
  }
}
