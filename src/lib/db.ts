import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let schemaInitPromise: Promise<void> | null = null;

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL;
  return Boolean(url && url.trim().length > 0);
}

export function getSqlClient(): NeonQueryFunction<false, false> | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  return neon(url);
}

export async function ensurePlayersTable(): Promise<NeonQueryFunction<false, false> | null> {
  const sql = getSqlClient();
  if (!sql) return null;

  if (!schemaInitPromise) {
    schemaInitPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS players (
          player_id TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          avatar TEXT NOT NULL DEFAULT 'helmet',
          current_level INTEGER NOT NULL DEFAULT 1,
          mob_level INTEGER NOT NULL DEFAULT 1,
          coins INTEGER NOT NULL DEFAULT 0,
          high_score INTEGER NOT NULL DEFAULT 0,
          mob_high_score INTEGER NOT NULL DEFAULT 0,
          upgrade_squad INTEGER NOT NULL DEFAULT 1,
          upgrade_income INTEGER NOT NULL DEFAULT 1,
          upgrade_power INTEGER NOT NULL DEFAULT 1,
          games_played INTEGER NOT NULL DEFAULT 0,
          total_wins INTEGER NOT NULL DEFAULT 0,
          equipped_cannon TEXT NOT NULL DEFAULT 'classic',
          unlocked_cannons TEXT NOT NULL DEFAULT 'classic',
          equipped_skin TEXT NOT NULL DEFAULT 'blue',
          unlocked_skins TEXT NOT NULL DEFAULT 'blue',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS avatar TEXT NOT NULL DEFAULT 'helmet'`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS mob_level INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS mob_high_score INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS games_played INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS total_wins INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS equipped_cannon TEXT NOT NULL DEFAULT 'classic'`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS unlocked_cannons TEXT NOT NULL DEFAULT 'classic'`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS equipped_skin TEXT NOT NULL DEFAULT 'blue'`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS unlocked_skins TEXT NOT NULL DEFAULT 'blue'`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS equipped_hero TEXT NOT NULL DEFAULT 'tank'`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS unlocked_heroes TEXT NOT NULL DEFAULT 'tank'`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS level_stars TEXT NOT NULL DEFAULT '{}'`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS claimed_chapters TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS king_level INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS king_high_score INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS mob_upgrade_rate INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS mob_upgrade_champ INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS mob_upgrade_power INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS king_upgrade_tower INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS king_upgrade_castle INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS king_upgrade_hero INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS equipped_king_doctrine TEXT NOT NULL DEFAULT 'royal'`;
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS unlocked_king_doctrines TEXT NOT NULL DEFAULT 'royal'`;

      await sql`
        CREATE INDEX IF NOT EXISTS idx_players_leaderboard
        ON players (high_score DESC, current_level DESC, updated_at ASC)
      `;
    })().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }

  await schemaInitPromise;
  return sql;
}
