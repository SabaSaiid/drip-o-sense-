import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import swagger from "@fastify/swagger";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import {
  BedLayoutSchema,
  CreateBedSchema,
  CreateContainerProfileSchema,
  CreateDeviceSchema,
  CreateUserSchema,
  LoginRequestSchema,
  SimActionSchema,
  StartInfusionSchema,
  UpdateBedSchema,
  UpdateDeviceCalibrationSchema,
  alarmSeverity,
  type AlarmRecord,
  type UserRole,
} from "@drip-sense/contracts";
import {
  LoginLockoutTracker,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  createSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from "./auth.js";
import type { HubConfig } from "./config.js";
import { appendAudit } from "./db.js";
import { WardRuntime } from "./state.js";

interface AuthedUser {
  id: number;
  username: string;
  role: UserRole;
}

declare module "fastify" {
  interface FastifyRequest {
    authUser: AuthedUser | null;
  }
}

export interface BuildAppOptions {
  db: DatabaseSync;
  cfg: HubConfig;
  runtime?: WardRuntime;
  logger?: boolean;
}

export async function buildHubApp(opts: BuildAppOptions) {
  const { db, cfg } = opts;
  const runtime = opts.runtime ?? new WardRuntime(db, cfg);
  const lockout = new LoginLockoutTracker();

  const app = Fastify({
    logger: opts.logger ?? {
      level: "info",
      redact: ["req.headers.cookie", "req.headers.authorization", "body.password"],
    },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest("authUser", null);

  const allowedOrigins = new Set(
    cfg.allowedOrigin
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const dummyPasswordHash = hashPassword("not-a-real-password-dummy");
  const sseClosers = new Set<() => void>();

  function parseEpochParam(raw: string | undefined, fallback: number): number | null {
    if (raw === undefined || raw === "") return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && Number.isInteger(n) && n >= 0 ? n : null;
  }

  function parseLimitParam(raw: string | undefined, fallback: number): number | null {
    if (raw === undefined || raw === "") return fallback;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1) return null;
    return Math.min(500, n);
  }

  function isSqliteConstraint(err: unknown, kind: "UNIQUE" | "FOREIGN KEY"): boolean {
    const msg = err instanceof Error ? err.message : String(err);
    return msg.toUpperCase().includes(kind);
  }

  app.addHook("onClose", async () => {
    for (const close of Array.from(sseClosers)) close();
  });

  await app.register(helmet, {
    contentSecurityPolicy: false, // Allows SPA inline styles/SSE cleanly on local ward host
  });
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.has(origin)) {
        cb(null, true);
      } else {
        cb(null, false);
      }
    },
    credentials: true,
  });
  await app.register(cookie);
  await app.register(rateLimit, {
    max: 300,
    timeWindow: "1 minute",
  });
  await app.register(swagger, {
    openapi: {
      info: {
        title: "Drip-Sense Local Ward Hub API",
        version: "0.1.0",
        description:
          "Local offline-first API for Drip-Sense gravity IV monitor prototype (not a certified medical device). Zero patient identifiers.",
      },
    },
    transform: jsonSchemaTransform,
  });

  function sendError(reply: FastifyReply, status: number, code: string, message: string) {
    return reply.status(status).send({ error: { code, message } });
  }

  function resolveSession(req: FastifyRequest): AuthedUser | null {
    const raw = req.cookies[SESSION_COOKIE_NAME];
    if (!raw) return null;
    const tokenHash = hashSessionToken(raw);
    const row = db
      .prepare(
        `SELECT u.id, u.username, u.role, u.disabled_at, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`,
      )
      .get(tokenHash) as
      | { id: number; username: string; role: UserRole; disabled_at: number | null; expires_at: number }
      | undefined;
    if (!row || row.disabled_at !== null || row.expires_at < Date.now()) {
      return null;
    }
    return { id: row.id, username: row.username, role: row.role };
  }

  async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
    const user = resolveSession(req);
    if (!user) {
      return sendError(reply, 401, "UNAUTHORIZED", "Authentication required");
    }
    req.authUser = user;
  }

  async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
    const user = resolveSession(req);
    if (!user) {
      return sendError(reply, 401, "UNAUTHORIZED", "Authentication required");
    }
    if (user.role !== "admin") {
      return sendError(reply, 403, "FORBIDDEN", "Administrator role required");
    }
    req.authUser = user;
  }

  // Health, readiness, OpenAPI, Prometheus metrics
  app.get("/healthz", async () => ({
    status: "ok",
    uptimeSec: runtime.getUptimeSec(),
    ingestMode: cfg.ingestMode,
    simulatorEnabled: cfg.simulatorEnabled,
  }));

  app.get("/readyz", async (_req, reply) => {
    try {
      db.prepare("SELECT 1").get();
      return { status: "ready" };
    } catch {
      return sendError(reply, 503, "DB_UNAVAILABLE", "Database unavailable");
    }
  });

  app.get("/openapi.json", async () => app.swagger());

  app.get("/metrics", async (_req, reply) => {
    const beds = runtime.getAllBedSnapshots();
    const online = beds.filter((b) => b.online).length;
    const activeAlarms = beds.reduce((sum, b) => sum + b.activeAlarms.length, 0);
    const lines = [
      "# HELP drip_sense_beds_total Total configured beds",
      "# TYPE drip_sense_beds_total gauge",
      `drip_sense_beds_total ${beds.length}`,
      "# HELP drip_sense_beds_online Currently online bedside devices",
      "# TYPE drip_sense_beds_online gauge",
      `drip_sense_beds_online ${online}`,
      "# HELP drip_sense_active_alarms Active uncleared alarms",
      "# TYPE drip_sense_active_alarms gauge",
      `drip_sense_active_alarms ${activeAlarms}`,
      "# HELP drip_sense_sse_clients Connected dashboard SSE clients",
      "# TYPE drip_sense_sse_clients gauge",
      `drip_sense_sse_clients ${runtime.getClientCount()}`,
      "# HELP drip_sense_ingest_messages_total Processed device messages",
      "# TYPE drip_sense_ingest_messages_total counter",
      `drip_sense_ingest_messages_total ${runtime.ingestMessages}`,
    ];
    return reply.type("text/plain; version=0.0.4").send(lines.join("\n") + "\n");
  });

  // Auth routes
  app.post(
    "/api/login",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const parsed = LoginRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(reply, 400, "INVALID_INPUT", "Username and password required");
      }
      const { username, password } = parsed.data;
      const lockKey = `${req.ip}:${username.toLowerCase()}`;
      if (lockout.isLocked(lockKey)) {
        return sendError(reply, 429, "ACCOUNT_LOCKED", "Too many failed attempts. Try again in 5 minutes.");
      }

      const row = db
        .prepare(
          "SELECT id, username, password_hash, role, disabled_at FROM users WHERE username = ?",
        )
        .get(username) as
        | { id: number; username: string; password_hash: string; role: UserRole; disabled_at: number | null }
        | undefined;

      const passwordOk = verifyPassword(password, row?.password_hash ?? dummyPasswordHash);
      if (!row || row.disabled_at !== null || !passwordOk) {
        lockout.recordFailure(lockKey);
        appendAudit(db, null, "auth.login_failed", `username=${row ? username : "unknown"} ip=${req.ip}`);
        return sendError(reply, 401, "INVALID_CREDENTIALS", "Invalid username or password");
      }

      lockout.recordSuccess(lockKey);
      const { raw, hash } = createSessionToken();
      const expiresAt = Date.now() + SESSION_TTL_MS;
      db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
        hash,
        row.id,
        expiresAt,
      );
      appendAudit(db, row.id, "auth.login", `ip=${req.ip}`);

      reply.setCookie(SESSION_COOKIE_NAME, raw, {
        httpOnly: true,
        sameSite: "lax",
        secure: cfg.cookieSecure,
        path: "/",
        maxAge: Math.floor(SESSION_TTL_MS / 1000),
      });

      return {
        user: {
          id: row.id,
          username: row.username,
          role: row.role,
          disabledAt: row.disabled_at,
        },
        simulatorEnabled: cfg.simulatorEnabled,
        simSpeed: runtime.getSimSpeed(),
      };
    },
  );

  app.post("/api/logout", async (req, reply) => {
    const raw = req.cookies[SESSION_COOKIE_NAME];
    if (raw) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashSessionToken(raw));
    }
    reply.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
      secure: cfg.cookieSecure,
      path: "/",
    });
    return { ok: true };
  });

  app.get("/api/me", { preHandler: requireAuth }, async (req) => ({
    user: {
      id: req.authUser!.id,
      username: req.authUser!.username,
      role: req.authUser!.role,
      disabledAt: null,
    },
    simulatorEnabled: cfg.simulatorEnabled,
    simSpeed: runtime.getSimSpeed(),
    ingestMode: cfg.ingestMode,
  }));

  // Beds, Profiles & Readings
  app.get("/api/beds", { preHandler: requireAuth }, async () => ({
    beds: runtime.getAllBedSnapshots(),
    at: Date.now(),
    simulatorEnabled: cfg.simulatorEnabled,
    simSpeed: runtime.getSimSpeed(),
  }));

  app.get("/api/profiles", { preHandler: requireAuth }, async () => {
    const rows = db
      .prepare("SELECT id, name, nominal_ml, empty_grams, density_g_per_ml FROM container_profiles ORDER BY nominal_ml ASC, name ASC")
      .all() as Array<{
      id: number;
      name: string;
      nominal_ml: number;
      empty_grams: number;
      density_g_per_ml: number;
    }>;
    return {
      profiles: rows.map((p) => ({
        id: p.id,
        name: p.name,
        nominalMl: p.nominal_ml,
        emptyGrams: p.empty_grams,
        densityGPerMl: p.density_g_per_ml,
      })),
    };
  });

  app.get("/api/beds/:id/readings", { preHandler: requireAuth }, async (req, reply) => {
    const bedId = Number((req.params as { id: string }).id);
    if (!Number.isInteger(bedId) || bedId <= 0) {
      return sendError(reply, 400, "INVALID_ID", "Invalid bed id");
    }
    const bed = db.prepare("SELECT id FROM beds WHERE id = ?").get(bedId);
    if (!bed) return sendError(reply, 404, "NOT_FOUND", "Bed not found");

    const q = req.query as { from?: string; to?: string };
    const to = parseEpochParam(q.to, Date.now());
    const from = to === null ? null : parseEpochParam(q.from, to - 6 * 3_600_000);
    if (from === null || to === null || from > to) {
      return sendError(reply, 400, "INVALID_INPUT", "Invalid from/to query range");
    }

    const rows = db
      .prepare(
        `SELECT r.at, r.volume_ml, r.rate_ml_per_h, r.state
         FROM readings r
         JOIN infusions i ON i.id = r.infusion_id
         WHERE i.bed_id = ? AND r.at BETWEEN ? AND ?
         ORDER BY r.at DESC
         LIMIT 2000`,
      )
      .all(bedId, from, to) as Array<{
      at: number;
      volume_ml: number;
      rate_ml_per_h: number | null;
      state: string;
    }>;
    rows.reverse();

    return {
      readings: rows.map((r) => ({
        at: r.at,
        volumeMl: r.volume_ml,
        rateMlH: r.rate_ml_per_h,
        state: r.state,
      })),
    };
  });

  app.post("/api/beds/:id/layout", { preHandler: requireAuth }, async (req, reply) => {
    const bedId = Number((req.params as { id: string }).id);
    const parsed = BedLayoutSchema.safeParse(req.body);
    if (!Number.isInteger(bedId) || bedId <= 0 || !parsed.success) {
      return sendError(reply, 400, "INVALID_INPUT", "Invalid bed layout payload");
    }
    const bed = db.prepare("SELECT id FROM beds WHERE id = ?").get(bedId);
    if (!bed) return sendError(reply, 404, "NOT_FOUND", "Bed not found");
    db.prepare(
      `INSERT INTO bed_layouts (bed_id, zone, x, y) VALUES (?, ?, ?, ?)
       ON CONFLICT(bed_id) DO UPDATE SET zone = excluded.zone, x = excluded.x, y = excluded.y`,
    ).run(bedId, parsed.data.zone, parsed.data.x, parsed.data.y);
    runtime.emitBedUpdate(bedId);
    return { ok: true };
  });

  // Infusion lifecycle
  app.post("/api/beds/:id/infusions", { preHandler: requireAuth }, async (req, reply) => {
    const bedId = Number((req.params as { id: string }).id);
    const parsed = StartInfusionSchema.safeParse(req.body);
    if (!Number.isInteger(bedId) || bedId <= 0 || !parsed.success) {
      return sendError(reply, 400, "INVALID_INPUT", "Valid bed id and profileId required");
    }
    const bed = db.prepare("SELECT id, label FROM beds WHERE id = ?").get(bedId) as
      | { id: number; label: string }
      | undefined;
    if (!bed) return sendError(reply, 404, "NOT_FOUND", "Bed not found");

    const profile = db
      .prepare("SELECT id, name, nominal_ml FROM container_profiles WHERE id = ?")
      .get(parsed.data.profileId) as { id: number; name: string; nominal_ml: number } | undefined;
    if (!profile) return sendError(reply, 404, "NOT_FOUND", "Container profile not found");

    const now = Date.now();
    const expected = parsed.data.expectedMlH ?? null;
    let infusionId: number;
    db.exec("BEGIN");
    try {
      // End any previous open infusion on the bed cleanly
      db.prepare("UPDATE infusions SET ended_at = ? WHERE bed_id = ? AND ended_at IS NULL").run(
        now,
        bedId,
      );
      const res = db
        .prepare(
          "INSERT INTO infusions (bed_id, profile_id, expected_ml_per_h, started_at) VALUES (?, ?, ?, ?)",
        )
        .run(bedId, profile.id, expected, now);
      infusionId = Number(res.lastInsertRowid);

      const current = runtime.getBedSnapshot(bedId);
      const initState = current && !current.online ? "offline" : current?.state === "sensor_fault" ? "sensor_fault" : "normal";
      db.prepare(
        "INSERT INTO readings (infusion_id, at, volume_ml, rate_ml_per_h, state) VALUES (?, ?, ?, ?, ?)",
      ).run(infusionId, now, profile.nominal_ml, expected ?? 0, initState);

      appendAudit(
        db,
        req.authUser!.id,
        "infusion.start",
        `bed=${bed.label} profile=${profile.name} expectedMlH=${expected ?? "none"}`,
        now,
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    runtime.notifyInfusionStarted(bedId, profile.nominal_ml, expected);

    return reply.status(201).send({
      id: infusionId,
      bed: runtime.getBedSnapshot(bedId),
    });
  });

  app.delete("/api/infusions/:id", { preHandler: requireAuth }, async (req, reply) => {
    const infusionId = Number((req.params as { id: string }).id);
    if (!Number.isInteger(infusionId) || infusionId <= 0) {
      return sendError(reply, 400, "INVALID_ID", "Invalid infusion id");
    }
    const row = db
      .prepare(
        "SELECT i.id, i.bed_id, b.label FROM infusions i JOIN beds b ON b.id = i.bed_id WHERE i.id = ? AND i.ended_at IS NULL",
      )
      .get(infusionId) as { id: number; bed_id: number; label: string } | undefined;
    if (!row) return sendError(reply, 404, "NOT_FOUND", "Active infusion not found");

    const now = Date.now();
    db.prepare("UPDATE infusions SET ended_at = ? WHERE id = ?").run(now, infusionId);
    appendAudit(db, req.authUser!.id, "infusion.end", `bed=${row.label} infusionId=${infusionId}`, now);
    runtime.notifyInfusionEnded(row.bed_id, infusionId);
    return { ok: true };
  });

  // Alarms & Acknowledgement (hub log only — never silences bedside device alarm)
  app.get("/api/alarms", { preHandler: requireAuth }, async (req, reply) => {
    const q = req.query as { from?: string; to?: string; limit?: string };
    const to = parseEpochParam(q.to, Date.now());
    const from = to === null ? null : parseEpochParam(q.from, to - 7 * 86_400_000);
    const limit = parseLimitParam(q.limit, 200);
    if (from === null || to === null || from > to || limit === null) {
      return sendError(reply, 400, "INVALID_INPUT", "Invalid from, to, or limit query parameter");
    }

    const rows = db
      .prepare(
        `SELECT a.id FROM alarms a
         WHERE a.raised_at BETWEEN ? AND ?
         ORDER BY a.raised_at DESC
         LIMIT ?`,
      )
      .all(from, to, limit) as Array<{ id: number }>;

    const alarms = rows
      .map((r) => runtime.getAlarmById(r.id))
      .filter((a): a is AlarmRecord => a !== null);

    return { alarms, from, to };
  });

  app.post("/api/alarms/:id/ack", { preHandler: requireAuth }, async (req, reply) => {
    const alarmId = Number((req.params as { id: string }).id);
    if (!Number.isInteger(alarmId) || alarmId <= 0) {
      return sendError(reply, 400, "INVALID_ID", "Invalid alarm id");
    }
    const existing = runtime.getAlarmById(alarmId);
    if (!existing) return sendError(reply, 404, "NOT_FOUND", "Alarm not found");

    const now = Date.now();
    const res = db
      .prepare("UPDATE alarms SET acked_at = ?, acked_by = ? WHERE id = ? AND acked_at IS NULL")
      .run(now, req.authUser!.id, alarmId);
    if (Number(res.changes ?? 0) === 0) {
      return { alarm: runtime.getAlarmById(alarmId), alreadyAcked: true };
    }
    appendAudit(
      db,
      req.authUser!.id,
      "alarm.ack",
      `alarmId=${alarmId} bed=${existing.bedLabel ?? "?"} type=${existing.type} (station log only)`,
      now,
    );
    runtime.emitAlarmUpdate(alarmId);
    if (existing.bedId) runtime.emitBedUpdate(existing.bedId);

    return { alarm: runtime.getAlarmById(alarmId) };
  });

  // Analytics summary
  app.get("/api/analytics/summary", { preHandler: requireAuth }, async (req, reply) => {
    const q = req.query as { from?: string; to?: string };
    const to = parseEpochParam(q.to, Date.now());
    const from = to === null ? null : parseEpochParam(q.from, to - 24 * 3_600_000);
    if (from === null || to === null || from > to) {
      return sendError(reply, 400, "INVALID_INPUT", "Invalid from/to query range");
    }
    const days = Math.max(1 / 24, (to - from) / 86_400_000);

    const rows = db
      .prepare(
        `SELECT a.type, a.raised_at, a.cleared_at, a.acked_at, COALESCE(b.label, d.serial) AS bed_label
         FROM alarms a
         JOIN devices d ON d.id = a.device_id
         LEFT JOIN beds b ON b.device_id = d.id
         WHERE a.raised_at BETWEEN ? AND ?`,
      )
      .all(from, to) as Array<{
      type: AlarmRecord["type"];
      raised_at: number;
      cleared_at: number | null;
      acked_at: number | null;
      bed_label: string;
    }>;

    const bedCount = Math.max(
      1,
      (db.prepare("SELECT COUNT(*) AS c FROM beds").get() as { c: number }).c,
    );
    const byType: Record<string, number> = {};
    const heat = new Map<string, { hour: number; bedLabel: string; count: number }>();
    let ackSumMs = 0;
    let ackCount = 0;
    let activeAlarms = 0;
    let unackedAlarms = 0;
    let disturbedCount = 0;

    for (const r of rows) {
      byType[r.type] = (byType[r.type] ?? 0) + 1;
      if (r.type === "disturbed") disturbedCount += 1;
      if (r.cleared_at === null) activeAlarms += 1;
      if (r.acked_at === null) unackedAlarms += 1;
      else {
        ackSumMs += Math.max(0, r.acked_at - r.raised_at);
        ackCount += 1;
      }
      const hour = new Date(r.raised_at).getUTCHours();
      const key = `${hour}|${r.bed_label}`;
      const cell = heat.get(key) ?? { hour, bedLabel: r.bed_label, count: 0 };
      cell.count += 1;
      heat.set(key, cell);
    }

    return {
      from,
      to,
      totalAlarms: rows.length,
      activeAlarms,
      unackedAlarms,
      meanTimeToAckSec: ackCount > 0 ? Math.round(ackSumMs / ackCount / 1000) : null,
      alarmsPerBedPerDay: Math.round((rows.length / bedCount / days) * 100) / 100,
      disturbedCount,
      byType,
      hourlyHeatmap: Array.from(heat.values()),
    };
  });

  // Server-Sent Events live stream
  app.get("/api/events", { preHandler: requireAuth }, async (req, reply) => {
    reply.hijack();
    const headers: Record<string, string> = {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    };
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Credentials"] = "true";
      headers["Vary"] = "Origin";
    }
    reply.raw.writeHead(200, headers);

    let closed = false;
    let unsubscribe = () => {};
    let sessionTimer: ReturnType<typeof setInterval> | undefined;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (sessionTimer) clearInterval(sessionTimer);
      unsubscribe();
      sseClosers.delete(closeStream);
    };
    const closeStream = () => {
      cleanup();
      if (!reply.raw.writableEnded && !reply.raw.destroyed) reply.raw.end();
    };
    sseClosers.add(closeStream);

    const writeEvent = (payload: unknown) => {
      if (closed || reply.raw.destroyed || reply.raw.writableEnded) return cleanup();
      try {
        reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
      } catch {
        closeStream();
      }
    };

    writeEvent({ type: "heartbeat", at: Date.now() });
    unsubscribe = runtime.subscribe((event) => writeEvent(event));
    sessionTimer = setInterval(() => {
      if (!resolveSession(req)) closeStream();
    }, 15_000);

    req.raw.on("close", cleanup);
    reply.raw.on("close", cleanup);
    reply.raw.on("error", cleanup);
  });

  // Admin: Devices, Beds, Profiles, Users, Audit
  app.get("/api/admin/devices", { preHandler: requireAdmin }, async () => {
    const rows = db
      .prepare(
        `SELECT d.id, d.serial, d.mqtt_username, d.firmware_version, d.calibration_factor,
                d.calibrated_at, d.last_seen_at, b.id AS bed_id, b.label AS bed_label
         FROM devices d
         LEFT JOIN beds b ON b.device_id = d.id
         ORDER BY d.serial ASC`,
      )
      .all() as Array<Record<string, unknown>>;
    return {
      devices: rows.map((d) => ({
        id: d.id,
        serial: d.serial,
        mqttUsername: d.mqtt_username,
        firmwareVersion: d.firmware_version,
        calibrationFactor: d.calibration_factor,
        calibratedAt: d.calibrated_at,
        lastSeenAt: d.last_seen_at,
        bedId: d.bed_id ?? null,
        bedLabel: d.bed_label ?? null,
      })),
    };
  });

  app.post("/api/admin/devices", { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = CreateDeviceSchema.safeParse(req.body);
    if (!parsed.success) return sendError(reply, 400, "INVALID_INPUT", "Invalid device payload");
    try {
      const res = db
        .prepare(
          `INSERT INTO devices (serial, mqtt_username, firmware_version, calibration_factor, calibrated_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(
          parsed.data.serial,
          parsed.data.mqttUsername,
          parsed.data.firmwareVersion,
          parsed.data.calibrationFactor,
          Date.now(),
        );
      appendAudit(db, req.authUser!.id, "device.create", `serial=${parsed.data.serial}`);
      return reply.status(201).send({ id: Number(res.lastInsertRowid) });
    } catch (err) {
      if (isSqliteConstraint(err, "UNIQUE")) {
        return sendError(reply, 409, "CONFLICT", "Device serial already exists");
      }
      throw err;
    }
  });

  app.post("/api/admin/devices/:id/calibrate", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const parsed = UpdateDeviceCalibrationSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      return sendError(reply, 400, "INVALID_INPUT", "Valid calibrationFactor required");
    }
    const dev = db.prepare("SELECT id, serial FROM devices WHERE id = ?").get(id) as
      | { id: number; serial: string }
      | undefined;
    if (!dev) return sendError(reply, 404, "NOT_FOUND", "Device not found");
    const now = Date.now();
    db.prepare("UPDATE devices SET calibration_factor = ?, calibrated_at = ? WHERE id = ?").run(
      parsed.data.calibrationFactor,
      now,
      id,
    );
    appendAudit(
      db,
      req.authUser!.id,
      "device.calibrate",
      `serial=${dev.serial} factor=${parsed.data.calibrationFactor}`,
      now,
    );
    return { ok: true, calibratedAt: now };
  });

  app.get("/api/admin/beds", { preHandler: requireAdmin }, async () => ({
    beds: runtime.getAllBedSnapshots(),
  }));

  app.post("/api/admin/beds", { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = CreateBedSchema.safeParse(req.body);
    if (!parsed.success) return sendError(reply, 400, "INVALID_INPUT", "Invalid bed payload");
    let id: number;
    db.exec("BEGIN");
    try {
      const res = db
        .prepare("INSERT INTO beds (label, device_id) VALUES (?, ?)")
        .run(parsed.data.label, parsed.data.deviceId ?? null);
      id = Number(res.lastInsertRowid);
      db.prepare("INSERT INTO bed_layouts (bed_id, zone, x, y) VALUES (?, ?, 50, 50)").run(
        id,
        parsed.data.zone,
      );
      appendAudit(db, req.authUser!.id, "bed.create", `label=${parsed.data.label}`);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      if (isSqliteConstraint(err, "FOREIGN KEY")) {
        return sendError(reply, 400, "INVALID_REFERENCE", "Referenced device does not exist");
      }
      if (isSqliteConstraint(err, "UNIQUE")) {
        return sendError(reply, 409, "CONFLICT", "Bed label or device assignment already exists");
      }
      throw err;
    }
    runtime.emitBedUpdate(id);
    return reply.status(201).send({ id });
  });

  app.patch("/api/admin/beds/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const parsed = UpdateBedSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      return sendError(reply, 400, "INVALID_INPUT", "Invalid bed update");
    }
    const existing = db.prepare("SELECT id FROM beds WHERE id = ?").get(id);
    if (!existing) return sendError(reply, 404, "NOT_FOUND", "Bed not found");

    db.exec("BEGIN");
    try {
      if (parsed.data.label !== undefined) {
        db.prepare("UPDATE beds SET label = ? WHERE id = ?").run(parsed.data.label, id);
      }
      if (parsed.data.deviceId !== undefined) {
        db.prepare("UPDATE beds SET device_id = ? WHERE id = ?").run(parsed.data.deviceId, id);
      }
      if (parsed.data.zone !== undefined) {
        db.prepare(
          `INSERT INTO bed_layouts (bed_id, zone, x, y) VALUES (?, ?, 50, 50)
           ON CONFLICT(bed_id) DO UPDATE SET zone = excluded.zone`,
        ).run(id, parsed.data.zone);
      }
      appendAudit(db, req.authUser!.id, "bed.update", `bedId=${id}`);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      if (isSqliteConstraint(err, "FOREIGN KEY")) {
        return sendError(reply, 400, "INVALID_REFERENCE", "Referenced device does not exist");
      }
      if (isSqliteConstraint(err, "UNIQUE")) {
        return sendError(reply, 409, "CONFLICT", "Bed label or device assignment already exists");
      }
      throw err;
    }
    runtime.emitBedUpdate(id);
    return { bed: runtime.getBedSnapshot(id) };
  });

  app.get("/api/admin/profiles", { preHandler: requireAdmin }, async () => {
    const rows = db
      .prepare("SELECT id, name, nominal_ml, empty_grams, density_g_per_ml FROM container_profiles ORDER BY id ASC")
      .all() as Array<Record<string, unknown>>;
    return {
      profiles: rows.map((p) => ({
        id: p.id,
        name: p.name,
        nominalMl: p.nominal_ml,
        emptyGrams: p.empty_grams,
        densityGPerMl: p.density_g_per_ml,
      })),
    };
  });

  app.post("/api/admin/profiles", { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = CreateContainerProfileSchema.safeParse(req.body);
    if (!parsed.success) return sendError(reply, 400, "INVALID_INPUT", "Invalid profile payload");
    try {
      const res = db
        .prepare(
          "INSERT INTO container_profiles (name, nominal_ml, empty_grams, density_g_per_ml) VALUES (?, ?, ?, ?)",
        )
        .run(
          parsed.data.name,
          parsed.data.nominalMl,
          parsed.data.emptyGrams,
          parsed.data.densityGPerMl,
        );
      appendAudit(db, req.authUser!.id, "profile.create", `name=${parsed.data.name}`);
      return reply.status(201).send({ id: Number(res.lastInsertRowid) });
    } catch (err) {
      if (isSqliteConstraint(err, "UNIQUE")) {
        return sendError(reply, 409, "CONFLICT", "Profile name already exists");
      }
      throw err;
    }
  });

  app.get("/api/admin/users", { preHandler: requireAdmin }, async () => {
    const rows = db
      .prepare("SELECT id, username, role, disabled_at FROM users ORDER BY id ASC")
      .all() as Array<{ id: number; username: string; role: UserRole; disabled_at: number | null }>;
    return {
      users: rows.map((u) => ({
        id: u.id,
        username: u.username,
        role: u.role,
        disabledAt: u.disabled_at,
      })),
    };
  });

  app.post("/api/admin/users", { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = CreateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(reply, 400, "INVALID_INPUT", "Username, role, and 8+ char password required");
    }
    try {
      const res = db
        .prepare("INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)")
        .run(parsed.data.username, hashPassword(parsed.data.password), parsed.data.role);
      appendAudit(db, req.authUser!.id, "user.create", `username=${parsed.data.username} role=${parsed.data.role}`);
      return reply.status(201).send({ id: Number(res.lastInsertRowid) });
    } catch (err) {
      if (isSqliteConstraint(err, "UNIQUE")) {
        return sendError(reply, 409, "CONFLICT", "Username already exists");
      }
      throw err;
    }
  });

  app.get("/api/admin/audit", { preHandler: requireAdmin }, async (req, reply) => {
    const q = req.query as { limit?: string };
    const limit = parseLimitParam(q.limit, 150);
    if (limit === null) {
      return sendError(reply, 400, "INVALID_INPUT", "Invalid limit query parameter");
    }
    const rows = db
      .prepare(
        `SELECT l.id, l.at, l.user_id, u.username, l.action, l.detail
         FROM audit_log l
         LEFT JOIN users u ON u.id = l.user_id
         ORDER BY l.at DESC, l.id DESC
         LIMIT ?`,
      )
      .all(limit) as Array<Record<string, unknown>>;
    return {
      entries: rows.map((r) => ({
        id: r.id,
        at: r.at,
        userId: r.user_id ?? null,
        username: r.username ?? null,
        action: r.action,
        detail: r.detail,
      })),
    };
  });

  // Dev/Demo simulator routes (only mounted when SIMULATOR_ENABLED=true)
  if (cfg.simulatorEnabled) {
    app.get("/api/sim/status", { preHandler: requireAuth }, async () => ({
      enabled: true,
      speed: runtime.getSimSpeed(),
      ingestMode: cfg.ingestMode,
    }));

    app.post("/api/sim/action", { preHandler: requireAuth }, async (req, reply) => {
      const parsed = SimActionSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(reply, 400, "INVALID_SIM_ACTION", "Invalid simulator action payload");
      }
      const res = runtime.applySimAction(parsed.data);
      return { ...res, speed: runtime.getSimSpeed() };
    });
  }

  // Serve built dashboard static files when present (single-process ward deployment)
  const staticRoot = resolve(process.cwd(), cfg.dashboardDist);
  if (existsSync(staticRoot)) {
    await app.register(fastifyStatic, { root: staticRoot, prefix: "/" });
    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith("/api/")) {
        return sendError(reply, 404, "NOT_FOUND", "API endpoint not found");
      }
      return reply.sendFile("index.html");
    });
  } else {
    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith("/api/")) {
        return sendError(reply, 404, "NOT_FOUND", "API endpoint not found");
      }
      return sendError(reply, 404, "NOT_FOUND", "Route not found");
    });
  }

  // Keep unused import check satisfied
  void alarmSeverity;

  return { app, runtime };
}
