"use client";

import { CheckCircle2, Copy } from "lucide-react";
import { useState } from "react";
import { z } from "zod";

const PilotSchema = z.object({
  facilityType: z.enum(["private_hospital", "nursing_home", "day_care", "vet_clinic", "other"]),
  wardBeds: z.number().int().min(1).max(500),
  dripSets: z.string().trim().min(2).max(160),
  wifiNotes: z.string().trim().max(300).optional(),
  role: z.string().trim().min(2).max(80),
  contact: z.string().trim().min(3).max(120),
});

export default function PilotPage() {
  const [facilityType, setFacilityType] = useState("private_hospital");
  const [wardBeds, setWardBeds] = useState("10");
  const [dripSets, setDripSets] = useState("500 mL plastic saline & RL bags");
  const [wifiNotes, setWifiNotes] = useState("");
  const [role, setRole] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submittedText, setSubmittedText] = useState<string | null>(null);
  const [copied, setCopied] = useState<"idle" | "ok" | "fail">("idle");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = PilotSchema.safeParse({
      facilityType,
      wardBeds: Number(wardBeds),
      dripSets,
      wifiNotes: wifiNotes || undefined,
      role,
      contact,
    });
    if (!parsed.success) {
      setError("Please fill in your role, contact method, drip set details, and a valid bed count.");
      return;
    }
    const summary = [
      "Drip-Sense Phase 1 Interview / Future Pilot Interest",
      `Facility: ${parsed.data.facilityType}`,
      `Ward beds: ${parsed.data.wardBeds}`,
      `Drip sets used: ${parsed.data.dripSets}`,
      `Wi-Fi/power notes: ${parsed.data.wifiNotes ?? "none"}`,
      `Role: ${parsed.data.role}`,
      `Contact: ${parsed.data.contact}`,
    ].join("\n");
    setSubmittedText(summary);
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Interview & Pilot Readiness Intake</h1>
      <p className="mt-2 text-sm text-[var(--ds-text-muted)]">
        We are currently conducting Phase 1 discovery interviews with nurses, biomedical engineers, and private hospitals.
        No personal health data is requested — never include patient details.
      </p>

      {submittedText ? (
        <div className="site-card mt-6 space-y-4 p-6">
          <div className="flex items-center gap-2 font-semibold text-[var(--ds-ok)]">
            <CheckCircle2 className="h-5 w-5" /> Summary prepared locally (no external server send configured)
          </div>
          <p className="text-xs text-[var(--ds-text-muted)]">
            This prototype portal keeps your input strictly inside your browser until a pilot backend endpoint is enabled.
            Copy the summary below to share with Team Square during outreach.
          </p>
          <pre className="overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-xs text-slate-200">
            {submittedText}
          </pre>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(submittedText).then(
                  () => setCopied("ok"),
                  () => setCopied("fail"),
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ds-accent)] px-4 py-2 text-xs font-semibold text-white"
            >
              <Copy className="h-3.5 w-3.5" /> {copied === "ok" ? "Copied" : copied === "fail" ? "Copy failed" : "Copy Summary"}
            </button>
            <button
              type="button"
              onClick={() => setSubmittedText(null)}
              className="rounded-lg border border-[var(--ds-border)] px-4 py-2 text-xs font-semibold"
            >
              Edit
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="site-card mt-6 space-y-4 p-6 text-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--ds-text-muted)]">Facility Type</span>
              <select
                value={facilityType}
                onChange={(e) => setFacilityType(e.target.value)}
                className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] px-3 py-2"
              >
                <option value="private_hospital">Private Hospital</option>
                <option value="nursing_home">Nursing Home</option>
                <option value="day_care">Day-Care Infusion Centre</option>
                <option value="vet_clinic">Veterinary Clinic</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--ds-text-muted)]">Target Ward Bed Count</span>
              <input
                type="number"
                min={1}
                max={500}
                value={wardBeds}
                onChange={(e) => setWardBeds(e.target.value)}
                className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] px-3 py-2 font-mono"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--ds-text-muted)]">Common IV Container / Drip Sets</span>
            <input
              value={dripSets}
              onChange={(e) => setDripSets(e.target.value)}
              className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--ds-text-muted)]">Ward Wi-Fi / Power Backup Notes (Optional)</span>
            <textarea
              rows={2}
              value={wifiNotes}
              onChange={(e) => setWifiNotes(e.target.value)}
              placeholder="e.g., intermittent Wi-Fi near east wing, UPS on nursing desk"
              className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] px-3 py-2"
            />
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--ds-text-muted)]">Your Role</span>
              <input
                required
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g., Nursing Lead / Biomed Engineer"
                className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--ds-text-muted)]">Work Email or Phone</span>
              <input
                required
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="name@hospital.example"
                className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] px-3 py-2"
              />
            </label>
          </div>

          {error && (
            <div className="rounded-lg bg-[var(--ds-crit-soft)] px-3 py-2 text-xs font-medium text-[var(--ds-crit)]">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-[var(--ds-accent)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--ds-accent-hover)]"
          >
            Generate Pilot Intake Summary
          </button>
          <p className="text-[11px] text-[var(--ds-text-subtle)]">
            Privacy note: This static demo form does not transmit data off your device. No clinical commitment is implied.
          </p>
        </form>
      )}
    </div>
  );
}
