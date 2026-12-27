import { z } from "zod";

export const UserRoleSchema = z.enum(["nurse", "admin"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const AlarmTypeSchema = z.enum([
  "nearly_empty",
  "nearly_empty_critical",
  "no_flow",
  "fast_flow",
  "low_battery",
  "sensor_fault",
  "disturbed",
]);
export type AlarmType = z.infer<typeof AlarmTypeSchema>;

export const AlarmSeveritySchema = z.enum(["critical", "warning", "info"]);
export type AlarmSeverity = z.infer<typeof AlarmSeveritySchema>;

export const DeviceStateSchema = z.enum([
  "idle",
  "normal",
  "disturbed",
  "nearly_empty",
  "nearly_empty_critical",
  "no_flow",
  "fast_flow",
  "sensor_fault",
  "offline",
]);
export type DeviceState = z.infer<typeof DeviceStateSchema>;

// Exact MQTT payloads from docs/API.md
export const MqttStatePayloadSchema = z.object({
  v: z.literal(1),
  at: z.number().int().nonnegative(),
  volumeMl: z.number().min(-50).max(5000),
  rateMlH: z.number().min(0).max(2000).nullable(),
  minutesLeft: z.number().min(0).max(10000).nullable(),
  state: DeviceStateSchema,
  battery: z.number().min(0).max(100),
});
export type MqttStatePayload = z.infer<typeof MqttStatePayloadSchema>;

export const MqttAlarmPayloadSchema = z.object({
  v: z.literal(1),
  seq: z.number().int().positive(),
  type: AlarmTypeSchema,
  at: z.number().int().nonnegative(),
  active: z.boolean(),
});
export type MqttAlarmPayload = z.infer<typeof MqttAlarmPayloadSchema>;

export const MqttStatusPayloadSchema = z.object({
  online: z.boolean(),
});
export type MqttStatusPayload = z.infer<typeof MqttStatusPayloadSchema>;

export const MqttConfigPayloadSchema = z.object({
  v: z.literal(1),
  profile: z.string().min(1).max(64),
  expectedMlH: z.number().min(5).max(1200).nullable(),
  lowMl: z.number().min(20).max(250),
});
export type MqttConfigPayload = z.infer<typeof MqttConfigPayloadSchema>;

// HTTP Auth & User
export const LoginRequestSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserSummarySchema = z.object({
  id: z.number().int().positive(),
  username: z.string(),
  role: UserRoleSchema,
  disabledAt: z.number().int().nullable(),
});
export type UserSummary = z.infer<typeof UserSummarySchema>;

// Container Profiles
export const ContainerProfileSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1).max(80),
  nominalMl: z.number().positive().max(3000),
  emptyGrams: z.number().min(0).max(1500),
  densityGPerMl: z.number().min(0.8).max(1.5),
});
export type ContainerProfile = z.infer<typeof ContainerProfileSchema>;

export const CreateContainerProfileSchema = ContainerProfileSchema.omit({ id: true });
export type CreateContainerProfile = z.infer<typeof CreateContainerProfileSchema>;

// Devices
export const DeviceSchema = z.object({
  id: z.number().int().positive(),
  serial: z.string().min(2).max(64),
  mqttUsername: z.string().min(2).max(64),
  firmwareVersion: z.string().min(1).max(32),
  calibrationFactor: z.number().positive(),
  calibratedAt: z.number().int().nullable(),
  lastSeenAt: z.number().int().nullable(),
});
export type Device = z.infer<typeof DeviceSchema>;

export const CreateDeviceSchema = z.object({
  serial: z.string().trim().min(2).max(64),
  mqttUsername: z.string().trim().min(2).max(64),
  firmwareVersion: z.string().trim().min(1).max(32).default("0.1.0-dev"),
  calibrationFactor: z.number().positive().max(10000).default(420.0),
});
export type CreateDevice = z.infer<typeof CreateDeviceSchema>;

export const UpdateDeviceCalibrationSchema = z.object({
  calibrationFactor: z.number().positive().max(10000),
});
export type UpdateDeviceCalibration = z.infer<typeof UpdateDeviceCalibrationSchema>;

// Alarms
export const AlarmRecordSchema = z.object({
  id: z.number().int().positive(),
  deviceId: z.number().int().positive(),
  deviceSerial: z.string().optional(),
  bedId: z.number().int().positive().nullable().optional(),
  bedLabel: z.string().nullable().optional(),
  infusionId: z.number().int().positive().nullable(),
  seq: z.number().int().positive(),
  type: AlarmTypeSchema,
  severity: AlarmSeveritySchema,
  raisedAt: z.number().int(),
  clearedAt: z.number().int().nullable(),
  ackedAt: z.number().int().nullable(),
  ackedBy: z.number().int().nullable(),
  ackedByUsername: z.string().nullable().optional(),
});
export type AlarmRecord = z.infer<typeof AlarmRecordSchema>;

// Bed layout (additive floorplan coordinates)
export const BedLayoutSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  zone: z.string().trim().min(1).max(32).default("Ward A"),
});
export type BedLayout = z.infer<typeof BedLayoutSchema>;

