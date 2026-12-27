CREATE TABLE IF NOT EXISTS alarm_state (
  device_id INTEGER NOT NULL REFERENCES devices(id),
  type TEXT NOT NULL,
  cleared_seq INTEGER NOT NULL,
  cleared_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, type)
);
CREATE INDEX IF NOT EXISTS readings_at_idx ON readings(at);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);
