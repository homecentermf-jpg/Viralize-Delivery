PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'owner' CHECK(role IN ('admin','owner')),
 must_change INTEGER NOT NULL DEFAULT 0 CHECK(must_change IN (0,1)), created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS only_one_admin ON users(role) WHERE role='admin';
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS auth_attempts (key_hash TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS stores (
 id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
 logo_url TEXT NOT NULL DEFAULT '', banner_url TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '#c84e2e',
 whatsapp TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', eta TEXT NOT NULL DEFAULT '30–45 min',
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)), is_open INTEGER NOT NULL DEFAULT 1 CHECK(is_open IN(0,1)),
 delivery_enabled INTEGER NOT NULL DEFAULT 1 CHECK(delivery_enabled IN(0,1)), pickup_enabled INTEGER NOT NULL DEFAULT 1 CHECK(pickup_enabled IN(0,1)),
 default_fee REAL NOT NULL DEFAULT 0 CHECK(default_fee>=0), min_order REAL NOT NULL DEFAULT 0 CHECK(min_order>=0),
 payment_methods TEXT NOT NULL DEFAULT '["Pix na entrega","Cartão na entrega","Dinheiro"]',
 plan TEXT NOT NULL DEFAULT 'Pro' CHECK(plan IN ('Básico','Pro','Premium')), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS store_members (store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(store_id,user_id));
CREATE INDEX IF NOT EXISTS store_members_user ON store_members(user_id);
CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,name TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0));
CREATE TABLE IF NOT EXISTS products (
 id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
 name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',price REAL NOT NULL CHECK(price>=0),
 image_url TEXT NOT NULL DEFAULT '',emoji TEXT NOT NULL DEFAULT '🍽️',active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 options TEXT NOT NULL DEFAULT '[]',position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0)
);
CREATE TABLE IF NOT EXISTS zones (id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,name TEXT NOT NULL,fee REAL NOT NULL CHECK(fee>=0),UNIQUE(store_id,name));
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
 tracking_token TEXT NOT NULL UNIQUE,code TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,
 customer_name TEXT NOT NULL,customer_phone TEXT NOT NULL,
 fulfillment TEXT NOT NULL CHECK(fulfillment IN ('delivery','pickup')),zone_id TEXT REFERENCES zones(id) ON DELETE SET NULL,
 address TEXT NOT NULL DEFAULT '',payment TEXT NOT NULL,notes TEXT NOT NULL DEFAULT '',items TEXT NOT NULL,
 subtotal REAL NOT NULL,delivery_fee REAL NOT NULL,total REAL NOT NULL,
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','accepted','preparing','ready','out','delivered','cancelled')),
 UNIQUE(store_id,code)
);
CREATE INDEX IF NOT EXISTS categories_store ON categories(store_id,position);
CREATE INDEX IF NOT EXISTS products_store ON products(store_id,active,position);
CREATE INDEX IF NOT EXISTS zones_store ON zones(store_id);
CREATE INDEX IF NOT EXISTS orders_store_created ON orders(store_id,created_at DESC);
CREATE INDEX IF NOT EXISTS orders_store_updated ON orders(store_id,updated_at);
CREATE INDEX IF NOT EXISTS orders_store_phone ON orders(store_id,customer_phone,created_at DESC);
CREATE TABLE IF NOT EXISTS media (key TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,created_at TEXT NOT NULL,bytes INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS media_store ON media(store_id);
