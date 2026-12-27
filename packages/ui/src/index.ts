import type { AlarmType, DeviceState } from "@drip-sense/contracts";

export interface StateMeta {
  label: string;
  shortLabel: string;
  rank: number; // lower = more urgent
  tone: "critical" | "warning" | "offline" | "disturbed" | "ok" | "idle";
  symbol: string;
}

export const STATE_META: Record<DeviceState, StateMeta> = {
  nearly_empty_critical: {
    label: "Critical Empty",
    shortLabel: "CRIT LOW",
    rank: 0,
    tone: "critical",
    symbol: "▲",
  },
  sensor_fault: {
    label: "Sensor Fault",
    shortLabel: "SENSOR",
    rank: 1,
    tone: "critical",
    symbol: "✕",
  },
  no_flow: {
    label: "No Flow",
    shortLabel: "NO FLOW",
    rank: 2,
    tone: "critical",
    symbol: "■",
  },
  nearly_empty: {
    label: "Nearly Empty",
    shortLabel: "LOW BAG",
    rank: 3,
    tone: "warning",
    symbol: "!",
  },
  fast_flow: {
    label: "Fast Flow",
    shortLabel: "FAST",
    rank: 4,
    tone: "warning",
    symbol: "»",
  },
  offline: {
    label: "Offline",
    shortLabel: "OFFLINE",
    rank: 5,
    tone: "offline",
    symbol: "○",
  },
  disturbed: {
    label: "Disturbed Reading",
    shortLabel: "KNOCK",
    rank: 6,
    tone: "disturbed",
    symbol: "~",
  },
  normal: {
    label: "Flowing",
    shortLabel: "OK",
    rank: 7,
    tone: "ok",
    symbol: "●",
  },
  idle: {
    label: "Idle",
    shortLabel: "IDLE",
    rank: 8,
    tone: "idle",
    symbol: "–",
  },
};

export const ALARM_LABEL: Record<AlarmType, string> = {
  nearly_empty: "Nearly Empty (<50 mL)",
  nearly_empty_critical: "Critical Empty (<20 mL)",
  no_flow: "No Flow Detected",
  fast_flow: "Fast Flow (>1.5× set)",
  low_battery: "Low Battery (≤15%)",
  sensor_fault: "Sensor Fault",
  disturbed: "Disturbed Reading",
};

export function formatVolume(ml: number | null | undefined): string {
  if (ml === null || ml === undefined) return "—";
  return `${Math.max(0, Math.round(ml))} mL`;
}

export function formatRate(mlH: number | null | undefined): string {
  if (mlH === null || mlH === undefined) return "—";
  return `${Math.round(mlH)} mL/h`;
}

export function formatEta(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return "—";
  const clamped = Math.max(0, minutes);
  if (clamped < 1) return "<1 min";
  const totalMin = Math.round(clamped);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} m`;
}

export function formatElapsed(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export { IVBagSVG } from "./IVBagSVG.js";
export type { IVBagSVGProps } from "./IVBagSVG.js";
export { OLEDMirror } from "./OLEDMirror.js";
export type { OLEDMirrorProps } from "./OLEDMirror.js";
export { PrototypeBanner } from "./PrototypeBanner.js";
