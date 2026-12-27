"use client";

import { Activity, Menu, Moon, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const NAV_LINKS = [
  { href: "/demo", label: "Live Sandbox" },
  { href: "/hardware", label: "3D Hardware" },
  { href: "/docs", label: "Docs" },
  { href: "/safety", label: "Safety" },
  { href: "/roadmap", label: "Roadmap" },
  { href: "/pilot", label: "Pilot" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--ds-border)] bg-[var(--ds-surface)]/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ds-accent)] text-white">
            <Activity className="h-4 w-4" />
          </span>
          <span className="text-base font-bold tracking-tight">Drip-Sense</span>
          <span className="hidden rounded-full border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ds-text-muted)] sm:inline">
            Concept v0.1
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[var(--ds-accent-soft)] text-[var(--ds-accent)]"
                    : "text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)] hover:text-[var(--ds-text)]"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label="Toggle color theme"
            className="rounded-lg border border-[var(--ds-border)] p-2 text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)]"
          >
            {dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link
            href="/demo"
            className="hidden rounded-lg bg-[var(--ds-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--ds-accent-hover)] sm:inline-flex"
          >
            Open Ward Demo
          </Link>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label="Toggle navigation menu"
            className="rounded-lg border border-[var(--ds-border)] p-2 md:hidden"
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-[var(--ds-border)] bg-[var(--ds-surface)] px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)]"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
