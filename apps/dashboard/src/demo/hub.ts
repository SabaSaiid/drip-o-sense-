/**
 * A stand-in hub that runs in the browser, for the public website (`vite build --mode demo`).
 * It answers the same /api calls as apps/hub from the shared simulator. All data is made up and lost on reload.
 */
import {
  alarmSeverity,
  type AlarmRecord,
  type AuditLogEntry,
  type BedSnapshot,
  type ContainerProfile,
  type MqttAlarmPayload,
  type MqttStatePayload,
  type ReadingPoint,
  type SimAction,
  type SseEvent,
  type UserSummary,
} from "@drip-sense/contracts";
import { DEFAULT_WARD_PRESETS, SimulatedDripDevice } from "@drip-sense/sim-core";

type Body = Record<string, unknown>;
interface Slot {
  bed: BedSnapshot;
  sim: SimulatedDripDevice;
  readings: ReadingPoint[];
}

const MINUTE = 60_000;
const DAY = 86_400_000;
const TICK_MS = 2000;
const boot = Date.now();
const user: UserSummary = { id: 1, username: "demo", role: "admin", disabledAt: null };
const users: UserSummary[] = [user];
const audit: AuditLogEntry[] = [];
const alarms: AlarmRecord[] = [];
const streams = new Set<DemoEventSource>();
let speed = 10;
let nextId = 1000;

const profiles: ContainerProfile[] = [
  { id: 1, name: "NS 500 mL Plastic", nominalMl: 500, emptyGrams: 28, densityGPerMl: 1.005 },
  { id: 2, name: "RL 1000 mL Plastic", nominalMl: 1000, emptyGrams: 42, densityGPerMl: 1.007 },
  { id: 3, name: "D5W 500 mL Glass", nominalMl: 500, emptyGrams: 295, densityGPerMl: 1.018 },
  { id: 4, name: "Antibiotic 100 mL Glass", nominalMl: 100, emptyGrams: 128, densityGPerMl: 1.005 },
];

function note(action: string, detail: string): void {
  audit.unshift({ id: nextId++, at: Date.now(), userId: user.id, username: user.username, action, detail });
}

function emit(event: SseEvent): void {
  for (const s of streams) s.onmessage?.({ data: JSON.stringify(event) });
}

// Same beds, layout and history as the hub's seed (apps/hub/src/db.ts).
const slots: Slot[] = DEFAULT_WARD_PRESETS.map((preset, idx) => {
  const id = idx + 1;
  const south = idx >= 5;
  const profile = profiles.find((p) => p.nominalMl === preset.nominalMl) ?? profiles[0]!;
  const active = preset.activeInfusion !== false;
  const online = preset.online !== false;
  const rate = preset.actualRateMlH ?? preset.expectedMlH;
  return {
    sim: new SimulatedDripDevice(preset, boot, 1000 + idx * 17),
    readings: active
      ? Array.from({ length: 31 }, (_, i): ReadingPoint => ({
          at: boot - (30 - i) * MINUTE,
          volumeMl: Math.min(preset.nominalMl, Math.round((preset.initialVolumeMl + (rate * (30 - i)) / 60) * 10) / 10),
          rateMlH: rate,
          state: "normal",
        }))
      : [],
    bed: {
      id,
      label: preset.bedLabel,
      zone: south ? "Ward A — South" : "Ward A — North",
      layoutX: 10 + (idx % 5) * 19,
      layoutY: south ? 68 : 20,
      device: {
        id,
        serial: preset.serial,
        mqttUsername: `dev_${preset.serial.toLowerCase()}`,
        firmwareVersion: idx % 3 === 0 ? "0.2.1-dev" : "0.2.0-dev",
        calibrationFactor: 420 + (idx - 5) * 0.8,
        calibratedAt: boot - (idx === 4 ? 140 : idx + 3) * DAY,
        lastSeenAt: online ? boot : boot - 3 * MINUTE,
      },
      online,
      battery: preset.battery ?? 84,
      state: !online ? "offline" : active ? "normal" : "idle",
      volumeMl: active ? preset.initialVolumeMl : null,
      nominalMl: active ? preset.nominalMl : null,
      rateMlH: active ? rate : null,
      expectedMlH: active ? preset.expectedMlH : null,
      minutesLeft: null,
      infusion: active
        ? {
            id: 100 + id,
            profileId: profile.id,
            profileName: profile.name,
            nominalMl: preset.nominalMl,
            expectedMlH: preset.expectedMlH,
            startedAt: boot - (90 + idx * 12) * MINUTE,
          }
        : null,
      activeAlarms: [],
      lastReadingAt: online ? boot : boot - 3 * MINUTE,
      simulated: true,
    },
  };
});

