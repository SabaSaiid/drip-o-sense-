export type IngestMode = "simulator" | "mqtt" | "hybrid";

export interface HubConfig {
  port: number;
  host: string;
  databasePath: string;
  ingestMode: IngestMode;
  simulatorEnabled: boolean;
  simulatorSpeed: number;
  allowedOrigin: string;
  cookieSecure: boolean;
  mqttUrl: string;
  mqttUsername: string;
  mqttPassword: string;
  devAdminUser: string;
  devAdminPass: string;
  devNurseUser: string;
  devNursePass: string;
  dashboardDist: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): HubConfig {
  const modeRaw = (env.INGEST_MODE ?? "simulator").trim().toLowerCase();
  if (modeRaw !== "simulator" && modeRaw !== "mqtt" && modeRaw !== "hybrid") {
    throw new Error(`Invalid INGEST_MODE "${env.INGEST_MODE}" (expected simulator, mqtt, or hybrid)`);
  }
  const ingestMode: IngestMode = modeRaw;

  const port = Number(env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT "${env.PORT}"`);
  }

  const rawSpeed = Number(env.SIMULATOR_SPEED ?? 1);
  if (!Number.isFinite(rawSpeed) || rawSpeed <= 0) {
    throw new Error(`Invalid SIMULATOR_SPEED "${env.SIMULATOR_SPEED}"`);
  }

  return {
    port,
    host: env.HOST ?? "127.0.0.1",
    databasePath: env.DATABASE_PATH ?? "./data/drip-sense.db",
    ingestMode,
    simulatorEnabled: (env.SIMULATOR_ENABLED ?? (ingestMode !== "mqtt" ? "true" : "false")) === "true",
    simulatorSpeed: Math.max(1, Math.min(120, rawSpeed)),
    allowedOrigin: env.ALLOWED_ORIGIN ?? "http://localhost:5173",
    cookieSecure: env.COOKIE_SECURE === "true",
    mqttUrl: env.MQTT_URL ?? "",
    mqttUsername: env.MQTT_USERNAME ?? "",
    mqttPassword: env.MQTT_PASSWORD ?? "",
    devAdminUser: env.DEV_ADMIN_USER ?? "admin",
    devAdminPass: env.DEV_ADMIN_PASS ?? "admin12345",
    devNurseUser: env.DEV_NURSE_USER ?? "nurse",
    devNursePass: env.DEV_NURSE_PASS ?? "nurse12345",
    dashboardDist: env.DASHBOARD_DIST ?? "../dashboard/dist",
  };
}
