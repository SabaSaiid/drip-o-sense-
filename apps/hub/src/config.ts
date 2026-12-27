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
  const modeRaw = (env.INGEST_MODE ?? "simulator").toLowerCase();
  const ingestMode: IngestMode =
    modeRaw === "mqtt" || modeRaw === "hybrid" ? modeRaw : "simulator";

  return {
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? "127.0.0.1",
    databasePath: env.DATABASE_PATH ?? "./data/drip-sense.db",
    ingestMode,
    simulatorEnabled: (env.SIMULATOR_ENABLED ?? (ingestMode !== "mqtt" ? "true" : "false")) === "true",
    simulatorSpeed: Math.max(1, Math.min(120, Number(env.SIMULATOR_SPEED ?? 1))),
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
