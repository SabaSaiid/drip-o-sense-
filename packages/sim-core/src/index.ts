import type {
  AlarmType,
  DeviceState,
  MqttAlarmPayload,
  MqttStatePayload,
} from "@drip-sense/contracts";

export interface SamplePoint {
  atMs: number;
  volumeMl: number;
}

/**
 * Deterministic least-squares flow rate estimator (mL/h) over a sliding window,
 * aligned with docs/TRD.md.
 */
export function estimateFlowRateMlH(
  samples: readonly SamplePoint[],
): number | null {
  if (samples.length < 3) return null;
  for (const s of samples) {
    if (!Number.isFinite(s.atMs) || !Number.isFinite(s.volumeMl)) return null;
  }
  const ordered = [...samples].sort((a, b) => a.atMs - b.atMs);
  const first = ordered[0]!;
  const last = ordered[ordered.length - 1]!;
  const spanSec = (last.atMs - first.atMs) / 1000;
  if (spanSec < 10) return null;

  let sumT = 0;
  let sumV = 0;
  let sumTT = 0;
  let sumTV = 0;
  const n = ordered.length;

  for (const s of ordered) {
    const tH = (s.atMs - first.atMs) / 3_600_000;
    sumT += tH;
    sumV += s.volumeMl;
    sumTT += tH * tH;
    sumTV += tH * s.volumeMl;
  }

  const denom = n * sumTT - sumT * sumT;
  if (Math.abs(denom) < 1e-12) return null;

  const slope = (n * sumTV - sumT * sumV) / denom;
  const outflowMlH = -slope;
  if (!Number.isFinite(outflowMlH)) return null;
  return outflowMlH <= 1 ? 0 : Math.round(outflowMlH * 10) / 10;
}

export interface AlarmEvalInput {
  volumeMl: number;
  rateMlH: number | null;
  expectedMlH: number | null;
  battery: number;
  disturbed: boolean;
  sensorFault: boolean;
  activeInfusion: boolean;
  lowMlThreshold?: number;
  noFlowDurationMs: number;
  fastFlowDurationMs: number;
  previousAlarms?: ReadonlySet<AlarmType>;
}

export interface AlarmEvalResult {
  state: DeviceState;
  activeAlarms: AlarmType[];
}

const EMPTY_CLEAR_ML = 5;
const BATTERY_CLEAR_PCT = 20;

/**
 * Pure deterministic alarm rule evaluation (docs/TRD.md).
 * Bedside firmware mirrors these exact thresholds without AI/ML.
 */
export function evaluateAlarms(input: AlarmEvalInput): AlarmEvalResult {
  const active = new Set<AlarmType>();
  const prev = input.previousAlarms;
  const lowMl = Math.max(20, input.lowMlThreshold ?? 50);
  const badReading =
    input.sensorFault ||
    !Number.isFinite(input.volumeMl) ||
    !Number.isFinite(input.battery);

  if (badReading) {
    active.add("sensor_fault");
  }
  const batteryThreshold = prev?.has("low_battery") ? BATTERY_CLEAR_PCT : 15;
  if (Number.isFinite(input.battery) && input.battery <= batteryThreshold) {
    active.add("low_battery");
  }

  if (!input.activeInfusion) {
    return {
      state: badReading ? "sensor_fault" : "idle",
      activeAlarms: Array.from(active),
    };
  }

  if (input.disturbed) {
    active.add("disturbed");
  }

  if (!badReading) {
    const critThreshold = prev?.has("nearly_empty_critical") ? 20 + EMPTY_CLEAR_ML : 20;
    const lowThreshold = prev?.has("nearly_empty") ? lowMl + EMPTY_CLEAR_ML : lowMl;
    if (input.volumeMl <= critThreshold) {
      active.add("nearly_empty");
      active.add("nearly_empty_critical");
    } else if (input.volumeMl <= lowThreshold) {
      active.add("nearly_empty");
    }
  }

  // No-flow period scales inversely with expected rate, clamped to [2m, 10m]
  const baseExpected = input.expectedMlH ?? 80;
  const noFlowWindowMs = Math.min(
    600_000,
    Math.max(120_000, Math.round((20 / Math.max(20, baseExpected)) * 600_000)),
  );
  if (
    !badReading &&
    !input.disturbed &&
    input.volumeMl > 5 &&
    input.noFlowDurationMs >= noFlowWindowMs
  ) {
    active.add("no_flow");
  }

  if (
    !badReading &&
    !input.disturbed &&
    input.expectedMlH !== null &&
    input.rateMlH !== null &&
    input.rateMlH > input.expectedMlH * 1.5 &&
    input.fastFlowDurationMs >= 120_000
  ) {
    active.add("fast_flow");
  }

  let state: DeviceState = "normal";
  if (active.has("sensor_fault")) state = "sensor_fault";
  else if (active.has("nearly_empty_critical")) state = "nearly_empty_critical";
  else if (active.has("no_flow")) state = "no_flow";
  else if (active.has("fast_flow")) state = "fast_flow";
  else if (active.has("nearly_empty")) state = "nearly_empty";
  else if (active.has("disturbed")) state = "disturbed";

  return { state, activeAlarms: Array.from(active) };
}

