-- Drip-Sense SQLite schema (aligned with docs/DATABASE.md)
-- All timestamps are UTC epoch milliseconds. Zero patient identifiers.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('nurse', 'admin')),
  disabled_at INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  serial TEXT NOT NULL UNIQUE,
  mqtt_username TEXT NOT NULL,
  firmware_version TEXT NOT NULL,
  calibration_factor REAL NOT NULL,
  calibrated_at INTEGER,
  last_seen_at INTEGER
);

CREATE TABLE IF NOT EXISTS beds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL UNIQUE,
  device_id INTEGER UNIQUE REFERENCES devices(id) ON DELETE SET NULL
);

-- Additive layout coordinates for the interactive ward floorplan
CREATE TABLE IF NOT EXISTS bed_layouts (
  bed_id INTEGER PRIMARY KEY REFERENCES beds(id) ON DELETE CASCADE,
  zone TEXT NOT NULL DEFAULT 'Ward A',
  x REAL NOT NULL DEFAULT 10,
  y REAL NOT NULL DEFAULT 10
);

CREATE TABLE IF NOT EXISTS container_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  nominal_ml REAL NOT NULL,
  empty_grams REAL NOT NULL,
  density_g_per_ml REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS infusions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bed_id INTEGER NOT NULL REFERENCES beds(id) ON DELETE CASCADE,
  profile_id INTEGER NOT NULL REFERENCES container_profiles(id),
  expected_ml_per_h REAL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER
);

CREATE TABLE IF NOT EXISTS readings (
  infusion_id INTEGER NOT NULL REFERENCES infusions(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  volume_ml REAL NOT NULL,
  rate_ml_per_h REAL,
  state TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_readings_infusion_at ON readings(infusion_id, at);

CREATE TABLE IF NOT EXISTS alarms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  infusion_id INTEGER REFERENCES infusions(id) ON DELETE SET NULL,
  seq INTEGER NOT NULL,
  type TEXT NOT NULL,
  raised_at INTEGER NOT NULL,
  cleared_at INTEGER,
  acked_at INTEGER,
  acked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE(device_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_alarms_raised_at ON alarms(raised_at);

-- Append-only audit log
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL
);
