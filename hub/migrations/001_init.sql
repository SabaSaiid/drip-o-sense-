CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('nurse','admin')), disabled_at INTEGER);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE TABLE devices (id INTEGER PRIMARY KEY, serial TEXT NOT NULL UNIQUE, mqtt_username TEXT, firmware_version TEXT,
  calibration_factor REAL, calibrated_at INTEGER, last_seen_at INTEGER);
CREATE TABLE beds (id INTEGER PRIMARY KEY, label TEXT NOT NULL UNIQUE, device_id INTEGER UNIQUE REFERENCES devices(id));
CREATE TABLE container_profiles (id INTEGER PRIMARY KEY, name TEXT NOT NULL, nominal_ml REAL NOT NULL,
  empty_grams REAL NOT NULL, density_g_per_ml REAL NOT NULL);
CREATE TABLE infusions (id INTEGER PRIMARY KEY, bed_id INTEGER NOT NULL REFERENCES beds(id),
  profile_id INTEGER NOT NULL REFERENCES container_profiles(id), expected_ml_per_h REAL,
  started_at INTEGER NOT NULL, ended_at INTEGER);
CREATE UNIQUE INDEX one_open_infusion ON infusions(bed_id) WHERE ended_at IS NULL;
CREATE TABLE readings (infusion_id INTEGER NOT NULL REFERENCES infusions(id), at INTEGER NOT NULL,
  volume_ml REAL NOT NULL, rate_ml_per_h REAL, state TEXT NOT NULL);
CREATE TABLE alarms (id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES devices(id),
  infusion_id INTEGER REFERENCES infusions(id), seq INTEGER NOT NULL, type TEXT NOT NULL, raised_at INTEGER NOT NULL,
  cleared_at INTEGER, acked_at INTEGER, acked_by INTEGER REFERENCES users(id), UNIQUE (device_id, seq));
CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, user_id INTEGER, action TEXT NOT NULL, detail TEXT);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
