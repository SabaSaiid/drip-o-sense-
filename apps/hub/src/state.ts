import type { DatabaseSync } from "node:sqlite";
import {
  MqttAlarmPayloadSchema,
  MqttStatePayloadSchema,
  MqttStatusPayloadSchema,
  alarmSeverity,
  type AlarmRecord,
  type BedSnapshot,
  type DeviceState,
  type MqttAlarmPayload,
  type MqttStatePayload,
  type SimAction,
  type SseEvent,
} from "@drip-sense/contracts";
import { DEFAULT_WARD_PRESETS, SimulatedDripDevice } from "@drip-sense/sim-core";
import mqtt, { type MqttClient } from "mqtt";
import type { HubConfig } from "./config.js";
import { purgeOldReadings } from "./db.js";

interface LiveDeviceState {
  online: boolean;
  battery: number | null;
  state: DeviceState;
  volumeMl: number | null;
  rateMlH: number | null;
  minutesLeft: number | null;
  lastReadingAt: number | null;
  simulated: boolean;
}

export class WardRuntime {
  private live = new Map<string, LiveDeviceState>();
  private simDevices = new Map<string, SimulatedDripDevice>();
  private lastSavedReadingAt = new Map<number, number>();
  private listeners = new Set<(event: SseEvent) => void>();
  private simTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private retentionTimer: NodeJS.Timeout | null = null;
  private mqttClient: MqttClient | null = null;
  private speed: number;
  private startedAt = Date.now();
  public ingestMessages = 0;

  constructor(
    private readonly db: DatabaseSync,
    private readonly cfg: HubConfig,
  ) {
    this.speed = cfg.simulatorSpeed;
    if (cfg.simulatorEnabled && cfg.ingestMode !== "mqtt") {
      this.initSimulator();
    }
  }

  private initSimulator(): void {
    const now = Date.now();
    const beds = this.db
      .prepare(
        `SELECT b.id, b.label, d.id AS device_id, d.serial, i.id AS infusion_id, i.expected_ml_per_h, p.nominal_ml,
                COALESCE((SELECT MAX(seq) FROM alarms WHERE device_id = d.id), 0) AS max_seq
         FROM beds b
         JOIN devices d ON d.id = b.device_id
         LEFT JOIN infusions i ON i.bed_id = b.id AND i.ended_at IS NULL
         LEFT JOIN container_profiles p ON p.id = i.profile_id
         ORDER BY b.id ASC`,
      )
      .all() as Array<{
      id: number;
      label: string;
      device_id: number;
      serial: string;
      infusion_id: number | null;
      expected_ml_per_h: number | null;
      nominal_ml: number | null;
      max_seq: number;
    }>;

    beds.forEach((b, idx) => {
      const preset = DEFAULT_WARD_PRESETS.find((p) => p.serial === b.serial);
      const dev = new SimulatedDripDevice(
        {
          serial: b.serial,
          bedLabel: b.label,
          nominalMl: b.nominal_ml ?? preset?.nominalMl ?? 500,
          expectedMlH: b.expected_ml_per_h ?? preset?.expectedMlH ?? 80,
          initialVolumeMl: preset?.initialVolumeMl ?? b.nominal_ml ?? 400,
          actualRateMlH: preset?.actualRateMlH ?? b.expected_ml_per_h ?? 80,
          battery: preset?.battery ?? 85,
          online: preset?.online ?? true,
          activeInfusion: b.infusion_id !== null,
          initialSeq: b.max_seq,
        },
        now,
        1000 + idx * 17,
      );
      this.simDevices.set(b.serial, dev);
      this.live.set(b.serial, {
        online: dev.online,
        battery: Math.round(dev.battery),
        state: dev.online ? (b.infusion_id ? "normal" : "idle") : "offline",
        volumeMl: b.infusion_id ? dev.volumeMl : null,
        rateMlH: b.infusion_id ? dev.actualRateMlH : null,
        minutesLeft: null,
        lastReadingAt: dev.online ? now : now - 180_000,
        simulated: true,
      });
    });

    // Run one immediate tick so initial alarms (e.g. B-01 low, B-03 no flow, B-06 crit) populate right away
    this.tickSimulator(1000);
  }

