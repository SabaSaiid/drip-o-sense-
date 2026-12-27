"use client";

import type { MqttStatePayload } from "@drip-sense/contracts";
import { SimulatedDripDevice } from "@drip-sense/sim-core";
import { IVBagSVG, OLEDMirror, formatEta, formatRate, formatVolume } from "@drip-sense/ui";
import { RotateCcw, Wifi, WifiOff, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function HeroSimulator() {
  const devRef = useRef<SimulatedDripDevice | null>(null);
  const [snap, setSnap] = useState<MqttStatePayload>({
    v: 1,
    at: 0,
    volumeMl: 365,
    rateMlH: 100,
    minutesLeft: 219,
    state: "normal",
    battery: 88,
  });
  const [online, setOnline] = useState(true);
  const [rateSetting, setRateSetting] = useState(100);

  useEffect(() => {
    const dev = new SimulatedDripDevice(
      {
        serial: "DS-PREVIEW",
        bedLabel: "B-01",
        nominalMl: 500,
        expectedMlH: 100,
        initialVolumeMl: 365,
        actualRateMlH: 100,
        battery: 88,
      },
      Date.now(),
      7,
    );
    devRef.current = dev;
    const id = setInterval(() => {
      const out = dev.step(15_000, Date.now()); // 15× time-lapse so visitors see fluid drop smoothly
      setOnline(out.online);
      if (out.statePayload) setSnap(out.statePayload);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  function updateRate(val: number) {
    setRateSetting(val);
    if (!devRef.current) return;
    if (val === 0) devRef.current.blockFlow();
    else if (val > 150) devRef.current.surgeFlow(val / 100);
    else {
      devRef.current.restoreFlow();
      devRef.current.actualRateMlH = val;
      devRef.current.setVolume(devRef.current.volumeMl);
    }
  }

  return (
    <div className="site-card p-5 shadow-xl">
      <div className="mb-3 flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ds-accent)]">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          Live Client-Side Simulation (15×)
        </span>
        <span className="font-mono text-[10px] text-[var(--ds-text-subtle)]">
          packages/sim-core
        </span>
      </div>

      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[auto_1fr]">
        <div className="flex justify-center rounded-xl bg-[var(--ds-surface-muted)] p-4">
          <IVBagSVG
            volumeMl={snap.volumeMl}
            nominalMl={500}
            rateMlH={snap.rateMlH}
            state={online ? snap.state : "offline"}
            size="lg"
          />
        </div>
        <div className="space-y-3">
          <OLEDMirror
            bedLabel="B-01"
            volumeMl={snap.volumeMl}
            rateMlH={snap.rateMlH}
            minutesLeft={snap.minutesLeft}
            battery={snap.battery}
            online={online}
            state={online ? snap.state : "offline"}
          />
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--ds-surface-muted)] p-2.5 text-center ds-tabular">
            <div>
              <div className="text-[10px] text-[var(--ds-text-subtle)]">Volume</div>
              <div className="font-mono text-xs font-bold">{formatVolume(snap.volumeMl)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--ds-text-subtle)]">Flow</div>
              <div className="font-mono text-xs font-bold">{formatRate(snap.rateMlH)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--ds-text-subtle)]">ETA</div>
              <div className="font-mono text-xs font-bold">{formatEta(snap.minutesLeft)}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3 border-t border-[var(--ds-border)] pt-3">
        <label className="block text-xs">
          <span className="flex justify-between text-[var(--ds-text-muted)]">
            <span>Simulated Drip Rate</span>
            <span className="font-mono font-semibold ds-tabular">{rateSetting} mL/h</span>
          </span>
          <input
            type="range"
            min={0}
            max={240}
            step={10}
            value={rateSetting}
            onChange={(e) => updateRate(Number(e.target.value))}
            className="mt-1.5 w-full accent-[var(--ds-accent)]"
          />
        </label>

        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => devRef.current?.triggerBump()}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--ds-border)] px-2.5 py-1 font-medium hover:bg-[var(--ds-surface-muted)]"
          >
            <Zap className="h-3 w-3 text-violet-500" /> Bump Stand
          </button>
          <button
            type="button"
            onClick={() => devRef.current?.setVolume(16)}
            className="rounded-md border border-[var(--ds-border)] px-2.5 py-1 font-medium hover:bg-[var(--ds-surface-muted)]"
          >
            Drop to 16 mL
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !online;
              setOnline(next);
              devRef.current?.setOnline(next);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--ds-border)] px-2.5 py-1 font-medium hover:bg-[var(--ds-surface-muted)]"
          >
            {online ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
            {online ? "Cut Wi-Fi" : "Restore Wi-Fi"}
          </button>
          <button
            type="button"
            onClick={() => {
              devRef.current?.refill();
              devRef.current?.restoreFlow();
              setRateSetting(100);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--ds-border)] px-2.5 py-1 font-medium hover:bg-[var(--ds-surface-muted)]"
          >
            <RotateCcw className="h-3 w-3" /> Refill
          </button>
        </div>
      </div>
    </div>
  );
}
