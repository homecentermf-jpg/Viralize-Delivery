ALTER TABLE stores ADD COLUMN cashback_pct REAL NOT NULL DEFAULT 0;
CREATE TABLE cash_sessions (id TEXT PRIMARY KEY, store_id TEXT NOT NULL, opened_at TEXT NOT NULL, closed_at TEXT, opening REAL NOT NULL, counted REAL, expected REAL);
CREATE TABLE tabs (id TEXT PRIMARY KEY, store_id TEXT NOT NULL, label TEXT NOT NULL, items TEXT NOT NULL DEFAULT '[]', total REAL NOT NULL DEFAULT 0, payment TEXT, opened_at TEXT NOT NULL, closed_at TEXT);
CREATE TABLE redemptions (id TEXT PRIMARY KEY, store_id TEXT NOT NULL, phone TEXT NOT NULL, amount REAL NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE reviews (order_id TEXT PRIMARY KEY, store_id TEXT NOT NULL, stars INTEGER NOT NULL, created_at TEXT NOT NULL);
