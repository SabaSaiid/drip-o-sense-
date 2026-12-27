import type { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { z, ZodError } from 'zod';
import { addUser, checkPassword, hashPassword } from './db.ts';
import { Ingest, OFFLINE_AFTER_MS } from './ingest.ts';

type User = { id: number; username: string; role: 'nurse' | 'admin' };
type Publish = (serial: string, config: object | null) => void;

const SESSION_MS = 12 * 3600_000;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const Id = z.coerce.number().int().positive();
const BodyId = z.number().int().positive();

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function buildApp(db: DatabaseSync, ingest: Ingest, publish: Publish = () => {}, secureCookie = false) {
  const app = Fastify({ bodyLimit: 16_384 });
  app.register(cookie);
  const dist = fileURLToPath(new URL('../../dashboard/dist', import.meta.url));
  if (existsSync(dist)) app.register(fastifyStatic, { root: dist });

  app.setErrorHandler((error: any, _req, reply) => {
    const status = error instanceof HttpError ? error.status : error instanceof ZodError ? 400
      : /UNIQUE|FOREIGN KEY/.test(error.message) ? 409 : /CHECK constraint/.test(error.message) ? 400 : (error.statusCode ?? 500);
    const code = error instanceof HttpError ? error.code : status === 400 ? 'invalid' : status === 409 ? 'conflict' : 'error';
    if (status >= 500) console.error('hub error:', error);
    reply.status(status).send({ error: { code, message: status === 500 ? 'internal error' : error.message } });
  });

  const audit = (user: number | null, action: string, detail = '') =>
    db.prepare('INSERT INTO audit_log (at, user_id, action, detail) VALUES (?, ?, ?, ?)')
      .run(Date.now(), user, action, detail);

  function auth(req: FastifyRequest, role?: 'admin'): User {
    const token = req.cookies.ds_session;
    const user = token && db.prepare(`SELECT u.id, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled_at IS NULL`).get(sha(token), Date.now()) as User | undefined;
    if (!user) throw new HttpError(401, 'unauthenticated', 'log in first');
    if (role && user.role !== role) throw new HttpError(403, 'forbidden', 'admin only');
    return user;
  }

  // Lockout: five failures for an (ip, username) pair blocks it for 15 minutes.
  const failures = new Map<string, { count: number; until: number }>();
  const dummy = hashPassword('not-a-real-password');
  const pruneFailures = (now: number) => {
    for (const [k, v] of failures) if (v.until <= now) failures.delete(k);
    while (failures.size >= 10_000) {
      const oldest = failures.keys().next().value;
      if (oldest === undefined) break;
      failures.delete(oldest);
    }
  };

  app.post('/api/login', (req, reply: FastifyReply) => {
    const { username, password } = z.object({ username: z.string().max(64), password: z.string().max(128) }).parse(req.body);
    const now = Date.now();
    const key = `${req.ip}:${username}`;
    const seen = failures.get(key);
    if (seen && seen.count >= 5 && seen.until > now) throw new HttpError(403, 'locked', 'too many attempts, try later');
    const row = db.prepare('SELECT id, password_hash, role FROM users WHERE username = ? AND disabled_at IS NULL')
      .get(username) as { id: number; password_hash: string; role: string } | undefined;
    // Hash even for unknown names so timing does not reveal which users exist.
    if (!checkPassword(password, row?.password_hash ?? dummy) || !row) {
      const count = seen && seen.until > now ? seen.count + 1 : 1;
      failures.delete(key);
      if (failures.size >= 10_000) pruneFailures(now);
      failures.set(key, { count, until: now + 15 * 60_000 });
      audit(null, 'login_failed', row ? username : 'unknown');
      throw new HttpError(401, 'bad_credentials', 'wrong name or password');
    }
    failures.delete(key);
    const token = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(sha(token), row.id, now + SESSION_MS);
    reply.setCookie('ds_session', token, { httpOnly: true, sameSite: 'strict', path: '/', secure: secureCookie, maxAge: SESSION_MS / 1000 });
    audit(row.id, 'login');
    return { username, role: row.role };
  });

  app.post('/api/logout', (req, reply) => {
    const user = auth(req);
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(req.cookies.ds_session!));
    reply.clearCookie('ds_session', { httpOnly: true, sameSite: 'strict', path: '/', secure: secureCookie });
    audit(user.id, 'logout');
    return { ok: true };
  });

  function beds() {
    const rows = db.prepare(`SELECT b.id, b.label, d.serial, d.id AS deviceId, i.id AS infusionId,
        i.expected_ml_per_h AS expectedMlH, p.name AS profile, p.nominal_ml AS nominalMl
      FROM beds b LEFT JOIN devices d ON d.id = b.device_id
      LEFT JOIN infusions i ON i.bed_id = b.id AND i.ended_at IS NULL
      LEFT JOIN container_profiles p ON p.id = i.profile_id ORDER BY b.label`).all() as any[];
    const open = db.prepare(`SELECT id, type, raised_at AS raisedAt, acked_at AS ackedAt FROM alarms
      WHERE device_id = ? AND cleared_at IS NULL ORDER BY raised_at`);
    return rows.map(({ deviceId, ...bed }) => {
      const online = !!bed.serial && ingest.isOnline(bed.serial);
      return { ...bed, online, live: online ? ingest.live.get(bed.serial) : null, alarms: deviceId ? open.all(deviceId) : [] };
    });
  }

  app.get('/api/beds', (req) => (auth(req), beds()));
  app.get('/api/profiles', (req) => (auth(req), db.prepare('SELECT * FROM container_profiles').all()));

  app.get('/api/events', (req, reply) => {
    auth(req);
    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    });
    let last = '';
    let cleaned = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (timer) clearInterval(timer);
      if (ping) clearInterval(ping);
      ingest.events.off('change', send);
    };
    const send = () => {
      if (cleaned || reply.raw.destroyed || reply.raw.writableEnded) return cleanup();
      try {
        auth(req);
      } catch (err) {
        if (err instanceof HttpError) {
          cleanup();
          reply.raw.end();
        }
        return;
      }
      try {
        const next = JSON.stringify(beds());
        if (next !== last) reply.raw.write(`data: ${(last = next)}\n\n`);
      } catch {
        cleanup();
        if (!reply.raw.writableEnded) reply.raw.end();
      }
    };
    req.raw.on('close', cleanup);
    reply.raw.on('close', cleanup);
    reply.raw.on('error', cleanup);
    send();
    if (cleaned) return;
    // The timer catches devices that have gone quiet.
    timer = setInterval(send, Math.min(2000, OFFLINE_AFTER_MS));
    ping = setInterval(() => {
      if (!cleaned && !reply.raw.destroyed && !reply.raw.writableEnded) reply.raw.write(': ping\n\n');
    }, 15_000);
    ingest.events.on('change', send);
  });

  app.post('/api/beds/:id/infusions', (req) => {
    const user = auth(req);
    const bedId = Id.parse((req.params as any).id);
    const body = z.object({ profileId: BodyId, expectedMlH: z.number().min(1).max(1000).nullable().default(null),
      lowMl: z.number().min(20).max(500).default(50) }).parse(req.body);
    const bed = db.prepare('SELECT d.serial FROM beds b LEFT JOIN devices d ON d.id = b.device_id WHERE b.id = ?')
      .get(bedId) as { serial: string | null } | undefined;
    if (!bed) throw new HttpError(404, 'not_found', 'no such bed');
    const profile = db.prepare('SELECT id, nominal_ml AS nominalMl FROM container_profiles WHERE id = ?')
      .get(body.profileId) as { id: number; nominalMl: number } | undefined;
    if (!profile) throw new HttpError(404, 'not_found', 'no such container profile');
    if (body.lowMl >= profile.nominalMl) {
      throw new HttpError(400, 'invalid', 'lowMl must be below the container nominal volume');
    }
    const { lastInsertRowid } = db.prepare(`INSERT INTO infusions (bed_id, profile_id, expected_ml_per_h, started_at)
      VALUES (?, ?, ?, ?)`).run(bedId, body.profileId, body.expectedMlH, Date.now());
    if (bed.serial) publish(bed.serial, { v: 1, profile: body.profileId - 1, expectedMlH: body.expectedMlH ?? 0, lowMl: body.lowMl });
    audit(user.id, 'infusion_start', `bed ${bedId}`);
    ingest.events.emit('change');
    return { id: Number(lastInsertRowid) };
  });

  app.delete('/api/infusions/:id', (req) => {
    const user = auth(req);
    const id = Id.parse((req.params as any).id);
    const row = db.prepare(`SELECT d.serial FROM infusions i JOIN beds b ON b.id = i.bed_id
      LEFT JOIN devices d ON d.id = b.device_id WHERE i.id = ? AND i.ended_at IS NULL`).get(id) as { serial: string | null } | undefined;
    if (!row) throw new HttpError(404, 'not_found', 'no open infusion');
    db.prepare('UPDATE infusions SET ended_at = ? WHERE id = ? AND ended_at IS NULL').run(Date.now(), id);
    if (row.serial) publish(row.serial, null);
    audit(user.id, 'infusion_end', `infusion ${id}`);
    ingest.events.emit('change');
    return { ok: true };
  });

  // Acknowledging records who saw it. It does not silence the device.
  app.post('/api/alarms/:id/ack', (req) => {
    const user = auth(req);
    const id = Id.parse((req.params as any).id);
    const done = db.prepare('UPDATE alarms SET acked_at = ?, acked_by = ? WHERE id = ? AND acked_at IS NULL')
      .run(Date.now(), user.id, id);
    if (!done.changes) throw new HttpError(404, 'not_found', 'no unacknowledged alarm');
    audit(user.id, 'alarm_ack', `alarm ${id}`);
    ingest.events.emit('change');
    return { ok: true };
  });

  app.get('/api/alarms', (req) => {
    auth(req);
    const q = z.object({ from: z.coerce.number().finite().default(0), to: z.coerce.number().finite().default(Number.MAX_SAFE_INTEGER) }).parse(req.query);
    return db.prepare(`SELECT a.id, a.type, a.raised_at AS raisedAt, a.cleared_at AS clearedAt, a.acked_at AS ackedAt,
        u.username AS ackedBy, d.serial, COALESCE(bi.label, bd.label) AS bed
      FROM alarms a
      JOIN devices d ON d.id = a.device_id
      LEFT JOIN infusions i ON i.id = a.infusion_id
      LEFT JOIN beds bi ON bi.id = i.bed_id
      LEFT JOIN beds bd ON bd.device_id = d.id
      LEFT JOIN users u ON u.id = a.acked_by
      WHERE a.raised_at BETWEEN ? AND ? ORDER BY a.raised_at DESC LIMIT 500`).all(q.from, q.to);
  });

  app.post('/api/admin/devices', (req) => {
    const user = auth(req, 'admin');
    const { serial } = z.object({ serial: z.string().regex(/^[A-Za-z0-9-]{1,32}$/) }).parse(req.body);
    const r = db.prepare('INSERT INTO devices (serial, mqtt_username) VALUES (?, ?)').run(serial, serial);
    audit(user.id, 'device_add', serial);
    return { id: Number(r.lastInsertRowid) };
  });

  app.post('/api/admin/beds', (req) => {
    const user = auth(req, 'admin');
    // Bed labels only: never patient names.
    const body = z.object({ label: z.string().regex(/^[A-Za-z]{0,4}-?\d{1,4}$/, 'use a bed number, not a name'),
      deviceId: BodyId.nullable().default(null) }).parse(req.body);
    const r = db.prepare('INSERT INTO beds (label, device_id) VALUES (?, ?)').run(body.label, body.deviceId);
    audit(user.id, 'bed_add', body.label);
    ingest.events.emit('change');
    return { id: Number(r.lastInsertRowid) };
  });

  app.post('/api/admin/users', (req) => {
    const user = auth(req, 'admin');
    const body = z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(10).max(128),
      role: z.enum(['nurse', 'admin']) }).parse(req.body);
    addUser(db, body.username, body.password, body.role);
    audit(user.id, 'user_add', body.username);
    return { ok: true };
  });

  return app;
}
