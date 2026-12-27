"use client";

import type { DeviceState } from "@drip-sense/contracts";
import { DEFAULT_WARD_PRESETS, SimulatedDripDevice } from "@drip-sense/sim-core";
import { IVBagSVG, OLEDMirror, STATE_META, formatEta, formatRate, formatVolume } from "@drip-sense/ui";
import { RotateCcw, Wifi, WifiOff, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface SandboxBed {
  serial: string;
  bedLabel: string;
  nominalMl: number;
  volumeMl: number;
  rateMlH: number | null;
  minutesLeft: number | null;
  battery: number;
  online: boolean;
  state: DeviceState;
}

export function SandboxWard() {
  const devsRef = useRef<Array<{ label: string; dev: SimulatedDripDevice }>>([]);
  const speedRef = useRef<number>(20);
  const [beds, setBeds] = useState<SandboxBed[]>([]);
  const [selected, setSelected] = useState<string>("DS-001");
  const [speed, setSpeed] = useState<number>(20);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    const now = Date.now();
    const list = DEFAULT_WARD_PRESETS.slice(0, 8).map((p, idx) => ({
      label: p.bedLabel,
      dev: new SimulatedDripDevice(p, now, 300 + idx * 19),
    }));
    devsRef.current = list;

    const tick = (dtMs: number) => {
      const next: SandboxBed[] = list.map(({ label, dev }) => {
        const out = dev.step(dtMs, Date.now());
        return {
          serial: dev.serial,
          bedLabel: label,
          nominalMl: dev.nominalMl,
          volumeMl: out.statePayload?.volumeMl ?? dev.volumeMl,
          rateMlH: out.statePayload?.rateMlH ?? null,
          minutesLeft: out.statePayload?.minutesLeft ?? null,
          battery: Math.round(dev.battery),
          online: dev.online,
          state: dev.online ? (out.statePayload?.state ?? "normal") : "offline",
        };
      });
      next.sort((a, b) => STATE_META[a.state].rank - STATE_META[b.state].rank);
      setBeds(next);
    };

    tick(1000);
    const id = setInterval(() => tick(1000 * speedRef.current), 1200);
    return () => clearInterval(id);
  }, []);

  const activeEntry = devsRef.current.find((x) => x.dev.serial === selected);
  const activeBed = beds.find((b) => b.serial === selected) ?? beds[0];

  function act(fn: (d: SimulatedDripDevice) => void) {
    if (!activeEntry) return;
    fn(activeEntry.dev);
    const out = activeEntry.dev.step(500, Date.now());
    setBeds((prev) =>
      prev
        .map((b) =>
          b.serial === activeEntry.dev.serial
            ? {
                ...b,
                volumeMl: out.statePayload?.volumeMl ?? activeEntry.dev.volumeMl,
                rateMlH: out.statePayload?.rateMlH ?? null,
                minutesLeft: out.statePayload?.minutesLeft ?? null,
                battery: Math.round(activeEntry.dev.battery),
                online: activeEntry.dev.online,
                state: activeEntry.dev.online ? (out.statePayload?.state ?? "normal") : "offline",
              }
            : b,
        )
        .sort((a, b) => STATE_META[a.state].rank - STATE_META[b.state].rank),
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
        <span className="inline-flex items-center gap-1.5">
          <Zap className="h-4 w-4" /> Browser-only sandbox powered by <code className="font-mono">@drip-sense/sim-core</code> — synthetic data, zero backend required.
        </span>
        <div className="flex items-center gap-1.5">
          <span>Speed:</span>
          {[1, 10, 20, 60].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              className={`rounded px-2 py-0.5 font-mono font-semibold ${
                speed === s ? "bg-amber-600 text-white" : "bg-[var(--ds-surface)]/80"
              }`}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {beds.map((bed) => {
            const meta = STATE_META[bed.state];
            const isSel = bed.serial === selected;
            return (
              <button
                key={bed.serial}
                type="button"
                onClick={() => setSelected(bed.serial)}
                className={`site-card flex flex-col justify-between border-2 p-4 text-left transition-all ${
                  isSel ? "ring-2 ring-[var(--ds-accent)] ring-offset-2 ring-offset-[var(--ds-bg)]" : ""
                } ${
                  meta.tone === "critical"
                    ? "border-[var(--ds-crit-border)] ds-crit-pulse"
                    : meta.tone === "warning"
                      ? "border-[var(--ds-warn-border)]"
                      : meta.tone === "offline"
                        ? "border-dashed border-[var(--ds-offline)]"
                        : "border-[var(--ds-border)]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold">{bed.bedLabel}</span>
                  <span className="rounded-full bg-[var(--ds-surface-muted)] px-2 py-0.5 text-[10px] font-semibold">
                    {meta.symbol} {meta.shortLabel}
                  </span>
                </div>
                <div className="my-3 flex items-center gap-3">
                  <IVBagSVG
                    volumeMl={bed.volumeMl}
                    nominalMl={bed.nominalMl}
                    rateMlH={bed.rateMlH}
                    state={bed.state}
                    size="sm"
                  />
                  <div className="ds-tabular">
                    <div className="font-mono text-xl font-bold">{formatVolume(bed.volumeMl)}</div>
                    <div className="text-[11px] text-[var(--ds-text-muted)]">{formatRate(bed.rateMlH)}</div>
                    <div className="text-[11px] font-semibold text-[var(--ds-text-subtle)]">
                      ETA {formatEta(bed.minutesLeft)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[10px] text-[var(--ds-text-subtle)] ds-tabular">
                  <span className="inline-flex items-center gap-1">
                    {bed.online ? <Wifi className="h-3 w-3 text-emerald-500" /> : <WifiOff className="h-3 w-3" />}
                    {bed.serial}
                  </span>
                  <span>{bed.battery}%</span>
                </div>
              </button>
            );
          })}
        </div>

        {activeBed && (
          <div className="site-card h-fit space-y-4 p-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ds-text-subtle)]">
                Selected Bed Inspector
              </div>
              <h3 className="mt-0.5 text-xl font-bold">{activeBed.bedLabel} ({activeBed.serial})</h3>
            </div>

            <OLEDMirror
              bedLabel={activeBed.bedLabel}
              volumeMl={activeBed.volumeMl}
              rateMlH={activeBed.rateMlH}
              minutesLeft={activeBed.minutesLeft}
              battery={activeBed.battery}
              online={activeBed.online}
              state={activeBed.state}
            />

            <div className="space-y-2 text-xs">
              <div className="font-semibold text-[var(--ds-text-muted)]">Inject Fault / Event</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" onClick={() => act((d) => d.setVolume(45))} className="rounded-md border border-[var(--ds-border)] py-1.5 hover:bg-[var(--ds-surface-muted)]">Low (45 mL)</button>
                <button type="button" onClick={() => act((d) => d.setVolume(14))} className="rounded-md border border-[var(--ds-border)] py-1.5 hover:bg-[var(--ds-surface-muted)]">Critical (14 mL)</button>
                <button type="button" onClick={() => act((d) => d.blockFlow())} className="rounded-md border border-[var(--ds-border)] py-1.5 hover:bg-[var(--ds-surface-muted)]">Block Flow</button>
                <button type="button" onClick={() => act((d) => d.surgeFlow(2.2))} className="rounded-md border border-[var(--ds-border)] py-1.5 hover:bg-[var(--ds-surface-muted)]">Surge 2.2×</button>
                <button type="button" onClick={() => act((d) => d.triggerBump())} className="rounded-md border border-[var(--ds-border)] py-1.5 hover:bg-[var(--ds-surface-muted)]">Bump Stand</button>
                <button type="button" onClick={() => act((d) => d.setOnline(!d.online))} className="rounded-md border border-[var(--ds-border)] py-1.5 hover:bg-[var(--ds-surface-muted)]">{activeBed.online ? "Cut Wi-Fi" : "Restore Wi-Fi"}</button>
                <button type="button" onClick={() => act((d) => d.setSensorFault(!d.sensorFault))} className="rounded-md border border-[var(--ds-border)] py-1.5 hover:bg-[var(--ds-surface-muted)]">Sensor Fault</button>
                <button type="button" onClick={() => act((d) => { d.refill(); d.restoreFlow(); })} className="inline-flex items-center justify-center gap-1 rounded-md bg-[var(--ds-accent)] py-1.5 font-semibold text-white hover:bg-[var(--ds-accent-hover)]">
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
