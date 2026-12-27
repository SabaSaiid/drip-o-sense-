import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Architecture & API Docs",
  description: "Technical overview of Drip-Sense MQTT payloads, REST/SSE API, SQLite schema, and offline-first ward hub architecture.",
};

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Engineering & API Reference</h1>
        <p className="mt-2 text-sm text-[var(--ds-text-muted)]">
          Summary of the implemented monorepo contract matching <code className="font-mono">docs/API.md</code>,{" "}
          <code className="font-mono">docs/DATABASE.md</code>, and <code className="font-mono">docs/SYSTEM_ARCHITECTURE.md</code>.
        </p>
      </div>

      <section className="site-card p-6">
        <h2 className="text-lg font-bold">Monorepo Packages</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          {[
            { name: "packages/contracts", desc: "Shared Zod schemas & TypeScript types for MQTT, REST, SSE, alarms, and simulator commands." },
            { name: "packages/sim-core", desc: "Pure deterministic least-squares flow estimator, alarm engine, and seeded multi-bed simulator." },
            { name: "packages/ui", desc: "Shared design tokens CSS, IVBagSVG digital twin, OLEDMirror, and PrototypeBanner." },
            { name: "apps/hub", desc: "Node + Fastify 5 + node:sqlite (WAL) + OpenAPI 3.1 + SSE + MQTT/simulator dual adapter." },
            { name: "apps/dashboard", desc: "Offline-first React 19 + Vite PWA with TanStack Query, ECharts, floorplan map, and Night Shift mode." },
            { name: "apps/website", desc: "Next.js 15 showcase portal, interactive /demo sandbox, and real Three.js STL CAD viewer." },
          ].map((pkg) => (
            <div key={pkg.name} className="rounded-lg bg-[var(--ds-surface-muted)] p-3">
              <div className="font-mono font-bold text-[var(--ds-accent)]">{pkg.name}</div>
              <p className="mt-1 text-[var(--ds-text-muted)]">{pkg.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="site-card overflow-x-auto p-6">
        <h2 className="text-lg font-bold">MQTT Topics (Device ↔ Ward Hub)</h2>
        <table className="mt-3 w-full text-left text-xs">
          <thead className="border-b border-[var(--ds-border)] text-[10px] uppercase tracking-wider text-[var(--ds-text-subtle)]">
            <tr>
              <th className="py-2 pr-4">Topic</th>
              <th className="py-2 pr-4">Direction</th>
              <th className="py-2 pr-4">Payload</th>
              <th className="py-2">QoS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ds-border)] font-mono">
            <tr><td className="py-2 pr-4">ds/&#123;serial&#125;/state</td><td className="py-2 pr-4 font-sans">device → hub (5 s)</td><td className="py-2 pr-4">&#123;v, at, volumeMl, rateMlH, minutesLeft, state, battery&#125;</td><td className="py-2">0</td></tr>
            <tr><td className="py-2 pr-4">ds/&#123;serial&#125;/alarm</td><td className="py-2 pr-4 font-sans">device → hub</td><td className="py-2 pr-4">&#123;v, seq, type, at, active&#125;</td><td className="py-2">1</td></tr>
            <tr><td className="py-2 pr-4">ds/&#123;serial&#125;/status</td><td className="py-2 pr-4 font-sans">retained, LWT</td><td className="py-2 pr-4">&#123;online&#125;</td><td className="py-2">1</td></tr>
            <tr><td className="py-2 pr-4">ds/&#123;serial&#125;/config</td><td className="py-2 pr-4 font-sans">hub → device</td><td className="py-2 pr-4">&#123;v, profile, expectedMlH, lowMl&#125;</td><td className="py-2">1</td></tr>
          </tbody>
        </table>
      </section>

      <section className="site-card p-6">
        <h2 className="text-lg font-bold">Core HTTP & SSE Endpoints</h2>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">{`POST   /api/login | /api/logout
GET    /api/me
GET    /api/beds                      # live ward snapshots
GET    /api/events                    # Server-Sent Events live push
GET    /api/beds/:id/readings         # historical volume/rate time-series
POST   /api/beds/:id/layout           # save floorplan coordinates
POST   /api/beds/:id/infusions        # start infusion by bed label (no PII)
DELETE /api/infusions/:id             # end infusion
GET    /api/alarms?from&to            # alarm history
POST   /api/alarms/:id/ack            # log acknowledgement (hub only)
GET    /api/analytics/summary         # MTTA, alarms/bed/day, heatmap
GET    /api/admin/{devices,beds,profiles,users,audit}
GET    /healthz | /readyz | /metrics | /openapi.json`}</pre>
      </section>
    </div>
  );
}
