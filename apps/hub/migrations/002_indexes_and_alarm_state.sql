CREATE TABLE IF NOT EXISTS alarm_state (
  device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  cleared_seq INTEGER NOT NULL,
  cleared_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, type)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_open_infusion ON infusions(bed_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_infusions_bed_ended ON infusions(bed_id, ended_at);
CREATE INDEX IF NOT EXISTS idx_alarms_device_cleared ON alarms(device_id, cleared_at);
CREATE INDEX IF NOT EXISTS idx_readings_at ON readings(at);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit log is append-only');
END;

CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit log is append-only');
END;
