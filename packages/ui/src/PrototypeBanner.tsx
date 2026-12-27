export function PrototypeBanner({ compact = false }: { compact?: boolean }) {
  return (
    <div
      role="status"
      className="w-full border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-center text-xs font-medium text-amber-900 dark:text-amber-200"
    >
      {compact
        ? "Concept prototype — not a medical device. Do not use on patients."
        : "Early-stage concept & unvalidated prototype — Not a medical device, not certified or approved for patient use."}
    </div>
  );
}
