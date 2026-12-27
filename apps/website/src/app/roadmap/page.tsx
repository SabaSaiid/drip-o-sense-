import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "4-Phase Validation Roadmap",
  description: "Honest engineering, pilot, and regulatory roadmap from bench testing to CDSCO licensing.",
};

const PHASES = [
  {
    phase: "Phase 1",
    title: "Prove it (Interviews & Bench)",
    time: "4–6 weeks (estimate)",
    status: "In Planning",
    items: [
      "10+ nurse, biomedical engineer, and hospital buyer interviews",
      "Corrected breadboard schematic & HX711 calibration workflow",
      "Water flow-rate accuracy & knock/temperature tests",
      "Host unit tests for deterministic volume/rate/alarm logic",
    ],
    done: "Measured error vs. targets written down beforehand; ≥ 2 hospitals express pilot interest.",
  },
  {
    phase: "Phase 2",
    title: "Ward Prototype",
    time: "8–10 weeks (estimate)",
    status: "Software Scaffold Ready",
    items: [
      "Custom PCB, metal-hook enclosure, 12-hour battery backup",
      "ESP-IDF firmware state machine + MQTT over TLS",
      "Local Fastify/SQLite hub + React offline nursing station dashboard",
      "End-to-end Wi-Fi loss & power-loss resilience tests",
    ],
    done: "5 units run 72 hours each on water with 0 missed nearly-empty alarms.",
  },
  {
    phase: "Phase 3",
    title: "Supervised Pilot",
    time: "3–6 months (estimate)",
    status: "Planned",
    items: [
      "Signed OTA firmware updates, secure boot, flash encryption",
      "ISO 14971 risk file, ethics approval, CDSCO MD-22/23 advice",
      "Shadow pilot alongside standard manual nursing checks",
    ],
    done: "Signed pilot report documenting missed and false alarm rates in a real ward.",
  },
  {
    phase: "Phase 4",
    title: "Licensing & Sales",
    time: "12+ months (estimate)",
    status: "Future",
    items: [
      "ISO 13485 quality management system",
      "Accredited electrical safety & EMC lab testing",
      "CDSCO licence & manufacturing partner qualification",
    ],
    done: "Licence granted and first paid ward installation completed.",
  },
];

export default function RoadmapPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">4-Phase Roadmap</h1>
        <p className="mt-2 text-sm text-[var(--ds-text-muted)]">
          Timelines are planning guesses for one full-time developer. Hospital, ethics, and regulatory schedules are outside our control.
        </p>
      </div>

      <div className="space-y-4">
        {PHASES.map((p) => (
          <div key={p.phase} className="site-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-[var(--ds-accent-soft)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--ds-accent)]">
                  {p.phase}
                </span>
                <h2 className="text-lg font-bold">{p.title}</h2>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-full bg-[var(--ds-surface-muted)] px-2.5 py-0.5 font-medium text-[var(--ds-text-muted)]">
                  {p.status}
                </span>
                <span className="font-mono text-[var(--ds-text-subtle)]">{p.time}</span>
              </div>
            </div>
            <ul className="mt-4 grid grid-cols-1 gap-1.5 text-sm text-[var(--ds-text-muted)] sm:grid-cols-2">
              {p.items.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
            <div className="mt-4 rounded-lg bg-[var(--ds-surface-muted)] px-3.5 py-2 text-xs">
              <span className="font-semibold">Exit criteria:</span> {p.done}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
