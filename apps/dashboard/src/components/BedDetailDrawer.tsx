import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ALARM_LABEL,
  IVBagSVG,
  OLEDMirror,
  STATE_META,
  formatEta,
  formatRate,
  formatVolume,
} from "@drip-sense/ui";
import type { BedSnapshot, ContainerProfile, SimAction } from "@drip-sense/contracts";
import {
  Activity,
  Battery,
  CheckCircle2,
  Droplets,
  Play,
  Square,
  Wifi,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import { EChartBox } from "./EChartBox.js";

export interface BedDetailDrawerProps {
  bed: BedSnapshot;
  profiles: ContainerProfile[];
  simulatorEnabled: boolean;
  nightMode: boolean;
  onClose: () => void;
  onAck: (alarmId: number) => Promise<void>;
  onSimAction: (action: SimAction) => Promise<void>;
}

export function BedDetailDrawer({
  bed,
  profiles,
  simulatorEnabled,
  nightMode,
  onClose,
  onAck,
  onSimAction,
}: BedDetailDrawerProps) {
  const qc = useQueryClient();
  const [profileId, setProfileId] = useState<number>(profiles[0]?.id ?? 1);
  const [expectedMlH, setExpectedMlH] = useState<string>("100");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (profiles.length > 0 && !profiles.some((p) => p.id === profileId)) {
      setProfileId(profiles[0]!.id);
    }
  }, [profiles, profileId]);

  const readingsQuery = useQuery({
    queryKey: ["readings", bed.id],
    queryFn: () => api.readings(bed.id),
    refetchInterval: 15_000,
  });

  const meta = STATE_META[bed.state];
  const textColor = nightMode ? "#cbd5e1" : "#334155";
  const gridColor = nightMode ? "rgba(148,163,184,0.14)" : "rgba(15,23,42,0.08)";

  const volumeOption = useMemo(() => {
    const pts = readingsQuery.data?.readings ?? [];
    const times = pts.map((p) =>
      new Date(p.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    );
    const vols = pts.map((p) => p.volumeMl);
    return {
      grid: { top: 24, right: 16, bottom: 26, left: 44 },
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: times,
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: "value",
        name: "mL",
        min: 0,
        max: bed.nominalMl ?? undefined,
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: { color: textColor, fontSize: 10 },
        splitLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          name: "Volume (mL)",
          type: "line",
          data: vols,
          smooth: true,
          symbol: "none",
          lineStyle: { color: "#0ea5e9", width: 2.5 },
          areaStyle: { color: "rgba(14,165,233,0.14)" },
          markLine: {
            silent: true,
            symbol: "none",
            data: [
              { yAxis: 50, lineStyle: { color: "#f59e0b", type: "dashed" }, label: { formatter: "50 mL warn", color: "#f59e0b", fontSize: 10 } },
              { yAxis: 20, lineStyle: { color: "#ef4444", type: "dashed" }, label: { formatter: "20 mL crit", color: "#ef4444", fontSize: 10 } },
            ],
          },
        },
      ],
    };
  }, [readingsQuery.data, bed.nominalMl, textColor, gridColor]);

  const rateOption = useMemo(() => {
    const pts = readingsQuery.data?.readings ?? [];
    const times = pts.map((p) =>
      new Date(p.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    );
    const rates = pts.map((p) => p.rateMlH ?? 0);
    const exp = bed.expectedMlH;
    return {
      grid: { top: 24, right: 16, bottom: 26, left: 44 },
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: times,
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: "value",
        name: "mL/h",
        min: 0,
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: { color: textColor, fontSize: 10 },
        splitLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          name: "Flow Rate",
          type: "line",
          data: rates,
          smooth: true,
          symbol: "none",
          lineStyle: { color: "#14b8a6", width: 2.2 },
          markLine: exp
            ? {
                silent: true,
                symbol: "none",
                data: [
                  { yAxis: exp, lineStyle: { color: "#0ea5e9", type: "dotted" }, label: { formatter: `Target ${exp}`, color: "#0ea5e9", fontSize: 10 } },
                  { yAxis: Math.round(exp * 1.5), lineStyle: { color: "#f59e0b", type: "dashed" }, label: { formatter: "1.5× fast", color: "#f59e0b", fontSize: 10 } },
                ],
              }
            : undefined,
        },
      ],
    };
  }, [readingsQuery.data, bed.expectedMlH, textColor, gridColor]);

  async function handleStart() {
    setBusy(true);
    setActionError(null);
    try {
      const rate = Number(expectedMlH);
      await api.startInfusion(bed.id, profileId, Number.isFinite(rate) && rate >= 5 ? rate : null);
      await qc.invalidateQueries({ queryKey: ["beds"] });
      await qc.invalidateQueries({ queryKey: ["readings", bed.id] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to start infusion");
    } finally {
      setBusy(false);
    }
  }

  async function handleEnd() {
    if (!bed.infusion) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.endInfusion(bed.infusion.id);
      await qc.invalidateQueries({ queryKey: ["beds"] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to end infusion");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-label={`Bed ${bed.label} details`}
        className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-[var(--ds-border)] bg-[var(--ds-surface)] p-5 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--ds-border)] pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-2xl font-bold tracking-tight">{bed.label}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  meta.tone === "critical"
                    ? "bg-[var(--ds-crit-soft)] text-[var(--ds-crit)]"
                    : meta.tone === "warning"
                      ? "bg-[var(--ds-warn-soft)] text-[var(--ds-warn)]"
                      : meta.tone === "disturbed"
                        ? "bg-[var(--ds-disturbed-soft)] text-[var(--ds-disturbed)]"
                        : meta.tone === "offline"
                          ? "bg-[var(--ds-offline-soft)] text-[var(--ds-offline)]"
                          : meta.tone === "ok"
                            ? "bg-[var(--ds-ok-soft)] text-[var(--ds-ok)]"
                            : "bg-[var(--ds-surface-muted)] text-[var(--ds-text-muted)]"
                }`}
              >
                {meta.symbol} {meta.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--ds-text-muted)]">
              {bed.zone} · Device {bed.device?.serial ?? "Unassigned"} ·{" "}
              {bed.online ? (
                <span className="inline-flex items-center gap-1 text-[var(--ds-ok)]">
                  <Wifi className="h-3 w-3" /> Online
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[var(--ds-offline)]">
                  <WifiOff className="h-3 w-3" /> Offline
                </span>
              )}{" "}
              ·{" "}
              <span className="inline-flex items-center gap-1 ds-tabular">
                <Battery className="h-3 w-3" /> {bed.battery !== null ? `${Math.round(bed.battery)}%` : "—"}
              </span>
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg border border-[var(--ds-border)] p-1.5 text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Hero Digital Twin + Bedside OLED Mirror */}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-center gap-4 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] p-4">
            <IVBagSVG
              volumeMl={bed.volumeMl}
              nominalMl={bed.nominalMl}
              rateMlH={bed.rateMlH}
              state={bed.state}
              size="lg"
            />
            <div className="space-y-1.5 ds-tabular">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--ds-text-subtle)]">
                  Remaining
                </div>
                <div className="font-mono text-2xl font-bold">{formatVolume(bed.volumeMl)}</div>
                <div className="text-[11px] text-[var(--ds-text-muted)]">
                  {bed.infusion ? bed.infusion.profileName : "No active bag"}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="text-[10px] uppercase text-[var(--ds-text-subtle)]">Flow</div>
                  <div className="font-mono text-sm font-semibold">{formatRate(bed.rateMlH)}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[var(--ds-text-subtle)]">ETA</div>
                  <div className="font-mono text-sm font-semibold">{formatEta(bed.minutesLeft)}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-2">
            <OLEDMirror
              bedLabel={bed.label}
              volumeMl={bed.volumeMl}
              rateMlH={bed.rateMlH}
              minutesLeft={bed.minutesLeft}
              battery={bed.battery}
              online={bed.online}
              state={bed.state}
            />
            <p className="rounded-lg bg-[var(--ds-surface-muted)] px-3 py-1.5 text-[11px] text-[var(--ds-text-muted)]">
              Mirrors bedside ESP32 readout. Hub acknowledgement logs receipt only — it never silences the local buzzer.
            </p>
          </div>
        </div>

        {/* Active Alarms */}
        {bed.activeAlarms.length > 0 && (
          <div className="mt-4 space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ds-text-subtle)]">
              Active Alarms
            </h3>
            {bed.activeAlarms.map((alarm) => (
              <div
                key={alarm.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ds-crit-border)]/40 bg-[var(--ds-crit-soft)] px-3 py-2 text-sm"
              >
                <div>
                  <span className="font-semibold text-[var(--ds-crit)]">
                    {ALARM_LABEL[alarm.type]}
                  </span>
                  <span className="ml-2 text-xs text-[var(--ds-text-muted)] ds-tabular">
                    Raised {new Date(alarm.raisedAt).toLocaleTimeString()}
                  </span>
                </div>
                {alarm.ackedAt ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ds-ok)]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Acked by {alarm.ackedByUsername ?? "staff"}
                  </span>
                ) : (
                  <button
                    onClick={() => void onAck(alarm.id)}
                    className="rounded-md bg-[var(--ds-crit)] px-2.5 py-1 text-xs font-semibold text-white hover:opacity-90"
                  >
                    Acknowledge Log
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Time-Series Charts */}
        <div className="mt-5 grid grid-cols-1 gap-4">
          <div className="rounded-xl border border-[var(--ds-border)] p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
              <Droplets className="h-3.5 w-3.5 text-sky-500" /> Remaining Volume Trend (mL)
            </div>
            <EChartBox option={volumeOption} height={190} />
          </div>
          <div className="rounded-xl border border-[var(--ds-border)] p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
              <Activity className="h-3.5 w-3.5 text-teal-500" /> Flow Rate Trend (mL/h)
            </div>
            <EChartBox option={rateOption} height={170} />
          </div>
        </div>

        {/* Infusion Lifecycle (<30s setup) */}
        <div className="mt-5 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ds-text-subtle)]">
            Infusion Controls (No Patient Names Stored)
          </h3>
          {actionError && (
            <div role="alert" className="mt-2 rounded bg-[var(--ds-crit-soft)] px-3 py-1.5 text-xs text-[var(--ds-crit)]">
              {actionError}
            </div>
          )}
          {bed.infusion ? (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm">
                Running <strong>{bed.infusion.profileName}</strong> · Target{" "}
                <span className="font-mono ds-tabular">
                  {bed.infusion.expectedMlH ? `${bed.infusion.expectedMlH} mL/h` : "unset"}
                </span>
              </div>
              <button
                disabled={busy}
                onClick={() => void handleEnd()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-[var(--ds-crit)] hover:bg-red-500/20 disabled:opacity-50"
              >
                <Square className="h-3.5 w-3.5" /> End Infusion
              </button>
            </div>
          ) : (
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={profileId}
                onChange={(e) => setProfileId(Number(e.target.value))}
                className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface)] px-3 py-2 text-sm"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={5}
                max={1200}
                value={expectedMlH}
                onChange={(e) => setExpectedMlH(e.target.value)}
                placeholder="Expected mL/h"
                className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface)] px-3 py-2 font-mono text-sm ds-tabular"
              />
              <button
                disabled={busy}
                onClick={() => void handleStart()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--ds-accent)] px-3 py-2 text-sm font-semibold text-white hover:bg-[var(--ds-accent-hover)] disabled:opacity-50"
              >
                <Play className="h-4 w-4" /> Start Infusion
              </button>
            </div>
          )}
        </div>

        {/* Dev Simulator Fault Injection */}
        {simulatorEnabled && (
          <div className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <Zap className="h-3.5 w-3.5" /> Simulator Fault Injection (Synthetic Data)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "Drop 45 mL", action: { action: "set_volume", bedId: bed.id, volumeMl: 45 } },
                { label: "Drop 15 mL", action: { action: "set_volume", bedId: bed.id, volumeMl: 15 } },
                { label: "Block Flow", action: { action: "block_flow", bedId: bed.id } },
                { label: "Surge 2.2×", action: { action: "surge_flow", bedId: bed.id, multiplier: 2.2 } },
                { label: "Bump Stand", action: { action: "bump", bedId: bed.id } },
                { label: bed.online ? "Cut Wi-Fi" : "Restore Wi-Fi", action: { action: "toggle_wifi", bedId: bed.id, online: !bed.online } },
                { label: "Low Battery (9%)", action: { action: "set_battery", bedId: bed.id, battery: 9 } },
                { label: "Sensor Fault", action: { action: "sensor_fault", bedId: bed.id, active: bed.state !== "sensor_fault" } },
                { label: "Refill / Restore", action: { action: "refill", bedId: bed.id } },
              ].map((btn) => (
                <button
                  key={btn.label}
                  onClick={() => void onSimAction(btn.action as SimAction)}
                  className="rounded-md border border-amber-600/30 bg-[var(--ds-surface)] px-2.5 py-1 text-[11px] font-medium hover:bg-amber-500/15"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