function record(slot: Slot, ev: MqttAlarmPayload, times: Partial<AlarmRecord> = {}): AlarmRecord {
  const { bed } = slot;
  const alarm: AlarmRecord = {
    id: nextId++,
    deviceId: bed.id,
    deviceSerial: bed.device?.serial,
    bedId: bed.id,
    bedLabel: bed.label,
    infusionId: bed.infusion?.id ?? null,
    seq: ev.seq,
    type: ev.type,
    severity: alarmSeverity(ev.type),
    raisedAt: ev.at,
    clearedAt: null,
    ackedAt: null,
    ackedBy: null,
    ackedByUsername: null,
    ...times,
  };
  alarms.unshift(alarm);
  return alarm;
}

function publish(slot: Slot): void {
  slot.bed = {
    ...slot.bed,
    activeAlarms: alarms.filter((a) => a.bedId === slot.bed.id && a.clearedAt === null),
  };
  emit({ type: "bed.updated", bed: slot.bed });
}

function apply(slot: Slot, state: MqttStatePayload | null, events: MqttAlarmPayload[]): void {
  for (const ev of events) {
    if (ev.active) {
      emit({ type: "alarm.updated", alarm: record(slot, ev) });
      continue;
    }
    const open = alarms.find((a) => a.bedId === slot.bed.id && a.type === ev.type && a.clearedAt === null);
    if (open) {
      open.clearedAt = ev.at;
      emit({ type: "alarm.updated", alarm: { ...open } });
    }
  }
  if (state) {
    const running = slot.bed.infusion !== null;
    slot.bed = {
      ...slot.bed,
      online: true,
      battery: state.battery,
      state: state.state,
      volumeMl: running ? state.volumeMl : null,
      rateMlH: running ? state.rateMlH : null,
      minutesLeft: running ? state.minutesLeft : null,
      lastReadingAt: state.at,
    };
    if (running && state.at - (slot.readings.at(-1)?.at ?? 0) >= MINUTE) {
      slot.readings.push({ at: state.at, volumeMl: state.volumeMl, rateMlH: state.rateMlH, state: state.state });
      if (slot.readings.length > 720) slot.readings.shift();
    }
  }
  publish(slot);
}

function step(slot: Slot, simMs: number): void {
  const out = slot.sim.step(simMs, Date.now());
  if (out.online) apply(slot, out.statePayload, out.alarmEvents);
}

for (const [idx, type] of [[1, "nearly_empty"], [3, "disturbed"], [5, "nearly_empty"]] as const) {
  const at = boot - (idx * 2 + 1) * 60 * MINUTE;
  record(slots[idx]!, { v: 1, seq: 900 + idx, type, at, active: true }, { clearedAt: at + 240_000, ackedAt: at + 95_000 });
}
note("seed.demo", "Started the browser demo. Every reading is simulated.");
slots.forEach((slot) => step(slot, 1000));
setInterval(() => slots.forEach((slot) => step(slot, TICK_MS * speed)), TICK_MS);

function act(action: SimAction): void {
  if (action.action === "set_speed") {
    speed = action.speed;
    emit({ type: "sim.speed", speed, enabled: true });
    return;
  }
  const slot = slots.find((s) => s.bed.id === action.bedId);
  if (!slot) return;
  const { sim } = slot;
  switch (action.action) {
    case "set_volume": sim.setVolume(action.volumeMl); break;
    case "block_flow": sim.blockFlow(); break;
    case "surge_flow": sim.surgeFlow(action.multiplier); break;
    case "restore_flow": sim.restoreFlow(); break;
    case "bump": sim.triggerBump(); break;
    case "set_battery": sim.setBattery(action.battery); break;
    case "sensor_fault": sim.setSensorFault(action.active); break;
    case "refill": sim.refill(); break;
    case "toggle_wifi":
      sim.setOnline(action.online);
      slot.bed = { ...slot.bed, online: action.online, state: action.online ? "normal" : "offline" };
      publish(slot);
  }
  step(slot, 1000);
}