  start(): void {
    if (this.simDevices.size > 0 && !this.simTimer) {
      this.simTimer = setInterval(() => this.tickSimulator(2000), 2000);
    }

    if (
      (this.cfg.ingestMode === "mqtt" || this.cfg.ingestMode === "hybrid") &&
      this.cfg.mqttUrl
    ) {
      this.connectMqtt();
    }

    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        this.emit({ type: "heartbeat", at: Date.now() });
      }, 15_000);
    }

    if (!this.retentionTimer) {
      const runRetention = () => {
        purgeOldReadings(this.db);
        this.db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
      };
      runRetention();
      this.retentionTimer = setInterval(runRetention, 3_600_000);
      this.retentionTimer.unref();
    }
  }

  stop(): void {
    if (this.simTimer) clearInterval(this.simTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.retentionTimer) clearInterval(this.retentionTimer);
    this.simTimer = null;
    this.heartbeatTimer = null;
    this.retentionTimer = null;
    if (this.mqttClient) {
      this.mqttClient.end(true);
      this.mqttClient = null;
    }
  }

  private connectMqtt(): void {
    this.mqttClient = mqtt.connect(this.cfg.mqttUrl, {
      username: this.cfg.mqttUsername || undefined,
      password: this.cfg.mqttPassword || undefined,
      reconnectPeriod: 3000,
    });
    this.mqttClient.on("error", (err) => {
      console.error("MQTT client error:", err.message);
    });
    this.mqttClient.on("connect", () => {
      this.mqttClient?.subscribe(["ds/+/state", "ds/+/alarm", "ds/+/status"], (err) => {
        if (err) console.error("MQTT subscribe error:", err.message);
      });
    });
    this.mqttClient.on("message", (topic, buf) => {
      if (buf.length > 4096) return;
      const parts = topic.split("/");
      if (parts.length !== 3 || parts[0] !== "ds") return;
      const serial = parts[1];
      const kind = parts[2];
      if (!serial) return;
      try {
        const parsed: unknown = JSON.parse(buf.toString("utf8"));
        if (kind === "state") {
          const valid = MqttStatePayloadSchema.safeParse(parsed);
          if (valid.success) this.handleStateMessage(serial, valid.data, false);
        } else if (kind === "alarm") {
          const valid = MqttAlarmPayloadSchema.safeParse(parsed);
          if (valid.success) this.handleAlarmMessage(serial, valid.data);
        } else if (kind === "status") {
          const valid = MqttStatusPayloadSchema.safeParse(parsed);
          if (valid.success) this.handleStatusMessage(serial, valid.data.online, false);
        }
      } catch (err) {
        console.error("MQTT message handling error:", err instanceof Error ? err.message : err);
      }
    });
  }

  subscribe(fn: (event: SseEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(event: SseEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  getSimSpeed(): number {
    return this.speed;
  }

  getClientCount(): number {
    return this.listeners.size;
  }

  getUptimeSec(): number {
    return Math.round((Date.now() - this.startedAt) / 1000);
  }

  notifyInfusionStarted(bedId: number, nominalMl: number, expectedMlH: number | null): void {
    const dev = this.db
      .prepare(
        "SELECT d.serial FROM beds b JOIN devices d ON d.id = b.device_id WHERE b.id = ?",
      )
      .get(bedId) as { serial: string } | undefined;
    if (dev) {
      this.simDevices.get(dev.serial)?.startInfusion(nominalMl, expectedMlH);
      if (this.mqttClient?.connected) {
        this.mqttClient.publish(
          `ds/${dev.serial}/config`,
          JSON.stringify({ v: 1, profile: `${nominalMl}mL`, expectedMlH, lowMl: 50 }),
          { qos: 1 },
        );
      }
    }
    const snap = this.getBedSnapshot(bedId);
    if (snap) this.emit({ type: "bed.updated", bed: snap });
  }

  notifyInfusionEnded(bedId: number, infusionId?: number): void {
    if (infusionId !== undefined) this.lastSavedReadingAt.delete(infusionId);
    const dev = this.db
      .prepare(
        "SELECT d.serial FROM beds b JOIN devices d ON d.id = b.device_id WHERE b.id = ?",
      )
      .get(bedId) as { serial: string } | undefined;
    if (dev) {
      this.simDevices.get(dev.serial)?.endInfusion();
    }
    const snap = this.getBedSnapshot(bedId);
    if (snap) this.emit({ type: "bed.updated", bed: snap });
  }

  emitBedUpdate(bedId: number): void {
    const snap = this.getBedSnapshot(bedId);
    if (snap) this.emit({ type: "bed.updated", bed: snap });
  }

  emitAlarmUpdate(alarmId: number): void {
    const alarm = this.getAlarmById(alarmId);
    if (alarm) this.emit({ type: "alarm.updated", alarm });
  }

  applySimAction(action: SimAction): { ok: true; speed?: number } {
    if (action.action === "set_speed") {
      this.speed = action.speed;
      this.emit({ type: "sim.speed", speed: this.speed, enabled: true });
      return { ok: true, speed: this.speed };
    }
    const row = this.db
      .prepare("SELECT d.serial FROM beds b JOIN devices d ON d.id = b.device_id WHERE b.id = ?")
      .get(action.bedId) as { serial: string } | undefined;
    if (!row) return { ok: true };
    const sim = this.simDevices.get(row.serial);
    if (!sim) return { ok: true };

    switch (action.action) {
      case "set_volume":
        sim.setVolume(action.volumeMl);
        break;
      case "block_flow":
        sim.blockFlow();
        break;
      case "surge_flow":
        sim.surgeFlow(action.multiplier);
        break;
      case "restore_flow":
        sim.restoreFlow();
        break;
      case "bump":
        sim.triggerBump();
        break;
      case "toggle_wifi":
        sim.setOnline(action.online);
        this.handleStatusMessage(row.serial, action.online, true, !action.online);
        break;
      case "set_battery":
        sim.setBattery(action.battery);
        break;
      case "sensor_fault":
        sim.setSensorFault(action.active);
        break;
      case "refill":
        sim.refill();
        break;
    }

    const out = sim.step(1000, Date.now());
    if (out.statePayload) this.handleStateMessage(out.serial, out.statePayload, true);
    for (const ev of out.alarmEvents) this.handleAlarmMessage(out.serial, ev);
    return { ok: true };
  }

  private tickSimulator(wallDtMs: number): void {
    const now = Date.now();
    const simDt = wallDtMs * this.speed;
    for (const dev of this.simDevices.values()) {
      const out = dev.step(simDt, now);
      if (!out.online) continue;
      if (out.statePayload) this.handleStateMessage(out.serial, out.statePayload, true);
      for (const ev of out.alarmEvents) this.handleAlarmMessage(out.serial, ev);
    }
  }

  private handleStatusMessage(
    serial: string,
    online: boolean,
    simulated: boolean,
    emit = true,
  ): void {
    const bedRow = this.db
      .prepare(
        `SELECT d.id AS device_id, b.id AS bed_id, i.id AS infusion_id
         FROM devices d
         LEFT JOIN beds b ON b.device_id = d.id
         LEFT JOIN infusions i ON i.bed_id = b.id AND i.ended_at IS NULL
         WHERE d.serial = ?`,
      )
      .get(serial) as
      | { device_id: number; bed_id: number | null; infusion_id: number | null }
      | undefined;
    if (!bedRow) return;

    this.ingestMessages += 1;
    const prev = this.live.get(serial);
    const defaultOnlineState: DeviceState = bedRow.infusion_id !== null ? "normal" : "idle";
    this.live.set(serial, {
      online,
      battery: prev?.battery ?? null,
      state: online
        ? prev?.state === "offline"
          ? defaultOnlineState
          : (prev?.state ?? defaultOnlineState)
        : "offline",
      volumeMl: prev?.volumeMl ?? null,
      rateMlH: prev?.rateMlH ?? null,
      minutesLeft: prev?.minutesLeft ?? null,
      lastReadingAt: online ? Date.now() : (prev?.lastReadingAt ?? null),
      simulated,
    });
    if (online) {
      this.db.prepare("UPDATE devices SET last_seen_at = ? WHERE id = ?").run(Date.now(), bedRow.device_id);
    }
    if (emit && bedRow.bed_id !== null) this.emitBedUpdate(bedRow.bed_id);
  }

  private handleStateMessage(serial: string, payload: MqttStatePayload, simulated: boolean): void {
    const bedRow = this.db
      .prepare(
        `SELECT d.id AS device_id, b.id AS bed_id, i.id AS infusion_id
         FROM devices d
         LEFT JOIN beds b ON b.device_id = d.id
         LEFT JOIN infusions i ON i.bed_id = b.id AND i.ended_at IS NULL
         WHERE d.serial = ?`,
      )
      .get(serial) as
      | { device_id: number; bed_id: number | null; infusion_id: number | null }
      | undefined;
    if (!bedRow) return;

    const now = payload.at > 0 ? payload.at : Date.now();
    const prev = this.live.get(serial);
    if (prev?.lastReadingAt !== null && prev?.lastReadingAt !== undefined && now < prev.lastReadingAt) {
      return;
    }

    this.ingestMessages += 1;
    this.live.set(serial, {
      online: true,
      battery: payload.battery,
      state: payload.state,
      volumeMl: payload.volumeMl,
      rateMlH: payload.rateMlH,
      minutesLeft: payload.minutesLeft,
      lastReadingAt: now,
      simulated,
    });

    this.db.prepare("UPDATE devices SET last_seen_at = ? WHERE id = ?").run(now, bedRow.device_id);

    if (bedRow.bed_id === null) return;

    // Store one reading per minute per active infusion (docs/DATABASE.md)
    if (bedRow.infusion_id !== null) {
      const lastSaved = this.lastSavedReadingAt.get(bedRow.infusion_id) ?? 0;
      if (now - lastSaved >= 60_000) {
        this.db
          .prepare(
            "INSERT INTO readings (infusion_id, at, volume_ml, rate_ml_per_h, state) VALUES (?, ?, ?, ?, ?)",
          )
          .run(bedRow.infusion_id, now, payload.volumeMl, payload.rateMlH, payload.state);
        this.lastSavedReadingAt.set(bedRow.infusion_id, now);
      }
    }

    this.emitBedUpdate(bedRow.bed_id);
  }

  private handleAlarmMessage(serial: string, payload: MqttAlarmPayload): void {
    this.ingestMessages += 1;
    const devRow = this.db
      .prepare(
        `SELECT d.id AS device_id, b.id AS bed_id, i.id AS infusion_id
         FROM devices d
         LEFT JOIN beds b ON b.device_id = d.id
         LEFT JOIN infusions i ON i.bed_id = b.id AND i.ended_at IS NULL
         WHERE d.serial = ?`,
      )
      .get(serial) as
      | { device_id: number; bed_id: number | null; infusion_id: number | null }
      | undefined;
    if (!devRow) return;

    const when = payload.at > 0 ? payload.at : Date.now();
    if (payload.active) {
      const cleared = this.db
        .prepare("SELECT cleared_seq, cleared_at FROM alarm_state WHERE device_id = ? AND type = ?")
        .get(devRow.device_id, payload.type) as { cleared_seq: number; cleared_at: number } | undefined;
      const alreadyClearedAt = cleared && cleared.cleared_seq > payload.seq ? Math.max(when, cleared.cleared_at) : null;
      // Unique (device_id, seq) prevents duplicate rows on repeated MQTT delivery
      const res = this.db
        .prepare(
          `INSERT OR IGNORE INTO alarms (device_id, infusion_id, seq, type, raised_at, cleared_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(devRow.device_id, devRow.infusion_id, payload.seq, payload.type, when, alreadyClearedAt);
      if (Number(res.changes ?? 0) > 0) {
        this.emitAlarmUpdate(Number(res.lastInsertRowid));
      }
    } else {
      const openRows = this.db
        .prepare(
          `SELECT id FROM alarms
           WHERE device_id = ? AND type = ? AND cleared_at IS NULL AND seq < ?`,
        )
        .all(devRow.device_id, payload.type, payload.seq) as Array<{ id: number }>;
      if (openRows.length > 0) {
        this.db
          .prepare(
            `UPDATE alarms
             SET cleared_at = CASE WHEN ? < raised_at THEN raised_at ELSE ? END
             WHERE device_id = ? AND type = ? AND cleared_at IS NULL AND seq < ?`,
          )
          .run(when, when, devRow.device_id, payload.type, payload.seq);
        for (const row of openRows) {
          this.emitAlarmUpdate(row.id);
        }
      }
      this.db
        .prepare(
          `INSERT INTO alarm_state (device_id, type, cleared_seq, cleared_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(device_id, type) DO UPDATE SET
             cleared_seq = CASE WHEN excluded.cleared_seq > cleared_seq THEN excluded.cleared_seq ELSE cleared_seq END,
             cleared_at = CASE WHEN excluded.cleared_seq >= cleared_seq THEN excluded.cleared_at ELSE cleared_at END`,
        )
        .run(devRow.device_id, payload.type, payload.seq, when);
    }

    if (devRow.bed_id !== null) this.emitBedUpdate(devRow.bed_id);
  }

  getAlarmById(id: number): AlarmRecord | null {
    const r = this.db
      .prepare(
        `SELECT a.id, a.device_id, d.serial AS device_serial, b.id AS bed_id, b.label AS bed_label,
                a.infusion_id, a.seq, a.type, a.raised_at, a.cleared_at, a.acked_at, a.acked_by,
                u.username AS acked_by_username
         FROM alarms a
         JOIN devices d ON d.id = a.device_id
         LEFT JOIN beds b ON b.device_id = d.id
         LEFT JOIN users u ON u.id = a.acked_by
         WHERE a.id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    const type = r.type as AlarmRecord["type"];
    return {
      id: r.id as number,
      deviceId: r.device_id as number,
      deviceSerial: r.device_serial as string,
      bedId: (r.bed_id as number | null) ?? null,
      bedLabel: (r.bed_label as string | null) ?? null,
      infusionId: (r.infusion_id as number | null) ?? null,
      seq: r.seq as number,
      type,
      severity: alarmSeverity(type),
      raisedAt: r.raised_at as number,
      clearedAt: (r.cleared_at as number | null) ?? null,
      ackedAt: (r.acked_at as number | null) ?? null,
      ackedBy: (r.acked_by as number | null) ?? null,
      ackedByUsername: (r.acked_by_username as string | null) ?? null,
    };
  }

  getAllBedSnapshots(): BedSnapshot[] {
    const ids = this.db.prepare("SELECT id FROM beds ORDER BY label ASC").all() as Array<{ id: number }>;
    return ids
      .map((row) => this.getBedSnapshot(row.id))
      .filter((b): b is BedSnapshot => b !== null);
  }

  getBedSnapshot(bedId: number): BedSnapshot | null {
    const r = this.db
      .prepare(
        `SELECT b.id, b.label, COALESCE(l.zone, 'Ward A') AS zone,
                COALESCE(l.x, 10) AS layout_x, COALESCE(l.y, 10) AS layout_y,
                d.id AS dev_id, d.serial, d.mqtt_username, d.firmware_version,
                d.calibration_factor, d.calibrated_at, d.last_seen_at,
                i.id AS inf_id, i.profile_id, i.expected_ml_per_h, i.started_at,
                p.name AS profile_name, p.nominal_ml
         FROM beds b
         LEFT JOIN bed_layouts l ON l.bed_id = b.id
         LEFT JOIN devices d ON d.id = b.device_id
         LEFT JOIN infusions i ON i.bed_id = b.id AND i.ended_at IS NULL
         LEFT JOIN container_profiles p ON p.id = i.profile_id
         WHERE b.id = ?`,
      )
      .get(bedId) as Record<string, unknown> | undefined;
    if (!r) return null;

    const serial = (r.serial as string | null) ?? null;
    const live = serial ? this.live.get(serial) : undefined;
    const online = serial ? (live?.online ?? false) : false;

    const activeAlarms: AlarmRecord[] =
      r.dev_id !== null
        ? (
            this.db
              .prepare(
                `SELECT a.id FROM alarms a
                 WHERE a.device_id = ? AND a.cleared_at IS NULL
                 ORDER BY a.raised_at DESC`,
              )
              .all(r.dev_id as number) as Array<{ id: number }>
          )
            .map((x) => this.getAlarmById(x.id))
            .filter((x): x is AlarmRecord => x !== null)
        : [];

    const state: DeviceState = !serial
      ? "idle"
      : !online
        ? "offline"
        : r.inf_id
          ? (live?.state ?? "normal")
          : live?.state === "sensor_fault"
            ? "sensor_fault"
            : "idle";

    return {
      id: r.id as number,
      label: r.label as string,
      zone: r.zone as string,
      layoutX: r.layout_x as number,
      layoutY: r.layout_y as number,
      device:
        r.dev_id !== null
          ? {
              id: r.dev_id as number,
              serial: r.serial as string,
              mqttUsername: r.mqtt_username as string,
              firmwareVersion: r.firmware_version as string,
              calibrationFactor: r.calibration_factor as number,
              calibratedAt: (r.calibrated_at as number | null) ?? null,
              lastSeenAt: (r.last_seen_at as number | null) ?? null,
            }
          : null,
      online,
      battery: live?.battery ?? null,
      state,
      volumeMl: r.inf_id ? (live?.volumeMl ?? null) : null,
      nominalMl: (r.nominal_ml as number | null) ?? null,
      rateMlH: r.inf_id ? (live?.rateMlH ?? null) : null,
      expectedMlH: (r.expected_ml_per_h as number | null) ?? null,
      minutesLeft: r.inf_id ? (live?.minutesLeft ?? null) : null,
      infusion: r.inf_id
        ? {
            id: r.inf_id as number,
            profileId: r.profile_id as number,
            profileName: r.profile_name as string,
            nominalMl: r.nominal_ml as number,
            expectedMlH: (r.expected_ml_per_h as number | null) ?? null,
            startedAt: r.started_at as number,
          }
        : null,
      activeAlarms,
      lastReadingAt: live?.lastReadingAt ?? (r.last_seen_at as number | null) ?? null,
      simulated: live?.simulated ?? false,
    };
  }
}
