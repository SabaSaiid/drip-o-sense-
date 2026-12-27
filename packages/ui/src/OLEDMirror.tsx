import type { DeviceState } from "@drip-sense/contracts";

export interface OLEDMirrorProps {
  bedLabel: string;
  volumeMl: number | null;
  rateMlH: number | null;
  minutesLeft: number | null;
  battery: number | null;
  online: boolean;
  state: DeviceState;
}

export function OLEDMirror({
  bedLabel,
  volumeMl,
  rateMlH,
  minutesLeft,
  battery,
  online,
  state,
}: OLEDMirrorProps) {
  const isCrit =
    state === "nearly_empty_critical" ||
    state === "no_flow" ||
    state === "sensor_fault";
  const isWarn = state === "nearly_empty" || state === "fast_flow";
  const accent = isCrit
    ? "text-red-400"
    : isWarn
      ? "text-amber-300"
      : state === "disturbed"
        ? "text-violet-300"
        : state === "offline" || state === "idle"
          ? "text-slate-400"
          : "text-cyan-300";
  const etaTotalMin = minutesLeft !== null && Number.isFinite(minutesLeft) ? Math.max(0, Math.round(minutesLeft)) : null;

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 shadow-inner">
      <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
        <span>{bedLabel} · OLED 128×64</span>
        <span>
          {online ? "WiFi●" : "WiFi○"} · {battery !== null ? `${Math.round(battery)}%` : "--"}
        </span>
      </div>
      <div className="rounded-md border border-slate-800 bg-black px-3 py-2.5 leading-tight">
        <div className="flex items-baseline justify-between">
          <span className={`text-xl font-bold tracking-tight ds-tabular ${accent}`}>
            {volumeMl !== null ? `${Math.max(0, Math.round(volumeMl))} mL` : "--- mL"}
          </span>
          <span className={`text-[10px] font-semibold uppercase ${accent}`}>
            {state.replaceAll("_", " ")}
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-300 ds-tabular">
          <span>{rateMlH !== null ? `${Math.round(rateMlH)} mL/h` : "-- mL/h"}</span>
          <span>
            ETA:{" "}
            {etaTotalMin !== null
              ? etaTotalMin < 60
                ? `${etaTotalMin}m`
                : etaTotalMin % 60 === 0
                  ? `${Math.floor(etaTotalMin / 60)}h`
                  : `${Math.floor(etaTotalMin / 60)}h${etaTotalMin % 60}m`
              : "--"}
          </span>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-400">
        <span
          className={`inline-block h-2 w-2 rounded-full ${
            isCrit
              ? "bg-red-500 animate-pulse"
              : isWarn
                ? "bg-amber-400"
                : state === "normal"
                  ? "bg-emerald-400"
                  : "bg-slate-600"
          }`}
        />
        <span>{isCrit ? "Buzzer: ACTIVE (local)" : isWarn ? "Buzzer: Chirp (local)" : "Buzzer: Standby"}</span>
      </div>
    </div>
  );
}