/** Simple seeded PRNG (Mulberry32) so tests and demos are reproducible. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimDeviceConfig {
  serial: string;
  bedLabel: string;
  nominalMl: number;
  expectedMlH: number;
  initialVolumeMl: number;
  actualRateMlH?: number;
  battery?: number;
  online?: boolean;
  activeInfusion?: boolean;
  initialSeq?: number;
}

export interface SimTickOutput {
  serial: string;
  online: boolean;
  statePayload: MqttStatePayload | null;
  alarmEvents: MqttAlarmPayload[];
}

export class SimulatedDripDevice {
  readonly serial: string;
  nominalMl: number;
  expectedMlH: number | null;
  actualRateMlH: number;
  volumeMl: number;
  battery: number;
  online: boolean;
  activeInfusion: boolean;
  sensorFault = false;

  private rng: () => number;
  private samples: SamplePoint[] = [];
  private disturbedRemainingMs = 0;
  private noFlowDurationMs = 0;
  private fastFlowDurationMs = 0;
  private alarmSeq = 0;
  private activeAlarmSet = new Set<AlarmType>();
  private lastState: DeviceState = "normal";
  private lastRateMlH: number | null = null;
  private simTimeMs: number;

  constructor(cfg: SimDeviceConfig, nowMs: number, seed: number) {
    this.serial = cfg.serial;
    this.nominalMl = cfg.nominalMl;
    this.expectedMlH = cfg.expectedMlH;
    this.actualRateMlH = cfg.actualRateMlH ?? cfg.expectedMlH;
    this.volumeMl = cfg.initialVolumeMl;
    this.battery = cfg.battery ?? 84;
    this.online = cfg.online ?? true;
    this.activeInfusion = cfg.activeInfusion ?? true;
    this.alarmSeq = cfg.initialSeq ?? 0;
    this.rng = createRng(seed);
    this.simTimeMs = nowMs;
    this.seedWindow();
  }

  private seedWindow(): void {
    this.samples = [];
    if (!this.activeInfusion || (this.actualRateMlH > 0 && this.volumeMl >= this.nominalMl)) {
      this.lastRateMlH = null;
      return;
    }
    const stepMs = 15_000;
    const count = 8;
    for (let i = count; i >= 1; i--) {
      const t = this.simTimeMs - i * stepMs;
      const backMl = Math.min(
        this.nominalMl,
        this.volumeMl + (this.actualRateMlH * (i * stepMs)) / 3_600_000,
      );
      this.samples.push({ atMs: t, volumeMl: backMl });
    }
    this.lastRateMlH = estimateFlowRateMlH(this.samples);
  }

  startInfusion(nominalMl: number, expectedMlH: number | null): void {
    this.nominalMl = nominalMl;
    this.volumeMl = nominalMl;
    this.expectedMlH = expectedMlH;
    this.actualRateMlH = expectedMlH ?? 80;
    this.activeInfusion = true;
    this.noFlowDurationMs = 0;
    this.fastFlowDurationMs = 0;
    this.disturbedRemainingMs = 0;
    this.seedWindow();
  }

  endInfusion(): void {
    this.activeInfusion = false;
    this.samples = [];
    this.lastRateMlH = null;
    this.noFlowDurationMs = 0;
    this.fastFlowDurationMs = 0;
    this.disturbedRemainingMs = 0;
  }

  setVolume(volumeMl: number): void {
    this.volumeMl = Math.max(0, Math.min(this.nominalMl, volumeMl));
    if (this.activeInfusion) this.seedWindow();
  }

  refill(): void {
    this.volumeMl = this.nominalMl;
    this.noFlowDurationMs = 0;
    this.fastFlowDurationMs = 0;
    this.disturbedRemainingMs = 20_000;
    if (this.activeInfusion) this.seedWindow();
  }

  blockFlow(): void {
    this.actualRateMlH = 0;
    this.noFlowDurationMs = Math.max(this.noFlowDurationMs, 600_000);
    this.fastFlowDurationMs = 0;
    if (this.activeInfusion) this.seedWindow();
  }

  surgeFlow(multiplier = 2.2): void {
    const base = this.expectedMlH ?? 80;
    this.actualRateMlH = Math.round(base * multiplier);
    this.noFlowDurationMs = 0;
    this.fastFlowDurationMs = Math.max(this.fastFlowDurationMs, 150_000);
    if (this.activeInfusion) this.seedWindow();
  }

  restoreFlow(): void {
    this.actualRateMlH = this.expectedMlH ?? 80;
    this.noFlowDurationMs = 0;
    this.fastFlowDurationMs = 0;
    this.sensorFault = false;
    if (this.activeInfusion) this.seedWindow();
  }

  triggerBump(): void {
    this.disturbedRemainingMs = 45_000;
    this.samples = [];
  }

  setOnline(online: boolean): void {
    this.online = online;
  }

  setBattery(battery: number): void {
    this.battery = Math.max(0, Math.min(100, Math.round(battery)));
  }

  setSensorFault(active: boolean): void {
    this.sensorFault = active;
  }

  step(dtMs: number, wallClockMs: number): SimTickOutput {
    this.simTimeMs += dtMs;

    if (!this.online) {
      return {
        serial: this.serial,
        online: false,
        statePayload: null,
        alarmEvents: [],
      };
    }

    if (this.disturbedRemainingMs > 0) {
      this.disturbedRemainingMs = Math.max(0, this.disturbedRemainingMs - dtMs);
    }

    // Tiny realistic battery drain (~0.002% per sim second => ~14 hours full run)
    this.battery = Math.max(0, this.battery - (dtMs / 1000) * 0.002);

    if (this.activeInfusion && !this.sensorFault) {
      const dropMl = (this.actualRateMlH * dtMs) / 3_600_000;
      this.volumeMl = Math.max(0, this.volumeMl - dropMl);

      // Tiny HX711 sensor noise (~±0.4 g)
      const jitter = (this.rng() - 0.5) * 0.8;
      const bumpOffset = this.disturbedRemainingMs > 0 ? (this.rng() - 0.5) * 45 : 0;
      const measured = Math.max(0, this.volumeMl + jitter + bumpOffset);

      this.samples.push({ atMs: this.simTimeMs, volumeMl: measured });
      const cutoff = this.simTimeMs - 300_000;
      while (this.samples.length > 0 && this.samples[0]!.atMs < cutoff) {
        this.samples.shift();
      }

      const fitted = estimateFlowRateMlH(this.samples);
      this.lastRateMlH = fitted !== null ? Math.min(2000, Math.max(0, fitted)) : null;

      if (this.disturbedRemainingMs === 0) {
        if (this.lastRateMlH !== null && this.lastRateMlH <= 2 && this.volumeMl > 5) {
          this.noFlowDurationMs += dtMs;
        } else if (this.actualRateMlH > 2) {
          this.noFlowDurationMs = 0;
        }

        if (
          this.expectedMlH !== null &&
          this.lastRateMlH !== null &&
          this.lastRateMlH > this.expectedMlH * 1.5
        ) {
          this.fastFlowDurationMs += dtMs;
        } else if (
          this.expectedMlH === null ||
          this.actualRateMlH <= this.expectedMlH * 1.5
        ) {
          this.fastFlowDurationMs = 0;
        }
      }
    }

    const evalResult = evaluateAlarms({
      volumeMl: this.volumeMl,
      rateMlH: this.lastRateMlH,
      expectedMlH: this.expectedMlH,
      battery: this.battery,
      disturbed: this.disturbedRemainingMs > 0,
      sensorFault: this.sensorFault,
      activeInfusion: this.activeInfusion,
      noFlowDurationMs: this.noFlowDurationMs,
      fastFlowDurationMs: this.fastFlowDurationMs,
      previousAlarms: this.activeAlarmSet,
    });

    this.lastState = evalResult.state;
    const nextSet = new Set(evalResult.activeAlarms);
    const alarmEvents: MqttAlarmPayload[] = [];

    for (const t of nextSet) {
      if (!this.activeAlarmSet.has(t)) {
        this.alarmSeq += 1;
        alarmEvents.push({
          v: 1,
          seq: this.alarmSeq,
          type: t,
          at: wallClockMs,
          active: true,
        });
      }
    }
    for (const t of this.activeAlarmSet) {
      if (!nextSet.has(t)) {
        this.alarmSeq += 1;
        alarmEvents.push({
          v: 1,
          seq: this.alarmSeq,
          type: t,
          at: wallClockMs,
          active: false,
        });
      }
    }
    this.activeAlarmSet = nextSet;

    const rawMinutesLeft =
      this.activeInfusion &&
      this.lastRateMlH !== null &&
      this.lastRateMlH > 2 &&
      !this.sensorFault &&
      this.disturbedRemainingMs === 0
        ? Math.round((this.volumeMl / this.lastRateMlH) * 60)
        : null;
    const minutesLeft =
      rawMinutesLeft !== null && rawMinutesLeft <= 10_000 ? Math.max(0, rawMinutesLeft) : null;

    return {
      serial: this.serial,
      online: true,
      statePayload: {
        v: 1,
        at: wallClockMs,
        volumeMl: Math.round(this.volumeMl * 10) / 10,
        rateMlH: this.sensorFault ? null : this.lastRateMlH,
        minutesLeft,
        state: this.lastState,
        battery: Math.round(this.battery),
      },
      alarmEvents,
    };
  }

  getActiveAlarms(): AlarmType[] {
    return Array.from(this.activeAlarmSet);
  }
}

export const DEFAULT_WARD_PRESETS: SimDeviceConfig[] = [
  { serial: "DS-001", bedLabel: "B-01", nominalMl: 500, expectedMlH: 100, initialVolumeMl: 42, actualRateMlH: 98, battery: 78 },
  { serial: "DS-002", bedLabel: "B-02", nominalMl: 1000, expectedMlH: 120, initialVolumeMl: 685, actualRateMlH: 118, battery: 91 },
  { serial: "DS-003", bedLabel: "B-03", nominalMl: 500, expectedMlH: 80, initialVolumeMl: 290, actualRateMlH: 0, battery: 64 },
  { serial: "DS-004", bedLabel: "B-04", nominalMl: 500, expectedMlH: 60, initialVolumeMl: 340, actualRateMlH: 138, battery: 88 },
  { serial: "DS-005", bedLabel: "B-05", nominalMl: 1000, expectedMlH: 150, initialVolumeMl: 815, actualRateMlH: 149, battery: 52 },
  { serial: "DS-006", bedLabel: "B-06", nominalMl: 500, expectedMlH: 75, initialVolumeMl: 18, actualRateMlH: 74, battery: 12 },
  { serial: "DS-007", bedLabel: "B-07", nominalMl: 500, expectedMlH: 90, initialVolumeMl: 410, actualRateMlH: 89, battery: 73, online: false },
  { serial: "DS-008", bedLabel: "B-08", nominalMl: 100, expectedMlH: 50, initialVolumeMl: 86, actualRateMlH: 50, battery: 96 },
  { serial: "DS-009", bedLabel: "B-09", nominalMl: 500, expectedMlH: 80, initialVolumeMl: 0, actualRateMlH: 0, battery: 81, activeInfusion: false },
  { serial: "DS-010", bedLabel: "B-10", nominalMl: 1000, expectedMlH: 100, initialVolumeMl: 540, actualRateMlH: 101, battery: 67 },
];
