import type {
  AlarmRecord,
  AnalyticsSummary,
  AuditLogEntry,
  BedSnapshot,
  ContainerProfile,
  ReadingPoint,
  SimAction,
  UserSummary,
} from "@drip-sense/contracts";

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const { headers, ...rest } = init ?? {};
  const res = await fetch(path, {
    credentials: "include",
    ...rest,
    headers: {
      ...(rest.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new ApiClientError(res.status, "INVALID_RESPONSE", `Invalid JSON response (${res.status})`);
    }
  }
  if (!res.ok) {
    const errObj = data.error as { code?: string; message?: string } | undefined;
    throw new ApiClientError(
      res.status,
      errObj?.code ?? "HTTP_ERROR",
      errObj?.message ?? `Request failed (${res.status})`,
    );
  }
  return data as T;
}

export interface SessionInfo {
  user: UserSummary;
  simulatorEnabled: boolean;
  simSpeed: number;
  ingestMode?: string;
}

export interface AdminDeviceRow {
  id: number;
  serial: string;
  mqttUsername: string;
  firmwareVersion: string;
  calibrationFactor: number;
  calibratedAt: number | null;
  lastSeenAt: number | null;
  bedId: number | null;
  bedLabel: string | null;
}

export const api = {
  me: () => req<SessionInfo>("/api/me"),
  login: (username: string, password: string) =>
    req<SessionInfo>("/api/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => req<{ ok: true }>("/api/logout", { method: "POST" }),
  beds: () =>
    req<{ beds: BedSnapshot[]; at: number; simulatorEnabled: boolean; simSpeed: number }>(
      "/api/beds",
    ),
  profiles: () => req<{ profiles: ContainerProfile[] }>("/api/profiles"),
  readings: (bedId: number, from?: number, to?: number) => {
    const params = new URLSearchParams();
    if (from) params.set("from", String(from));
    if (to) params.set("to", String(to));
    return req<{ readings: ReadingPoint[] }>(`/api/beds/${bedId}/readings?${params}`);
  },
  saveLayout: (bedId: number, layout: { zone: string; x: number; y: number }) =>
    req<{ ok: true }>(`/api/beds/${bedId}/layout`, {
      method: "POST",
      body: JSON.stringify(layout),
    }),
  startInfusion: (bedId: number, profileId: number, expectedMlH: number | null) =>
    req<{ id: number; bed: BedSnapshot }>(`/api/beds/${bedId}/infusions`, {
      method: "POST",
      body: JSON.stringify({ profileId, expectedMlH }),
    }),
  endInfusion: (infusionId: number) =>
    req<{ ok: true }>(`/api/infusions/${infusionId}`, { method: "DELETE" }),
  alarms: (from?: number, to?: number) => {
    const params = new URLSearchParams();
    if (from) params.set("from", String(from));
    if (to) params.set("to", String(to));
    return req<{ alarms: AlarmRecord[]; from: number; to: number }>(`/api/alarms?${params}`);
  },
  ackAlarm: (alarmId: number) =>
    req<{ alarm: AlarmRecord }>(`/api/alarms/${alarmId}/ack`, { method: "POST" }),
  analytics: (from?: number, to?: number) => {
    const params = new URLSearchParams();
    if (from) params.set("from", String(from));
    if (to) params.set("to", String(to));
    return req<AnalyticsSummary>(`/api/analytics/summary?${params}`);
  },
  simAction: (action: SimAction) =>
    req<{ ok: true; speed: number }>("/api/sim/action", {
      method: "POST",
      body: JSON.stringify(action),
    }),
  adminDevices: () => req<{ devices: AdminDeviceRow[] }>("/api/admin/devices"),
  calibrateDevice: (id: number, calibrationFactor: number) =>
    req<{ ok: true; calibratedAt: number }>(`/api/admin/devices/${id}/calibrate`, {
      method: "POST",
      body: JSON.stringify({ calibrationFactor }),
    }),
  adminProfiles: () => req<{ profiles: ContainerProfile[] }>("/api/admin/profiles"),
  createProfile: (p: Omit<ContainerProfile, "id">) =>
    req<{ id: number }>("/api/admin/profiles", { method: "POST", body: JSON.stringify(p) }),
  adminUsers: () => req<{ users: UserSummary[] }>("/api/admin/users"),
  createUser: (u: { username: string; password: string; role: "nurse" | "admin" }) =>
    req<{ id: number }>("/api/admin/users", { method: "POST", body: JSON.stringify(u) }),
  adminAudit: () => req<{ entries: AuditLogEntry[] }>("/api/admin/audit"),
};

let stationAudioCtx: AudioContext | null = null;

/** Subtle synthesized station chime (local browser only). */
export function playStationChime(severity: "critical" | "warning"): void {
  try {
    if (!stationAudioCtx || stationAudioCtx.state === "closed") {
      stationAudioCtx = new AudioContext();
    }
    const ctx = stationAudioCtx;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = severity === "critical" ? "triangle" : "sine";
    osc.frequency.value = severity === "critical" ? 880 : 587;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (severity === "critical" ? 0.35 : 0.2));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.38);
  } catch {
    // Autoplay blocked or unsupported
  }
}
