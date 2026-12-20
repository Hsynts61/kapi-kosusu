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
        current_level,
        high_score,
        updated_at
      FROM players
      ORDER BY high_score DESC, current_level DESC, updated_at ASC
      LIMIT 50
    `;

    const entries: LeaderboardEntry[] = rows.map((row, idx) => ({
      rank: idx + 1,
      player_id: String(row.player_id),
      username: String(row.username),
      current_level: Number(row.current_level),
      high_score: Number(row.high_score),
      updated_at: row.updated_at ? new Date(row.updated_at as string).toISOString() : new Date().toISOString(),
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
