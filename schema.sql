-- Kapı Koşusu & Ordu Topu — Neon Postgres Şeması
-- Bu tablo ve yeni sütunlar API ilk çağrıldığında otomatik olarak da oluşturulur/güncellenir.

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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_players_leaderboard
  ON players (high_score DESC, current_level DESC, updated_at ASC);
