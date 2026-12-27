import { ALARM_LABEL, formatElapsed } from "@drip-sense/ui";
import type { AlarmRecord } from "@drip-sense/contracts";
import { CheckCircle2, Download, Printer } from "lucide-react";
import { useState } from "react";

export interface AlarmsViewProps {
  alarms: AlarmRecord[];
  onAck: (id: number) => Promise<void>;
}

export function AlarmsView({ alarms, onAck }: AlarmsViewProps) {
  const [filter, setFilter] = useState<"all" | "active" | "unacked">("all");

  const visible = alarms.filter((a) => {
    if (filter === "active") return a.clearedAt === null;
    if (filter === "unacked") return a.ackedAt === null;
    return true;
  });

  function exportCsv() {
    const headers = ["id", "bed", "device", "type", "severity", "raised_at_iso", "cleared_at_iso", "acked_by", "response_sec"];
    const rows = visible.map((a) => [
      a.id,
      a.bedLabel ?? "",
      a.deviceSerial ?? "",
      a.type,
      a.severity,
      new Date(a.raisedAt).toISOString(),
      a.clearedAt ? new Date(a.clearedAt).toISOString() : "",
      a.ackedByUsername ?? "",
      a.ackedAt ? Math.round((a.ackedAt - a.raisedAt) / 1000) : "",
    ]);
    const csvCell = (val: unknown) => {
      const s = String(val ?? "");
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const csv = [headers.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `drip-sense-alarms-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {(["all", "active", "unacked"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setFilter(k)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                filter === k
                  ? "bg-[var(--ds-accent)] text-white"
                  : "border border-[var(--ds-border)] bg-[var(--ds-surface)] text-[var(--ds-text-muted)]"
              }`}
            >
              {k} ({k === "all" ? alarms.length : k === "active" ? alarms.filter((a) => a.clearedAt === null).length : alarms.filter((a) => a.ackedAt === null).length})
            </button>
          ))}
        </div>
        <div className="no-print flex gap-2">
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ds-surface-muted)]"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ds-surface-muted)]"
          >
            <Printer className="h-3.5 w-3.5" /> Print Shift Log
          </button>
        </div>
      </div>

      <div className="ds-card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[var(--ds-border)] bg-[var(--ds-surface-muted)] text-[11px] uppercase tracking-wider text-[var(--ds-text-subtle)]">
            <tr>
              <th className="px-4 py-2.5">Bed</th>
              <th className="px-4 py-2.5">Alarm</th>
              <th className="px-4 py-2.5">Severity</th>
              <th className="px-4 py-2.5">Raised</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">Response</th>
              <th className="no-print px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ds-border)]">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-[var(--ds-text-muted)]">
                  No matching alarms recorded.
                </td>
              </tr>
            ) : (
              visible.map((a) => (
                <tr key={a.id} className="hover:bg-[var(--ds-surface-muted)]/60">
                  <td className="px-4 py-2.5 font-semibold">{a.bedLabel ?? a.deviceSerial}</td>
                  <td className="px-4 py-2.5">{ALARM_LABEL[a.type]}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                        a.severity === "critical"
                          ? "bg-[var(--ds-crit-soft)] text-[var(--ds-crit)]"
                          : a.severity === "warning"
                            ? "bg-[var(--ds-warn-soft)] text-[var(--ds-warn)]"
                            : "bg-[var(--ds-disturbed-soft)] text-[var(--ds-disturbed)]"
                      }`}
                    >
                      {a.severity}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs ds-tabular">
                    {new Date(a.raisedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    {a.clearedAt ? (
                      <span className="text-[var(--ds-text-muted)]">Cleared</span>
                    ) : (
                      <span className="font-semibold text-[var(--ds-crit)]">Active</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs ds-tabular">
                    {a.ackedAt ? formatElapsed(a.ackedAt - a.raisedAt) : "—"}
                  </td>
                  <td className="no-print px-4 py-2.5 text-right">
                    {a.ackedAt ? (
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--ds-ok)]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> {a.ackedByUsername ?? "Acked"}
                      </span>
                    ) : (
                      <button
                        onClick={() => void onAck(a.id)}
                        className="rounded-md bg-[var(--ds-accent)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[var(--ds-accent-hover)]"
                      >
                        Acknowledge
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-[var(--ds-text-subtle)]">
        Zero patient identifiers stored or exported. Acknowledgement updates the central ward log only; bedside device alarms stay independent.
      </p>
    </div>
  );
}