// Live Bed Snapshot
export const BedSnapshotSchema = z.object({
  id: z.number().int().positive(),
  label: z.string(),
  zone: z.string(),
  layoutX: z.number(),
  layoutY: z.number(),
  device: DeviceSchema.nullable(),
  online: z.boolean(),
  battery: z.number().min(0).max(100).nullable(),
  state: DeviceStateSchema,
  volumeMl: z.number().nullable(),
  nominalMl: z.number().nullable(),
  rateMlH: z.number().nullable(),
  expectedMlH: z.number().nullable(),
  minutesLeft: z.number().nullable(),
  infusion: z
    .object({
      id: z.number().int().positive(),
      profileId: z.number().int().positive(),
      profileName: z.string(),
      nominalMl: z.number(),
      expectedMlH: z.number().nullable(),
      startedAt: z.number().int(),
    })
    .nullable(),
  activeAlarms: z.array(AlarmRecordSchema),
  lastReadingAt: z.number().int().nullable(),
  simulated: z.boolean().default(false),
});
export type BedSnapshot = z.infer<typeof BedSnapshotSchema>;

// Infusion commands
export const StartInfusionSchema = z.object({
  profileId: z.number().int().positive(),
  expectedMlH: z.number().min(5).max(1200).nullable().optional(),
});
export type StartInfusion = z.infer<typeof StartInfusionSchema>;

// Readings time-series
export const ReadingPointSchema = z.object({
  at: z.number().int(),
  volumeMl: z.number(),
  rateMlH: z.number().nullable(),
  state: DeviceStateSchema,
});
export type ReadingPoint = z.infer<typeof ReadingPointSchema>;

// Analytics summary
export const AnalyticsSummarySchema = z.object({
  from: z.number().int(),
  to: z.number().int(),
  totalAlarms: z.number().int().nonnegative(),
  activeAlarms: z.number().int().nonnegative(),
  unackedAlarms: z.number().int().nonnegative(),
  meanTimeToAckSec: z.number().nullable(),
  alarmsPerBedPerDay: z.number().nonnegative(),
  disturbedCount: z.number().int().nonnegative(),
  byType: z.record(z.string(), z.number().int().nonnegative()),
  hourlyHeatmap: z.array(
    z.object({
      hour: z.number().int().min(0).max(23),
      bedLabel: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
});
export type AnalyticsSummary = z.infer<typeof AnalyticsSummarySchema>;

// Audit Log
export const AuditLogEntrySchema = z.object({
  id: z.number().int().positive(),
  at: z.number().int(),
  userId: z.number().int().nullable(),
  username: z.string().nullable(),
  action: z.string(),
  detail: z.string(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

// SSE Event envelope
export const SseEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bed.updated"), bed: BedSnapshotSchema }),
  z.object({ type: z.literal("alarm.updated"), alarm: AlarmRecordSchema }),
  z.object({ type: z.literal("heartbeat"), at: z.number().int() }),
  z.object({
    type: z.literal("sim.speed"),
    speed: z.number().min(1).max(120),
    enabled: z.boolean(),
  }),
]);
export type SseEvent = z.infer<typeof SseEventSchema>;

// Dev-only simulator commands
export const SimActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set_volume"), bedId: z.number().int().positive(), volumeMl: z.number().min(0).max(3000) }),
  z.object({ action: z.literal("block_flow"), bedId: z.number().int().positive() }),
  z.object({ action: z.literal("surge_flow"), bedId: z.number().int().positive(), multiplier: z.number().min(1.5).max(4).default(2.2) }),
  z.object({ action: z.literal("restore_flow"), bedId: z.number().int().positive() }),
  z.object({ action: z.literal("bump"), bedId: z.number().int().positive() }),
  z.object({ action: z.literal("toggle_wifi"), bedId: z.number().int().positive(), online: z.boolean() }),
  z.object({ action: z.literal("set_battery"), bedId: z.number().int().positive(), battery: z.number().min(0).max(100) }),
  z.object({ action: z.literal("sensor_fault"), bedId: z.number().int().positive(), active: z.boolean() }),
  z.object({ action: z.literal("refill"), bedId: z.number().int().positive() }),
  z.object({ action: z.literal("set_speed"), speed: z.number().min(1).max(120) }),
]);
export type SimAction = z.infer<typeof SimActionSchema>;

// Bed management
export const CreateBedSchema = z.object({
  label: z.string().trim().min(1).max(32),
  zone: z.string().trim().min(1).max(32).default("Ward A"),
  deviceId: z.number().int().positive().nullable().optional(),
});
export type CreateBed = z.infer<typeof CreateBedSchema>;

export const UpdateBedSchema = z.object({
  label: z.string().trim().min(1).max(32).optional(),
  zone: z.string().trim().min(1).max(32).optional(),
  deviceId: z.number().int().positive().nullable().optional(),
});
export type UpdateBed = z.infer<typeof UpdateBedSchema>;

export const CreateUserSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(8).max(256),
  role: UserRoleSchema,
});
export type CreateUser = z.infer<typeof CreateUserSchema>;

// Severity helper shared across apps
export function alarmSeverity(type: AlarmType): AlarmSeverity {
  switch (type) {
    case "nearly_empty_critical":
    case "no_flow":
    case "sensor_fault":
      return "critical";
    case "nearly_empty":
    case "fast_flow":
    case "low_battery":
      return "warning";
    case "disturbed":
      return "info";
  }
}

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
