import { ArrowRight, Check, ShieldAlert, WifiOff, Cpu, Scale, Activity } from "lucide-react";
import Link from "next/link";
import { HeroSimulator } from "@/components/HeroSimulator";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      {/* Hero */}
      <section className="grid grid-cols-1 items-center gap-10 py-14 lg:grid-cols-2 lg:py-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--ds-accent)]/30 bg-[var(--ds-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--ds-accent)]">
            <Activity className="h-3.5 w-3.5" /> Offline-First Gravity IV Monitor Concept
          </span>
          <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">
            Know before an IV bag runs dry — <span className="text-[var(--ds-accent)]">without relying on the cloud.</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--ds-text-muted)]">
            Drip-Sense weighs a gravity IV bag on a bedside load cell, calculates remaining volume,
            flow rate, and time to empty deterministically, alarms locally on the device, and mirrors
            the ward on a local nursing station dashboard.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/demo"
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ds-accent)] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[var(--ds-accent-hover)]"
            >
              Launch Live Ward Sandbox <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/hardware"
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ds-border-strong)] bg-[var(--ds-surface)] px-5 py-3 text-sm font-semibold hover:bg-[var(--ds-surface-muted)]"
            >
              Explore 3D CAD
            </Link>
          </div>

          <p className="mt-4 text-xs text-[var(--ds-text-subtle)]">
            Early-stage concept & prototype software. Not a medical device, not certified or approved for patient use.
          </p>
        </div>

        <HeroSimulator />
      </section>

      {/* Core Architectural Pillars */}
      <section className="grid grid-cols-1 gap-5 py-8 md:grid-cols-3">
        {[
          {
            icon: WifiOff,
            title: "Offline Safety Layer",
            body: "The bedside ESP32 evaluates rules and sounds the buzzer on its own. Losing Wi-Fi or the ward hub never silences a local alarm.",
          },
          {
            icon: Scale,
            title: "Works With Existing Sets",
            body: "Weight-based sensing fits hanging bags and glass bottles with per-container tare profiles — no proprietary drip tubing required.",
          },
          {
            icon: Cpu,
            title: "Deterministic, Zero AI",
            body: "Median filtering + sliding-window least-squares slope + explicit alarm thresholds. Every rule is unit-testable and inspectable.",
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="site-card p-6">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ds-accent-soft)] text-[var(--ds-accent)]">
                <Icon className="h-5 w-5" />
              </span>
              <h2 className="mt-4 text-lg font-bold">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ds-text-muted)]">{item.body}</p>
            </div>
          );
        })}
      </section>

      {/* Why No Clamp */}
      <section className="my-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="site-card border-l-4 border-l-amber-500 p-7">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-4 w-4" /> Deliberate Safety Boundary
          </div>
          <h2 className="mt-2 text-2xl font-bold">Why there is no automatic tube clamp in the MVP</h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ds-text-muted)]">
            Stopping a drip automatically can harm a patient: some drugs must not be interrupted, a still line can
            occlude, and a hobby servo does nothing fail-safe on power loss. Adding a clamp turns a monitor into an
            infusion controller under IEC 60601-2-24 with far heavier safety and regulatory requirements.
          </p>
        </div>

        <div className="site-card p-7">
          <h2 className="text-lg font-bold">Proposed MVP Targets (Pre-Bench Hypothesis)</h2>
          <p className="mt-1 text-xs text-[var(--ds-text-subtle)]">
            To be confirmed with clinicians before bench testing (`docs/MVP_SCOPE.md`).
          </p>
          <ul className="mt-4 space-y-2.5 text-sm">
            {[
              "Remaining volume within ±20 mL",
              "Flow rate ≥ 50 mL/h within ±10% after 10 minutes",
              "0 missed nearly-empty alarms in 100 bench water runs",
              "Under 1 false alarm per bed per day",
              "12-hour battery runtime & < 30 s setup",
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ds-ok)]" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Competition Snapshot */}
      <section className="py-6">
        <div className="site-card overflow-x-auto p-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold">Market Landscape Snapshot</h2>
              <p className="text-xs text-[var(--ds-text-muted)]">
                Public seller listings checked 2026-12-27 (`docs/COMPETITOR_ANALYSIS.md`). Pricing is indicative and unverified.
              </p>
            </div>
            <Link href="/pilot" className="text-xs font-semibold text-[var(--ds-accent)] hover:underline">
              Request pilot info →
            </Link>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--ds-border)] text-xs uppercase tracking-wider text-[var(--ds-text-subtle)]">
              <tr>
                <th className="py-2 pr-4">Product</th>
                <th className="py-2 pr-4">Method</th>
                <th className="py-2 pr-4">Price Seen</th>
                <th className="py-2">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ds-border)] text-xs sm:text-sm">
              <tr>
                <td className="py-2.5 pr-4 font-semibold">Dripo (Evelabs)</td>
                <td className="py-2.5 pr-4">Drop counter, wireless</td>
                <td className="py-2.5 pr-4 font-mono">₹11,000 – ₹20,000</td>
                <td className="py-2.5 text-[var(--ds-text-muted)]">Established Indian product</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-semibold">Accuflow</td>
                <td className="py-2.5 pr-4">Wi-Fi monitor</td>
                <td className="py-2.5 pr-4 font-mono">₹25,000</td>
                <td className="py-2.5 text-[var(--ds-text-muted)]">Nursing station view</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-semibold">DipDop</td>
                <td className="py-2.5 pr-4">Wi-Fi & Bluetooth</td>
                <td className="py-2.5 pr-4 font-mono">₹15,000 + tax</td>
                <td className="py-2.5 text-[var(--ds-text-muted)]">Sold online</td>
              </tr>
              <tr className="bg-[var(--ds-accent-soft)]/50">
                <td className="py-2.5 pr-4 font-bold text-[var(--ds-accent)]">Drip-Sense (hypothesis)</td>
                <td className="py-2.5 pr-4">Load cell, offline hub</td>
                <td className="py-2.5 pr-4 font-mono">TBD (~₹7,500 target)</td>
                <td className="py-2.5 text-[var(--ds-text-muted)]">Unvalidated; awaiting interviews & quotes</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
