import type { Metadata } from "next";
import { Lock, ShieldAlert, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Safety, Privacy & Regulatory Posture",
  description: "Honest regulatory classification notes, ISO 14971 hazard mitigations, and zero-PII privacy architecture for Drip-Sense.",
};

export default function SafetyPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Safety, Privacy & Regulatory Posture</h1>
        <p className="mt-2 text-sm text-[var(--ds-text-muted)]">
          Drip-Sense is an <strong>early-stage, unvalidated prototype</strong>. It is not certified, clinically tested,
          or approved for patient use under CDSCO, FDA, or CE MDR.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <div className="site-card p-5">
          <ShieldAlert className="h-5 w-5 text-amber-500" />
          <h2 className="mt-3 font-bold">Regulatory Notes</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ds-text-muted)]">
            Secondary sources list electronic gravity-flow infusion monitors as <strong>Class C</strong> under India&apos;s
            Medical Device Rules 2017 (US equivalent: 21 CFR 880.2420, Class II). Confirm directly with CDSCO and a
            regulatory consultant. Adding an automatic clamp shifts scope to IEC 60601-2-24 infusion controllers.
          </p>
        </div>

        <div className="site-card p-5">
          <Lock className="h-5 w-5 text-[var(--ds-accent)]" />
          <h2 className="mt-3 font-bold">Zero Patient PII</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ds-text-muted)]">
            The database, API, exports, and dashboard contain <strong>no patient names or identifiers</strong> — only bed
            labels (e.g., B-01). No cloud storage is used in the MVP, and the hub requires no inbound internet access.
          </p>
        </div>

        <div className="site-card p-5">
          <ShieldCheck className="h-5 w-5 text-[var(--ds-ok)]" />
          <h2 className="mt-3 font-bold">Independent Safety Layer</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ds-text-muted)]">
            Alarms are decided and sounded locally on the bedside ESP32. The ward dashboard only displays state and logs
            acknowledgements — it can never silence a future alarm or change drip flow.
          </p>
        </div>
      </div>

      <section className="site-card overflow-x-auto p-6">
        <h2 className="text-lg font-bold">Tracked Safety Hazards (ISO 14971 Method)</h2>
        <table className="mt-3 w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-[var(--ds-border)] text-[10px] uppercase tracking-wider text-[var(--ds-text-subtle)]">
            <tr>
              <th className="py-2 pr-4">Hazard</th>
              <th className="py-2">Planned Mitigation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ds-border)]">
            <tr><td className="py-2.5 pr-4 font-semibold">Missed alarm</td><td className="py-2.5 text-[var(--ds-text-muted)]">Local buzzer/LEDs, hardware watchdog, sensor fault alarm, startup self-test</td></tr>
            <tr><td className="py-2.5 pr-4 font-semibold">Over-reliance on monitor</td><td className="py-2.5 text-[var(--ds-text-muted)]">Clear labelling & training: aid only, never a replacement for nursing checks</td></tr>
            <tr><td className="py-2.5 pr-4 font-semibold">Alarm fatigue</td><td className="py-2.5 text-[var(--ds-text-muted)]">Tune thresholds against pilot data; track false alarms/bed/day (&lt; 1 target)</td></tr>
            <tr><td className="py-2.5 pr-4 font-semibold">Device or bag falls</td><td className="py-2.5 text-[var(--ds-text-muted)]">Metal load-bearing hooks, mechanical overload stop, proof-load test</td></tr>
            <tr><td className="py-2.5 pr-4 font-semibold">Battery fire / shock</td><td className="py-2.5 text-[var(--ds-text-muted)]">Protected cell, certified charger IC, battery operation, isolated adapter</td></tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}
