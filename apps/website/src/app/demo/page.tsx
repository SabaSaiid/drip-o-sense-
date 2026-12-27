import type { Metadata } from "next";
import { SandboxWard } from "@/components/SandboxWard";

export const metadata: Metadata = {
  title: "Interactive Ward Sandbox",
  description: "Test Drip-Sense deterministic alarm rules and ward urgency sorting in your browser using synthetic data.",
};

export default function DemoPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-6 max-w-2xl">
        <h1 className="text-3xl font-bold tracking-tight">Interactive Ward Sandbox</h1>
        <p className="mt-2 text-sm text-[var(--ds-text-muted)]">
          Click any bed card to inspect its bedside OLED mirror and inject realistic events — low bag, occlusion,
          fast-flow surge, bumped IV stand, Wi-Fi dropout, or sensor fault. Zero backend required; all data is synthetic.
        </p>
      </div>
      <SandboxWard />
    </div>
  );
}
