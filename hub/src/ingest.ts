// Everything that arrives from a device is validated here before it touches the database.
import type { DatabaseSync } from 'node:sqlite';
import { EventEmitter } from 'node:events';
import { z } from 'zod';

export const ALARM_TYPES = ['nearly_empty', 'critical_empty', 'no_flow', 'fast_flow', 'sensor_fault',
  'low_battery', 'disturbed'] as const;
export const OFFLINE_AFTER_MS = 15_000;

const State = z.object({
  v: z.literal(1), at: z.number().int().nonnegative(), volumeMl: z.number().min(0).max(6000),
  rateMlH: z.number().min(0).max(5000).nullable(), minutesLeft: z.number().min(0).nullable(),
  state: z.enum(['idle', 'monitoring', 'alarm']), battery: z.number().int().min(0).max(100),
});
const AlarmMsg = z.object({
  v: z.literal(1), seq: z.number().int().positive(), type: z.enum(ALARM_TYPES),
  at: z.number().int().nonnegative(), active: z.boolean(),
});
const Status = z.object({ online: z.boolean() });

export type Live = z.infer<typeof State> & { receivedAt: number };

export class Ingest {
  readonly events = new EventEmitter();
  readonly live = new Map<string, Live>();
  private lastStored = new Map<string, number>();
  private db: DatabaseSync;
  private now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
    this.events.setMaxListeners(100);
  }

  /** Returns false when the message was rejected. */
  handle(topic: string, payload: string): boolean {
    const match = /^ds\/([A-Za-z0-9-]{1,32})\/(state|alarm|status)$/.exec(topic);
    if (!match) return false;
    const [, serial, kind] = match;
    let body: unknown;
    try { body = JSON.parse(payload); } catch { return false; }
    // Only devices an admin registered are accepted.
    const device = this.db.prepare('SELECT id FROM devices WHERE serial = ?').get(serial) as { id: number } | undefined;
    if (!device) return false;
    const now = this.now();

    if (kind === 'status') {
      const parsed = Status.safeParse(body);
      if (!parsed.success) return false;
      if (!parsed.data.online) this.live.delete(serial);
    } else if (kind === 'state') {
      const parsed = State.safeParse(body);
      if (!parsed.success) return false;
      this.live.set(serial, { ...parsed.data, receivedAt: now });
      this.db.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(now, device.id);
      const infusion = this.openInfusion(device.id);
      if (infusion && now - (this.lastStored.get(serial) ?? 0) >= 60_000) {
        this.db.prepare('INSERT INTO readings VALUES (?, ?, ?, ?, ?)')
          .run(infusion, now, parsed.data.volumeMl, parsed.data.rateMlH, parsed.data.state);
        this.lastStored.set(serial, now);
      }
    } else {
      const parsed = AlarmMsg.safeParse(body);
      if (!parsed.success) return false;
      const { seq, type, at, active } = parsed.data;
      const when = at || now;
      if (active) {
        this.db.prepare(`INSERT OR IGNORE INTO alarms (device_id, infusion_id, seq, type, raised_at)
          VALUES (?, ?, ?, ?, ?)`).run(device.id, this.openInfusion(device.id), seq, type, when);
      } else {
        this.db.prepare('UPDATE alarms SET cleared_at = ? WHERE device_id = ? AND type = ? AND cleared_at IS NULL')
          .run(when, device.id, type);
      }
    }
    this.events.emit('change');
    return true;
  }

  private openInfusion(deviceId: number): number | null {
    const row = this.db.prepare(`SELECT i.id FROM infusions i JOIN beds b ON b.id = i.bed_id
      WHERE b.device_id = ? AND i.ended_at IS NULL`).get(deviceId) as { id: number } | undefined;
    return row?.id ?? null;
  }

  isOnline(serial: string): boolean {
    const live = this.live.get(serial);
    return !!live && this.now() - live.receivedAt < OFFLINE_AFTER_MS;
  }

  /** Delete readings older than 30 days. */
  prune() {
    this.db.prepare('DELETE FROM readings WHERE at < ?').run(this.now() - 30 * 86_400_000);
  }
}