function summary() {
  const to = Date.now();
  const from = to - DAY;
  const rows = alarms.filter((a) => a.raisedAt >= from);
  const acked = rows.filter((a) => a.ackedAt !== null);
  const byType: Record<string, number> = {};
  const heat = new Map<string, { hour: number; bedLabel: string; count: number }>();
  for (const a of rows) {
    byType[a.type] = (byType[a.type] ?? 0) + 1;
    const hour = new Date(a.raisedAt).getHours();
    const bedLabel = a.bedLabel ?? "?";
    const cell = heat.get(`${hour}|${bedLabel}`) ?? { hour, bedLabel, count: 0 };
    cell.count += 1;
    heat.set(`${hour}|${bedLabel}`, cell);
  }
  return {
    from,
    to,
    totalAlarms: rows.length,
    activeAlarms: rows.filter((a) => a.clearedAt === null).length,
    unackedAlarms: rows.length - acked.length,
    meanTimeToAckSec: acked.length
      ? Math.round(acked.reduce((sum, a) => sum + a.ackedAt! - a.raisedAt, 0) / acked.length / 1000)
      : null,
    alarmsPerBedPerDay: Math.round((rows.length / slots.length) * 100) / 100,
    disturbedCount: byType.disturbed ?? 0,
    byType,
    hourlyHeatmap: [...heat.values()],
  };
}

class NotFound extends Error {}

function slotFor(id: string | undefined): Slot {
  const slot = slots.find((s) => s.bed.id === Number(id));
  if (!slot) throw new NotFound("Bed not found");
  return slot;
}

type Handler = (id: string | undefined, body: Body) => unknown;
const session = () => ({ user, simulatorEnabled: true, simSpeed: speed, ingestMode: "simulator" });

