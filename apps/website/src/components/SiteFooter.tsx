import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-[var(--ds-border)] bg-[var(--ds-surface)]">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-10 text-sm sm:grid-cols-4 sm:px-6">
        <div className="sm:col-span-2">
          <div className="font-bold">Drip-Sense — Team Square</div>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--ds-text-muted)]">
            Early-stage concept and open engineering plan by Team Square (Saba Saeed, Aditya, Pritam Singh, Salman Khurshid).
            Nothing shown here has been clinically tested, certified, or approved as a medical device. Do not use on a patient.
          </p>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ds-text-subtle)]">
            Explore
          </div>
          <ul className="mt-2 space-y-1.5 text-xs text-[var(--ds-text-muted)]">
            <li><Link href="/demo" className="hover:text-[var(--ds-accent)]">Interactive Sandbox</Link></li>
            <li><Link href="/hardware" className="hover:text-[var(--ds-accent)]">3D CAD & Fixes</Link></li>
            <li><Link href="/docs" className="hover:text-[var(--ds-accent)]">Architecture & API</Link></li>
            <li><Link href="/roadmap" className="hover:text-[var(--ds-accent)]">4-Phase Roadmap</Link></li>
          </ul>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ds-text-subtle)]">
            Trust & Safety
          </div>
          <ul className="mt-2 space-y-1.5 text-xs text-[var(--ds-text-muted)]">
            <li><Link href="/safety" className="hover:text-[var(--ds-accent)]">Safety & Regulatory</Link></li>
            <li><Link href="/pilot" className="hover:text-[var(--ds-accent)]">Pilot Interest Form</Link></li>
            <li><span className="text-[var(--ds-text-subtle)]">Zero patient PII stored</span></li>
            <li><span className="text-[var(--ds-text-subtle)]">All rights reserved</span></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
