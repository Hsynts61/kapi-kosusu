import { NextRequest, NextResponse } from "next/server";
import { ensurePlayersTable, isDatabaseConfigured } from "@/lib/db";
import {
  sanitizeAvatar,
  sanitizePlayerPayload,
  type PlayerProfile,
} from "@/lib/types";

export async function GET(request: NextRequest) {
  const playerId = request.nextUrl.searchParams.get("player_id")?.trim();

  if (!playerId) {
    return NextResponse.json(
      { error: "player_id parametresi gereklidir." },
      { status: 400 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      player: null,
      storage: "local",
    });
  }

  try {
    const sql = await ensurePlayersTable();
    if (!sql) {
      return NextResponse.json({ player: null, storage: "local" });
    }

    const rows = await sql`
      SELECT
        player_id,
        username,
        avatar,
        current_level,
        mob_level,
        coins,
        high_score,
        mob_high_score,
        upgrade_squad,
        upgrade_income,
        upgrade_power,
        games_played,
        total_wins,
        updated_at
      FROM players
      WHERE player_id = ${playerId}
      LIMIT 1
    `;

    const row = rows[0];
    if (!row) {
      return NextResponse.json({ player: null, storage: "neon" });
    }

    const player: PlayerProfile = {
      player_id: String(row.player_id),
      username: String(row.username),
      avatar: sanitizeAvatar(row.avatar),
      current_level: Number(row.current_level),
      mob_level: Number(row.mob_level ?? 1),
      coins: Number(row.coins),
      high_score: Number(row.high_score),
      mob_high_score: Number(row.mob_high_score ?? 0),
      upgrade_squad: Number(row.upgrade_squad),
      upgrade_income: Number(row.upgrade_income),
      upgrade_power: Number(row.upgrade_power),
      games_played: Number(row.games_played ?? 0),
      total_wins: Number(row.total_wins ?? 0),
      updated_at: row.updated_at
        ? new Date(row.updated_at as string).toISOString()
        : undefined,
    };

    return NextResponse.json({ player, storage: "neon" });
  } catch (error) {
    console.error("[GET /api/player] Veritabanı hatası, yerel moda dönülüyor:", error);
    return NextResponse.json({
      player: null,
      storage: "local",
      fallback: true,
    });
  }
}

export async function POST(request: NextRequest) {
  let body: Partial<PlayerProfile>;
  try {
    body = (await request.json()) as Partial<PlayerProfile>;
  } catch {
    return NextResponse.json(
      { error: "Geçersiz JSON verisi." },
      { status: 400 }
    );
  }

  const sanitized = sanitizePlayerPayload(body);
  if (!sanitized) {
    return NextResponse.json(
      { error: "Geçerli bir player_id gereklidir." },
      { status: 400 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      player: sanitized,
      storage: "local",
    });
  }

  try {
    const sql = await ensurePlayersTable();
    if (!sql) {
      return NextResponse.json({
        ok: true,
        player: sanitized,
        storage: "local",
      });
    }

    const rows = await sql`
      INSERT INTO players (
        player_id,
        username,
        avatar,
        current_level,
        mob_level,
        coins,
        high_score,
        mob_high_score,
        upgrade_squad,
        upgrade_income,
        upgrade_power,
        games_played,
        total_wins,
        updated_at
      )
      VALUES (
        ${sanitized.player_id},
        ${sanitized.username},
        ${sanitized.avatar},
        ${sanitized.current_level},
        ${sanitized.mob_level},
        ${sanitized.coins},
        ${sanitized.high_score},
        ${sanitized.mob_high_score},
        ${sanitized.upgrade_squad},
        ${sanitized.upgrade_income},
        ${sanitized.upgrade_power},
        ${sanitized.games_played},
        ${sanitized.total_wins},
        NOW()
      )
      ON CONFLICT (player_id) DO UPDATE SET
        username = EXCLUDED.username,
        avatar = EXCLUDED.avatar,
        current_level = GREATEST(players.current_level, EXCLUDED.current_level),
        mob_level = GREATEST(players.mob_level, EXCLUDED.mob_level),
        coins = EXCLUDED.coins,
        high_score = GREATEST(players.high_score, EXCLUDED.high_score),
        mob_high_score = GREATEST(players.mob_high_score, EXCLUDED.mob_high_score),
        upgrade_squad = GREATEST(players.upgrade_squad, EXCLUDED.upgrade_squad),
        upgrade_income = GREATEST(players.upgrade_income, EXCLUDED.upgrade_income),
        upgrade_power = GREATEST(players.upgrade_power, EXCLUDED.upgrade_power),
        games_played = GREATEST(players.games_played, EXCLUDED.games_played),
        total_wins = GREATEST(players.total_wins, EXCLUDED.total_wins),
        updated_at = NOW()
      RETURNING
        player_id,
        username,
        avatar,
        current_level,
        mob_level,
        coins,
        high_score,
        mob_high_score,
        upgrade_squad,
        upgrade_income,
        upgrade_power,
        games_played,
        total_wins,
        updated_at
    `;

    const row = rows[0];
    const saved: PlayerProfile = {
      player_id: String(row.player_id),
      username: String(row.username),
      avatar: sanitizeAvatar(row.avatar),
      current_level: Number(row.current_level),
      mob_level: Number(row.mob_level ?? 1),
      coins: Number(row.coins),
      high_score: Number(row.high_score),
      mob_high_score: Number(row.mob_high_score ?? 0),
      upgrade_squad: Number(row.upgrade_squad),
      upgrade_income: Number(row.upgrade_income),
      upgrade_power: Number(row.upgrade_power),
      games_played: Number(row.games_played ?? 0),
      total_wins: Number(row.total_wins ?? 0),
      updated_at: row.updated_at
        ? new Date(row.updated_at as string).toISOString()
        : undefined,
    };

    return NextResponse.json({
      ok: true,
      player: saved,
      storage: "neon",
    });
  } catch (error) {
    console.error("[POST /api/player] Veritabanı hatası, yerel moda dönülüyor:", error);
    return NextResponse.json({
      ok: true,
      player: sanitized,
      storage: "local",
      fallback: true,
    });
  }
}
