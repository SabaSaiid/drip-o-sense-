import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_WARD_PRESETS } from "@drip-sense/sim-core";
import { hashPassword } from "./auth.js";
import type { HubConfig } from "./config.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = resolve(__dirname, "../migrations");

export function openDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  runMigrations(db);
  return db;
}

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const appliedRows = db
    .prepare("SELECT version FROM schema_migrations")
    .all() as Array<{ version: string }>;
  const applied = new Set(appliedRows.map((r) => r.version));

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
    db.exec("BEGIN");
    try {
      db.exec(sql);
      db.prepare(
        "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
      ).run(file, Date.now());
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}

export function seedIfEmpty(db: DatabaseSync, cfg: HubConfig, nowMs = Date.now()): void {
  const userCount = (
    db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }
  ).c;
  if (userCount === 0) {
    const insertUser = db.prepare(
      "INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)",
    );
    insertUser.run(cfg.devAdminUser, hashPassword(cfg.devAdminPass), "admin");
    insertUser.run(cfg.devNurseUser, hashPassword(cfg.devNursePass), "nurse");
    db.prepare(
      "INSERT INTO audit_log (at, user_id, action, detail) VALUES (?, NULL, 'seed.users', ?)",
    ).run(nowMs, "Seeded initial admin and nurse accounts (change defaults before deployment).");
  }

  const profileCount = (
    db.prepare("SELECT COUNT(*) as c FROM container_profiles").get() as { c: number }
  ).c;
  if (profileCount === 0) {
    const insProfile = db.prepare(
      "INSERT INTO container_profiles (name, nominal_ml, empty_grams, density_g_per_ml) VALUES (?, ?, ?, ?)",
    );
    insProfile.run("NS 500 mL Plastic", 500, 28, 1.005);
    insProfile.run("RL 1000 mL Plastic", 1000, 42, 1.007);
    insProfile.run("D5W 500 mL Glass", 500, 295, 1.018);
    insProfile.run("Antibiotic 100 mL Glass", 100, 128, 1.005);
  }

  const bedCount = (
    db.prepare("SELECT COUNT(*) as c FROM beds").get() as { c: number }
  ).c;
  if (bedCount === 0) {
    db.exec("BEGIN");
    try {
      const profiles = db
        .prepare("SELECT id, nominal_ml FROM container_profiles ORDER BY id ASC")
        .all() as Array<{ id: number; nominal_ml: number }>;
      const p500 = profiles.find((p) => p.nominal_ml === 500)?.id ?? profiles[0]!.id;
      const p1000 = profiles.find((p) => p.nominal_ml === 1000)?.id ?? p500;
      const p100 = profiles.find((p) => p.nominal_ml === 100)?.id ?? p500;

      const insDev = db.prepare(
        `INSERT INTO devices (serial, mqtt_username, firmware_version, calibration_factor, calibrated_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      const insBed = db.prepare("INSERT INTO beds (label, device_id) VALUES (?, ?)");
      const insLayout = db.prepare(
        "INSERT INTO bed_layouts (bed_id, zone, x, y) VALUES (?, ?, ?, ?)",
      );
      const insInf = db.prepare(
        "INSERT INTO infusions (bed_id, profile_id, expected_ml_per_h, started_at) VALUES (?, ?, ?, ?)",
      );
      const insReading = db.prepare(
        "INSERT INTO readings (infusion_id, at, volume_ml, rate_ml_per_h, state) VALUES (?, ?, ?, ?, ?)",
      );
      const insAlarm = db.prepare(
        `INSERT INTO alarms (device_id, infusion_id, seq, type, raised_at, cleared_at, acked_at, acked_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
      );

      DEFAULT_WARD_PRESETS.forEach((preset, idx) => {
        const col = idx % 5;
        const row = Math.floor(idx / 5);
        const zone = row === 0 ? "Ward A — North" : "Ward A — South";
        const x = 10 + col * 19;
        const y = 20 + row * 48;

        const calibratedAt =
          idx === 4
            ? nowMs - 140 * 86_400_000 // overdue calibration example
            : nowMs - (idx + 3) * 86_400_000;
        const lastSeenAt = preset.online === false ? nowMs - 180_000 : nowMs;
        const devRes = insDev.run(
          preset.serial,
          `dev_${preset.serial.toLowerCase()}`,
          idx % 3 === 0 ? "0.2.1-dev" : "0.2.0-dev",
          420.0 + (idx - 5) * 0.8,
          calibratedAt,
          lastSeenAt,
        );
        const deviceId = Number(devRes.lastInsertRowid);
        const bedRes = insBed.run(preset.bedLabel, deviceId);
        const bedId = Number(bedRes.lastInsertRowid);
        insLayout.run(bedId, zone, x, y);

        if (preset.activeInfusion !== false) {
          const profileId =
            preset.nominalMl === 1000 ? p1000 : preset.nominalMl === 100 ? p100 : p500;
          const startedAt = nowMs - (90 + idx * 12) * 60_000;
          const infRes = insInf.run(bedId, profileId, preset.expectedMlH, startedAt);
          const infusionId = Number(infRes.lastInsertRowid);

          // Seed 30 minutes of realistic historical readings so Bed Detail charts are immediately rich
          const rate = preset.actualRateMlH ?? preset.expectedMlH;
          for (let m = 30; m >= 0; m--) {
            const at = nowMs - m * 60_000;
            const vol = Math.min(
              preset.nominalMl,
              Math.max(0, preset.initialVolumeMl + (rate * m) / 60),
            );
            insReading.run(infusionId, at, Math.round(vol * 10) / 10, rate, "normal");
          }

          // Seed a couple historical cleared alarms for analytics/heatmap
          if (idx === 1 || idx === 3 || idx === 5) {
            insAlarm.run(
              deviceId,
              infusionId,
              900 + idx,
              idx === 3 ? "disturbed" : "nearly_empty",
              nowMs - (idx * 2 + 1) * 3_600_000,
              nowMs - (idx * 2 + 1) * 3_600_000 + 240_000,
              nowMs - (idx * 2 + 1) * 3_600_000 + 95_000,
            );
          }
        }
      });
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}

export function purgeOldReadings(db: DatabaseSync, nowMs = Date.now()): number {
  const cutoff = nowMs - 30 * 86_400_000;
  const res = db.prepare("DELETE FROM readings WHERE at < ?").run(cutoff);
  return Number(res.changes ?? 0);
}

export function appendAudit(
  db: DatabaseSync,
  userId: number | null,
  action: string,
  detail: string,
  nowMs = Date.now(),
): void {
  db.prepare(
    "INSERT INTO audit_log (at, user_id, action, detail) VALUES (?, ?, ?, ?)",
  ).run(nowMs, userId, action, detail.replace(/[\r\n]+/g, " "));
}
