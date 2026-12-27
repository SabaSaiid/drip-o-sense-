import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { CadViewer3D } from "@/components/CadViewer3D";

export const metadata: Metadata = {
  title: "3D Hardware & Schematic Fixes",
  description: "Interactive STL CAD viewer for Drip-Sense monitor enclosure plus required schematic corrections before wiring.",
};

const SCHEMATIC_FIXES = [
  {
    problem: "Buzzer transistor collector tied to VCC, buzzer across supply",
    effect: "Buzzer always on; transistor shorts supply when switched",
    fix: "Wire buzzer between VCC and collector; emitter to ground",
  },
  {
    problem: "Servo capacitors tied to PWM signal line",
    effect: "Destroys PWM control signal",
    fix: "Connect decoupling caps strictly between servo VCC and GND (clamp excluded from MVP)",
  },
  {
    problem: "MP1584 buck fed from 5 V through a diode",
    effect: "Cannot regulate a 5 V rail",
    fix: "Use higher input voltage, boost topology, or dedicated charger/power-path IC",
  },
  {
    problem: "AMS1117 regulator from ~4.6 V",
    effect: "Insufficient headroom; ESP32 resets during Wi-Fi TX spikes",
    fix: "Use a true low-dropout regulator with adequate peak current",
  },
  {
    problem: "BOM states ~₹2,800",
    effect: "Listed items add up to ₹1,850 and omit the OLED display",
    fix: "Reprice from written supplier quotes before committing",
  },
];

export default function HardwarePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">3D Concept CAD & Hardware Notes</h1>
        <p className="mt-2 max-w-3xl text-sm text-[var(--ds-text-muted)]">
          Monitor-only enclosure generated from <code className="font-mono">hardware/cad/generate.py</code>. The IV bag
          hangs from the load cell&apos;s free end so the plastic case carries none of its weight.
        </p>
        <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Nominal concept dimensions only. Never hang a real IV bag on 3D-printed hooks — use metal load-bearing hooks.
        </div>
      </div>

      <CadViewer3D />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="site-card overflow-hidden p-3">
          <img src="/assets/render-assembled.png" alt="Assembled 3D concept render" className="w-full rounded-lg bg-slate-950 object-contain" />
          <div className="mt-2 px-1 text-xs text-[var(--ds-text-muted)]">Assembled CAD concept render (`docs/assets/render-assembled.png`)</div>
        </div>
        <div className="site-card overflow-hidden p-3">
          <img src="/assets/render-exploded.png" alt="Exploded 3D concept render" className="w-full rounded-lg bg-slate-950 object-contain" />
          <div className="mt-2 px-1 text-xs text-[var(--ds-text-muted)]">Exploded CAD concept render (`docs/assets/render-exploded.png`)</div>
        </div>
      </div>

      {/* Required Schematic Fixes */}
      <section className="site-card overflow-x-auto p-6">
        <h2 className="text-xl font-bold">Concept Deck Schematic Fixes Required Before Wiring</h2>
        <p className="mt-1 text-xs text-[var(--ds-text-muted)]">
          Do not build from the original concept slide deck diagrams without applying these corrections (`README.md`).
        </p>
        <table className="mt-4 w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-[var(--ds-border)] text-[11px] uppercase tracking-wider text-[var(--ds-text-subtle)]">
            <tr>
              <th className="py-2 pr-4">Problem</th>
              <th className="py-2 pr-4">Effect</th>
              <th className="py-2">Required Fix</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ds-border)]">
            {SCHEMATIC_FIXES.map((row) => (
              <tr key={row.problem}>
                <td className="py-3 pr-4 font-semibold">{row.problem}</td>
                <td className="py-3 pr-4 text-[var(--ds-crit)]">{row.effect}</td>
                <td className="py-3 text-[var(--ds-ok)]">{row.fix}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
