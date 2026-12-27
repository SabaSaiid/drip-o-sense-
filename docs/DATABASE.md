# Database (SQLite, on the hub)

Times are UTC milliseconds. No patient identifiers.

| Table | Columns |
|---|---|
| `users` | id, username (unique), password_hash, role (`nurse`, `admin`), disabled_at |
| `sessions` | token_hash, user_id, expires_at |
| `devices` | id, serial (unique), mqtt_username, firmware_version, calibration_factor, calibrated_at, last_seen_at |
| `beds` | id, label (unique), device_id (nullable, unique) |
| `container_profiles` | id, name, nominal_ml, empty_grams, density_g_per_ml |
| `infusions` | id, bed_id, profile_id, expected_ml_per_h (nullable), started_at, ended_at |
| `readings` | infusion_id, at, volume_ml, rate_ml_per_h (nullable), state |
| `alarms` | id, device_id, infusion_id (nullable), seq, type, raised_at, cleared_at, acked_at, acked_by |
| `audit_log` | id, at, user_id, action, detail |

## Rules
- Unique `(device_id, seq)` on `alarms`, so repeated MQTT delivery does not duplicate.
- Store one reading a minute; delete readings after 30 days. Keep alarms and the audit log.
- `audit_log` is append-only.
- Schema changes are numbered SQL files in `hub/migrations/`; never edit an applied one.
