import type { AnalyticsSummary, BedSnapshot } from "@drip-sense/contracts";
import { ALARM_LABEL, formatEta, formatVolume } from "@drip-sense/ui";
import { Printer } from "lucide-react";
import { useMemo } from "react";
import { EChartBox } from "./EChartBox.js";

export interface AnalyticsViewProps {
  summary: AnalyticsSummary | undefined;
  beds: BedSnapshot[];
  nightMode: boolean;
}

export function AnalyticsView({ summary, beds, nightMode }: AnalyticsViewProps) {
  const textColor = nightMode ? "#cbd5e1" : "#334155";
  const gridColor = nightMode ? "rgba(148,163,184,0.14)" : "rgba(15,23,42,0.08)";

  const byTypeOption = useMemo(() => {
    const entries = Object.entries(summary?.byType ?? {});
    return {
      grid: { top: 20, right: 16, bottom: 52, left: 40 },
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: entries.map(([k]) => ALARM_LABEL[k as keyof typeof ALARM_LABEL] ?? k),
        axisLabel: { color: textColor, fontSize: 10, rotate: 18 },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        axisLabel: { color: textColor, fontSize: 10 },
        splitLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          type: "bar",
          data: entries.map(([, v]) => v),
          itemStyle: { color: "#0ea5e9", borderRadius: [6, 6, 0, 0] },
        },
      ],
    };
  }, [summary, textColor, gridColor]);

  const heatmapOption = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
    const bedLabels = Array.from(new Set(beds.map((b) => b.label))).sort();
    const data = (summary?.hourlyHeatmap ?? []).map((cell) => [
      cell.hour,
      bedLabels.indexOf(cell.bedLabel),
      cell.count,
    ]).filter((d) => d[1]! >= 0);

    return {
      grid: { top: 18, right: 18, bottom: 32, left: 52 },
      tooltip: {
        position: "top",
        renderMode: "richText",
        formatter: (p: { value: [number, number, number] }) =>
          `${bedLabels[p.value[1]]} @ ${hours[p.value[0]]}: ${p.value[2]} alarm(s)`,
      },
      xAxis: {
        type: "category",
        data: hours,
        axisLabel: { color: textColor, fontSize: 9, interval: 2 },
      },
      yAxis: {
        type: "category",
        data: bedLabels,
        axisLabel: { color: textColor, fontSize: 10 },
      },
      visualMap: {
        min: 0,
        max: Math.max(3, ...data.map((d) => d[2] ?? 0)),
        show: false,
        inRange: {
          color: nightMode
            ? ["#0f172a", "#0369a1", "#f59e0b", "#ef4444"]
            : ["#e2e8f0", "#38bdf8", "#f59e0b", "#dc2626"],
        },
      },
      series: [{ type: "heatmap", data, itemStyle: { borderColor: nightMode ? "#080d14" : "#ffffff", borderWidth: 1 } }],
    };
  }, [summary, beds, nightMode, textColor]);

  const endingSoon = beds
    .filter((b) => b.minutesLeft !== null && b.minutesLeft <= 60)
    .sort((a, b) => (a.minutesLeft ?? 999) - (b.minutesLeft ?? 999));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { label: "Total Alarms (24h)", value: summary?.totalAlarms ?? 0 },
          { label: "Unacknowledged", value: summary?.unackedAlarms ?? 0, warn: (summary?.unackedAlarms ?? 0) > 0 },
          {
            label: "Mean Time to Ack",
            value: summary?.meanTimeToAckSec !== null && summary?.meanTimeToAckSec !== undefined
              ? `${summary.meanTimeToAckSec}s`
              : "—",
          },
          {
            label: "Alarms / Bed / Day",
            value: summary?.alarmsPerBedPerDay ?? 0,
            hint: "MVP target: < 1.0 false",
          },
          { label: "Disturbed Readings", value: summary?.disturbedCount ?? 0 },
        ].map((kpi) => (
          <div key={kpi.label} className="ds-card p-4">
            <div className="text-[11px] font-medium text-[var(--ds-text-subtle)]">{kpi.label}</div>
            <div
              className={`mt-1 font-mono text-2xl font-bold ds-tabular ${
                kpi.warn ? "text-[var(--ds-crit)]" : ""
              }`}
            >
              {kpi.value}
            </div>
            {kpi.hint && (
              <div className="mt-0.5 text-[10px] text-[var(--ds-text-muted)]">{kpi.hint}</div>
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="ds-card p-4">
          <h3 className="mb-2 text-sm font-semibold">Alarms by Type (Last 24 Hours)</h3>
          <EChartBox option={byTypeOption} height={240} />
        </div>
        <div className="ds-card p-4">
          <h3 className="mb-2 text-sm font-semibold">Hour × Bed Alarm Heatmap</h3>
          <EChartBox option={heatmapOption} height={240} />
        </div>
      </div>

      {/* Printable Shift Handover Summary */}
      <div className="ds-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">Shift Handover Summary (Next 60 Minutes)</h3>
            <p className="text-xs text-[var(--ds-text-muted)]">
              Bed labels only — no patient names or identifiers.
            </p>
          </div>
          <button
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 rounded-lg border border-[var(--ds-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ds-surface-muted)]"
          >
            <Printer className="h-3.5 w-3.5" /> Print Handover
          </button>
        </div>
        {endingSoon.length === 0 ? (
          <p className="text-xs text-[var(--ds-text-muted)]">No active bags projected to empty within 60 minutes.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {endingSoon.map((b) => (
              <div key={b.id} className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] p-3 text-xs ds-tabular">
                <div className="flex items-center justify-between font-semibold">
                  <span>{b.label}</span>
                  <span className="text-[var(--ds-warn)]">ETA {formatEta(b.minutesLeft)}</span>
                </div>
                <div className="mt-1 text-[var(--ds-text-muted)]">
                  {formatVolume(b.volumeMl)} left · {b.infusion?.profileName ?? "Unknown profile"}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
