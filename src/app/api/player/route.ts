import { NextRequest, NextResponse } from "next/server";
import { ensurePlayersTable, isDatabaseConfigured } from "@/lib/db";
import { checkRateLimit, getClientIp, isValidPlayerId } from "@/lib/security";
import {
  sanitizeAvatar,
  sanitizeCannon,
  sanitizeCannonList,
  sanitizeClaimedChapters,
  sanitizeHero,
  sanitizeHeroList,
  sanitizeKingDoctrine,
  sanitizeKingDoctrineList,
  sanitizeLevelStars,
  sanitizePlayerPayload,
  sanitizeSkin,
  sanitizeSkinList,
  type PlayerProfile,
} from "@/lib/types";

const MAX_BODY_BYTES = 16_384;
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

function mapRowToProfile(row: Record<string, unknown>): PlayerProfile {
  return {
    player_id: String(row.player_id),
    username: String(row.username),
    avatar: sanitizeAvatar(row.avatar),
    current_level: Number(row.current_level),
    mob_level: Number(row.mob_level ?? 1),
    king_level: Number(row.king_level ?? 1),
    coins: Number(row.coins),
    high_score: Number(row.high_score),
    mob_high_score: Number(row.mob_high_score ?? 0),
    king_high_score: Number(row.king_high_score ?? 0),
    upgrade_squad: Number(row.upgrade_squad),
    upgrade_income: Number(row.upgrade_income),
    upgrade_power: Number(row.upgrade_power),
    mob_upgrade_rate: Number(row.mob_upgrade_rate ?? 1),
    mob_upgrade_champ: Number(row.mob_upgrade_champ ?? 1),
    mob_upgrade_power: Number(row.mob_upgrade_power ?? 1),
    king_upgrade_tower: Number(row.king_upgrade_tower ?? 1),
    king_upgrade_castle: Number(row.king_upgrade_castle ?? 1),
    king_upgrade_hero: Number(row.king_upgrade_hero ?? 1),
    games_played: Number(row.games_played ?? 0),
    total_wins: Number(row.total_wins ?? 0),
    equipped_cannon: sanitizeCannon(row.equipped_cannon),
    unlocked_cannons: sanitizeCannonList(row.unlocked_cannons),
    equipped_skin: sanitizeSkin(row.equipped_skin),
    unlocked_skins: sanitizeSkinList(row.unlocked_skins),
    equipped_hero: sanitizeHero(row.equipped_hero),
    unlocked_heroes: sanitizeHeroList(row.unlocked_heroes),
    equipped_king_doctrine: sanitizeKingDoctrine(row.equipped_king_doctrine),
    unlocked_king_doctrines: sanitizeKingDoctrineList(row.unlocked_king_doctrines),
    level_stars: sanitizeLevelStars(row.level_stars),
    claimed_chapters: sanitizeClaimedChapters(row.claimed_chapters),
    updated_at: row.updated_at
      ? new Date(row.updated_at as string).toISOString()
      : undefined,
  };
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`player-get:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Çok fazla istek gönderildi." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rl.retryAfterSec),
        },
      }
    );
  }

  const playerId = request.nextUrl.searchParams.get("player_id")?.trim();

  if (!playerId || !isValidPlayerId(playerId)) {
    return NextResponse.json(
      { error: "Geçerli bir player_id parametresi gereklidir." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        player: null,
        storage: "local",
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  try {
    const sql = await ensurePlayersTable();
    if (!sql) {
      return NextResponse.json(
        { player: null, storage: "local" },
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
        coins,
        high_score,
        mob_high_score,
        king_high_score,
        upgrade_squad,
        upgrade_income,
        upgrade_power,
        mob_upgrade_rate,
        mob_upgrade_champ,
        mob_upgrade_power,
        king_upgrade_tower,
        king_upgrade_castle,
        king_upgrade_hero,
        games_played,
        total_wins,
        equipped_cannon,
        unlocked_cannons,
        equipped_skin,
        unlocked_skins,
        equipped_hero,
        unlocked_heroes,
        equipped_king_doctrine,
        unlocked_king_doctrines,
        level_stars,
        claimed_chapters,
        updated_at
      FROM players
      WHERE player_id = ${playerId}
      LIMIT 1
    `;

    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      return NextResponse.json(
        { player: null, storage: "neon" },
        { headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { player: mapRowToProfile(row), storage: "neon" },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[GET /api/player] Veritabanı hatası, yerel moda dönülüyor:", error);
    return NextResponse.json(
      {
        player: null,
        storage: "local",
        fallback: true,
      },
      { headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rlIp = checkRateLimit(`player-post:${ip}`, 40, 60_000);
  if (!rlIp.allowed) {
    return NextResponse.json(
      { error: "Çok fazla kayıt isteği gönderildi." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rlIp.retryAfterSec),
        },
      }
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return NextResponse.json(
      { error: "İçerik tipi application/json olmalıdır." },
      { status: 415, headers: NO_STORE_HEADERS }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "İstek boyutu sınırı aşıldı." },
      { status: 413, headers: NO_STORE_HEADERS }
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json(
      { error: "İstek gövdesi okunamadı." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "İstek boyutu sınırı aşıldı." },
      { status: 413, headers: NO_STORE_HEADERS }
    );
  }

  let body: Partial<PlayerProfile>;
  try {
    body = JSON.parse(rawText) as Partial<PlayerProfile>;
  } catch {
    return NextResponse.json(
      { error: "Geçersiz JSON verisi." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Geçersiz veri yapısı." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const sanitized = sanitizePlayerPayload(body);
  if (!sanitized || !isValidPlayerId(sanitized.player_id)) {
    return NextResponse.json(
      { error: "Geçerli bir player_id gereklidir." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        ok: true,
        player: sanitized,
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
          ok: true,
          player: sanitized,
          storage: "local",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const cannonsCsv = sanitized.unlocked_cannons.join(",");
    const skinsCsv = sanitized.unlocked_skins.join(",");
    const heroesCsv = sanitized.unlocked_heroes.join(",");
    const doctrinesCsv = sanitized.unlocked_king_doctrines.join(",");
    const starsJson = JSON.stringify(sanitized.level_stars);
    const chaptersCsv = sanitized.claimed_chapters.join(",");

    const rows = await sql`
      INSERT INTO players (
        player_id,
        username,
        avatar,
        current_level,
        mob_level,
        king_level,
        coins,
        high_score,
        mob_high_score,
        king_high_score,
        upgrade_squad,
        upgrade_income,
        upgrade_power,
        mob_upgrade_rate,
        mob_upgrade_champ,
        mob_upgrade_power,
        king_upgrade_tower,
        king_upgrade_castle,
        king_upgrade_hero,
        games_played,
        total_wins,
        equipped_cannon,
        unlocked_cannons,
        equipped_skin,
        unlocked_skins,
        equipped_hero,
        unlocked_heroes,
        equipped_king_doctrine,
        unlocked_king_doctrines,
        level_stars,
        claimed_chapters,
        updated_at
      )
      VALUES (
        ${sanitized.player_id},
        ${sanitized.username},
        ${sanitized.avatar},
        ${sanitized.current_level},
        ${sanitized.mob_level},
        ${sanitized.king_level},
        ${sanitized.coins},
        ${sanitized.high_score},
        ${sanitized.mob_high_score},
        ${sanitized.king_high_score},
        ${sanitized.upgrade_squad},
        ${sanitized.upgrade_income},
        ${sanitized.upgrade_power},
        ${sanitized.mob_upgrade_rate},
        ${sanitized.mob_upgrade_champ},
        ${sanitized.mob_upgrade_power},
        ${sanitized.king_upgrade_tower},
        ${sanitized.king_upgrade_castle},
        ${sanitized.king_upgrade_hero},
        ${sanitized.games_played},
        ${sanitized.total_wins},
        ${sanitized.equipped_cannon},
        ${cannonsCsv},
        ${sanitized.equipped_skin},
        ${skinsCsv},
        ${sanitized.equipped_hero},
        ${heroesCsv},
        ${sanitized.equipped_king_doctrine},
        ${doctrinesCsv},
        ${starsJson},
        ${chaptersCsv},
        NOW()
      )
      ON CONFLICT (player_id) DO UPDATE SET
        username = EXCLUDED.username,
        avatar = EXCLUDED.avatar,
        current_level = GREATEST(players.current_level, EXCLUDED.current_level),
        mob_level = GREATEST(players.mob_level, EXCLUDED.mob_level),
        king_level = GREATEST(players.king_level, EXCLUDED.king_level),
        coins = EXCLUDED.coins,
        high_score = GREATEST(players.high_score, EXCLUDED.high_score),
        mob_high_score = GREATEST(players.mob_high_score, EXCLUDED.mob_high_score),
        king_high_score = GREATEST(players.king_high_score, EXCLUDED.king_high_score),
        upgrade_squad = GREATEST(players.upgrade_squad, EXCLUDED.upgrade_squad),
        upgrade_income = GREATEST(players.upgrade_income, EXCLUDED.upgrade_income),
        upgrade_power = GREATEST(players.upgrade_power, EXCLUDED.upgrade_power),
        mob_upgrade_rate = GREATEST(players.mob_upgrade_rate, EXCLUDED.mob_upgrade_rate),
        mob_upgrade_champ = GREATEST(players.mob_upgrade_champ, EXCLUDED.mob_upgrade_champ),
        mob_upgrade_power = GREATEST(players.mob_upgrade_power, EXCLUDED.mob_upgrade_power),
        king_upgrade_tower = GREATEST(players.king_upgrade_tower, EXCLUDED.king_upgrade_tower),
        king_upgrade_castle = GREATEST(players.king_upgrade_castle, EXCLUDED.king_upgrade_castle),
        king_upgrade_hero = GREATEST(players.king_upgrade_hero, EXCLUDED.king_upgrade_hero),
        games_played = GREATEST(players.games_played, EXCLUDED.games_played),
        total_wins = GREATEST(players.total_wins, EXCLUDED.total_wins),
        equipped_cannon = EXCLUDED.equipped_cannon,
        unlocked_cannons = EXCLUDED.unlocked_cannons,
        equipped_skin = EXCLUDED.equipped_skin,
        unlocked_skins = EXCLUDED.unlocked_skins,
        equipped_hero = EXCLUDED.equipped_hero,
        unlocked_heroes = EXCLUDED.unlocked_heroes,
        equipped_king_doctrine = EXCLUDED.equipped_king_doctrine,
        unlocked_king_doctrines = EXCLUDED.unlocked_king_doctrines,
        level_stars = EXCLUDED.level_stars,
        claimed_chapters = EXCLUDED.claimed_chapters,
        updated_at = NOW()
      RETURNING
        player_id,
        username,
        avatar,
        current_level,
        mob_level,
        king_level,
        coins,
        high_score,
        mob_high_score,
        king_high_score,
        upgrade_squad,
        upgrade_income,
        upgrade_power,
        mob_upgrade_rate,
        mob_upgrade_champ,
        mob_upgrade_power,
        king_upgrade_tower,
        king_upgrade_castle,
        king_upgrade_hero,
        games_played,
        total_wins,
        equipped_cannon,
        unlocked_cannons,
        equipped_skin,
        unlocked_skins,
        equipped_hero,
        unlocked_heroes,
        equipped_king_doctrine,
        unlocked_king_doctrines,
        level_stars,
        claimed_chapters,
        updated_at
    `;

    const row = rows[0] as Record<string, unknown>;
    return NextResponse.json(
      {
        ok: true,
        player: mapRowToProfile(row),
        storage: "neon",
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[POST /api/player] Veritabanı hatası, yerel moda dönülüyor:", error);
    return NextResponse.json(
      {
        ok: true,
        player: sanitized,
        storage: "local",
        fallback: true,
      },
      { headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`player-del:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Çok fazla istek gönderildi." },
      { status: 429, headers: { ...NO_STORE_HEADERS, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const playerId = request.nextUrl.searchParams.get("player_id")?.trim();
  if (!playerId || !isValidPlayerId(playerId)) {
    return NextResponse.json(
      { error: "Geçerli bir player_id gereklidir." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: true, deleted: true, storage: "local" }, { headers: NO_STORE_HEADERS });
  }

  try {
    const sql = await ensurePlayersTable();
    if (sql) {
      await sql`DELETE FROM players WHERE player_id = ${playerId}`;
    }
    return NextResponse.json({ ok: true, deleted: true, storage: "neon" }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("[DELETE /api/player] Silme hatası:", error);
    return NextResponse.json({ ok: true, deleted: false, storage: "local" }, { headers: NO_STORE_HEADERS });
  }
}
