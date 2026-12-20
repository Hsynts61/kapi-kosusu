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
          current_level INTEGER NOT NULL DEFAULT 1,
          coins INTEGER NOT NULL DEFAULT 0,
          high_score INTEGER NOT NULL DEFAULT 0,
          upgrade_squad INTEGER NOT NULL DEFAULT 1,
          upgrade_income INTEGER NOT NULL DEFAULT 1,
          upgrade_power INTEGER NOT NULL DEFAULT 1,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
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
