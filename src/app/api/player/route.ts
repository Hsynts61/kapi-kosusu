import { NextRequest, NextResponse } from "next/server";
import { ensurePlayersTable, isDatabaseConfigured } from "@/lib/db";
import { sanitizePlayerPayload, type PlayerProfile } from "@/lib/types";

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
        current_level,
        coins,
        high_score,
        upgrade_squad,
        upgrade_income,
        upgrade_power,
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
      current_level: Number(row.current_level),
      coins: Number(row.coins),
      high_score: Number(row.high_score),
      upgrade_squad: Number(row.upgrade_squad),
      upgrade_income: Number(row.upgrade_income),
      upgrade_power: Number(row.upgrade_power),
      updated_at: row.updated_at ? new Date(row.updated_at as string).toISOString() : undefined,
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
        current_level,
        coins,
        high_score,
        upgrade_squad,
        upgrade_income,
        upgrade_power,
        updated_at
      )
      VALUES (
        ${sanitized.player_id},
        ${sanitized.username},
        ${sanitized.current_level},
        ${sanitized.coins},
        ${sanitized.high_score},
        ${sanitized.upgrade_squad},
        ${sanitized.upgrade_income},
        ${sanitized.upgrade_power},
        NOW()
      )
      ON CONFLICT (player_id) DO UPDATE SET
        username = EXCLUDED.username,
        current_level = GREATEST(players.current_level, EXCLUDED.current_level),
        coins = EXCLUDED.coins,
        high_score = GREATEST(players.high_score, EXCLUDED.high_score),
        upgrade_squad = GREATEST(players.upgrade_squad, EXCLUDED.upgrade_squad),
        upgrade_income = GREATEST(players.upgrade_income, EXCLUDED.upgrade_income),
        upgrade_power = GREATEST(players.upgrade_power, EXCLUDED.upgrade_power),
        updated_at = NOW()
      RETURNING
        player_id,
        username,
        current_level,
        coins,
        high_score,
        upgrade_squad,
        upgrade_income,
        upgrade_power,
        updated_at
    `;

    const row = rows[0];
    const saved: PlayerProfile = {
      player_id: String(row.player_id),
      username: String(row.username),
      current_level: Number(row.current_level),
      coins: Number(row.coins),
      high_score: Number(row.high_score),
      upgrade_squad: Number(row.upgrade_squad),
      upgrade_income: Number(row.upgrade_income),
      upgrade_power: Number(row.upgrade_power),
      updated_at: row.updated_at ? new Date(row.updated_at as string).toISOString() : undefined,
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