const routes: Array<[method: string, path: RegExp, handler: Handler]> = [
  ["GET", /^\/api\/me$/, session],
  ["POST", /^\/api\/login$/, session],
  ["POST", /^\/api\/logout$/, () => {
    location.assign("/");
    return { ok: true };
  }],
  ["GET", /^\/api\/beds$/, () => ({ beds: slots.map((s) => s.bed), at: Date.now(), simulatorEnabled: true, simSpeed: speed })],
  ["GET", /^\/api\/(?:admin\/)?profiles$/, () => ({ profiles })],
  ["GET", /^\/api\/beds\/(\d+)\/readings$/, (id) => ({ readings: slotFor(id).readings })],
  ["POST", /^\/api\/beds\/(\d+)\/layout$/, (id, body) => {
    const slot = slotFor(id);
    slot.bed = { ...slot.bed, layoutX: Number(body.x), layoutY: Number(body.y), zone: String(body.zone) };
    publish(slot);
    return { ok: true };
  }],
  ["POST", /^\/api\/beds\/(\d+)\/infusions$/, (id, body) => {
    const slot = slotFor(id);
    const profile = profiles.find((p) => p.id === Number(body.profileId));
    if (!profile) throw new NotFound("Container profile not found");
    const expectedMlH = body.expectedMlH === null ? null : Number(body.expectedMlH);
    const infusion = {
      id: nextId++, profileId: profile.id, profileName: profile.name, nominalMl: profile.nominalMl, expectedMlH, startedAt: Date.now(),
    };
    slot.sim.startInfusion(profile.nominalMl, expectedMlH);
    slot.readings = [];
    slot.bed = { ...slot.bed, infusion, nominalMl: profile.nominalMl, expectedMlH };
    note("infusion.start", `bed=${slot.bed.label} profile=${profile.name} expectedMlH=${expectedMlH ?? "none"}`);
    step(slot, 1000);
    return { id: infusion.id, bed: slot.bed };
  }],
  ["DELETE", /^\/api\/infusions\/(\d+)$/, (id) => {
    const slot = slots.find((s) => s.bed.infusion?.id === Number(id));
    if (!slot) throw new NotFound("Active infusion not found");
    slot.sim.endInfusion();
    slot.bed = { ...slot.bed, infusion: null, nominalMl: null, expectedMlH: null };
    note("infusion.end", `bed=${slot.bed.label} infusionId=${id}`);
    step(slot, 1000);
    return { ok: true };
  }],
  ["GET", /^\/api\/alarms$/, () => ({ alarms: alarms.slice(0, 200), from: Date.now() - 7 * DAY, to: Date.now() })],
  ["POST", /^\/api\/alarms\/(\d+)\/ack$/, (id) => {
    const alarm = alarms.find((a) => a.id === Number(id));
    if (!alarm) throw new NotFound("Alarm not found");
    if (alarm.ackedAt === null) {
      Object.assign(alarm, { ackedAt: Date.now(), ackedBy: user.id, ackedByUsername: user.username });
      note("alarm.ack", `alarmId=${id} bed=${alarm.bedLabel} type=${alarm.type} (station log only)`);
      emit({ type: "alarm.updated", alarm: { ...alarm } });
      publish(slotFor(String(alarm.bedId)));
    }
    return { alarm };
  }],
  ["GET", /^\/api\/analytics\/summary$/, summary],
  ["POST", /^\/api\/sim\/action$/, (_id, body) => {
    act(body as SimAction);
    return { ok: true, speed };
  }],
  ["GET", /^\/api\/admin\/devices$/, () => ({
    devices: slots.map(({ bed }) => ({ ...bed.device, lastSeenAt: bed.lastReadingAt, bedId: bed.id, bedLabel: bed.label })),
  })],
  ["POST", /^\/api\/admin\/devices\/(\d+)\/calibrate$/, (id, body) => {
    const slot = slotFor(id);
    const calibratedAt = Date.now();
    slot.bed = { ...slot.bed, device: { ...slot.bed.device!, calibrationFactor: Number(body.calibrationFactor), calibratedAt } };
    note("device.calibrate", `serial=${slot.bed.device!.serial} factor=${body.calibrationFactor}`);
    return { ok: true, calibratedAt };
  }],
  ["POST", /^\/api\/admin\/profiles$/, (_id, body) => {
    const profile = { ...(body as Omit<ContainerProfile, "id">), id: nextId++ };
    profiles.push(profile);
    note("profile.create", `name=${profile.name}`);
    return { id: profile.id };
  }],
  ["GET", /^\/api\/admin\/users$/, () => ({ users })],
  ["POST", /^\/api\/admin\/users$/, (_id, body) => {
    // The password is dropped on purpose: the demo has no accounts.
    const added: UserSummary = { id: nextId++, username: String(body.username), role: body.role as UserSummary["role"], disabledAt: null };
    users.push(added);
    note("user.create", `username=${added.username} role=${added.role}`);
    return { id: added.id };
  }],
  ["GET", /^\/api\/admin\/audit$/, () => ({ entries: audit })],
];

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return realFetch(input, init);
  const method = init?.method ?? "GET";
  for (const [m, path, handler] of routes) {
    const match = m === method ? path.exec(url.pathname) : null;
    if (!match) continue;
    try {
      return json(200, handler(match[1], typeof init?.body === "string" ? (JSON.parse(init.body) as Body) : {}));
    } catch (err) {
      if (err instanceof NotFound) return json(404, { error: { code: "NOT_FOUND", message: err.message } });
      throw err;
    }
  }
  return json(404, { error: { code: "NOT_FOUND", message: "Not available in the browser demo" } });
};

/** Only what App.tsx uses from EventSource. */
class DemoEventSource {
  onopen: (() => void) | null = null;
  onmessage: ((msg: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    streams.add(this);
    setTimeout(() => this.onopen?.(), 0);
  }
  close(): void {
    streams.delete(this);
  }
}
window.EventSource = DemoEventSource as unknown as typeof EventSource;
