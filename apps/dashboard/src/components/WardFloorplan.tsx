import type { BedSnapshot } from "@drip-sense/contracts";
import { STATE_META, formatEta, formatVolume } from "@drip-sense/ui";
import { Move, WifiOff } from "lucide-react";
import { useRef, useState } from "react";

export interface WardFloorplanProps {
  beds: BedSnapshot[];
  onSelect: (bedId: number) => void;
  onMove: (bedId: number, x: number, y: number, zone: string) => Promise<void>;
}

export function WardFloorplan({ beds, onSelect, onMove }: WardFloorplanProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ bedId: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [localPos, setLocalPos] = useState<Record<number, { x: number; y: number }>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (draggingId === null || !containerRef.current) return;
    const start = dragStartRef.current;
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) {
      start.moved = true;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(4, Math.min(86, ((e.clientX - rect.left) / rect.width) * 100 - 5));
    const y = Math.max(6, Math.min(82, ((e.clientY - rect.top) / rect.height) * 100 - 6));
    setLocalPos((prev) => ({ ...prev, [draggingId]: { x, y } }));
  }

  async function finishDrag(commit: boolean) {
    if (draggingId === null) return;
    const bedId = draggingId;
    const start = dragStartRef.current;
    const bed = beds.find((b) => b.id === bedId);
    const pos = localPos[bedId];
    suppressClickRef.current = Boolean(start?.moved);
    dragStartRef.current = null;
    setDraggingId(null);
    if (commit && start?.moved && bed && pos) {
      setSaveError(null);
      try {
        await onMove(bed.id, Math.round(pos.x * 10) / 10, Math.round(pos.y * 10) / 10, bed.zone);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : "Failed to save bed position");
      } finally {
        setLocalPos((prev) => {
          const next = { ...prev };
          delete next[bedId];
          return next;
        });
      }
    } else {
      setLocalPos((prev) => {
        const next = { ...prev };
        delete next[bedId];
        return next;
      });
    }
  }

  return (
    <div className="ds-card overflow-hidden p-4">
      <div className="mb-3 flex items-center justify-between text-xs text-[var(--ds-text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <Move className="h-3.5 w-3.5" /> Drag bed cards to match your ward layout (persisted on hub SQLite).
        </span>
        <span className="font-mono">Corridor / Nursing Station →</span>
      </div>
      {saveError && (
        <div role="alert" className="mb-2 rounded bg-[var(--ds-crit-soft)] px-3 py-1.5 text-xs text-[var(--ds-crit)]">
          {saveError}
        </div>
      )}
      <div
        ref={containerRef}
        onPointerMove={handlePointerMove}
        onPointerUp={() => void finishDrag(true)}
        onPointerCancel={() => void finishDrag(false)}
        className="relative h-[440px] w-full rounded-xl border border-dashed border-[var(--ds-border-strong)] bg-[var(--ds-surface-muted)]"
        style={{
          backgroundImage:
            "radial-gradient(circle, rgba(100,116,139,0.22) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      >
        <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 border-y border-dashed border-[var(--ds-border-strong)]/60 py-1.5 text-center text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ds-text-subtle)]">
          Central Corridor
        </div>
        <div className="pointer-events-none absolute bottom-3 left-4 rounded-md border border-[var(--ds-accent)]/30 bg-[var(--ds-accent-soft)] px-2.5 py-1 text-[10px] font-semibold text-[var(--ds-accent)]">
          Nursing Station Desk
        </div>

        {beds.map((bed) => {
          const meta = STATE_META[bed.state];
          const pos = localPos[bed.id] ?? { x: bed.layoutX, y: bed.layoutY };
          const ring =
            meta.tone === "critical"
              ? "border-[var(--ds-crit-border)] bg-[var(--ds-crit-soft)] ds-crit-pulse"
              : meta.tone === "warning"
                ? "border-[var(--ds-warn-border)] bg-[var(--ds-warn-soft)]"
                : meta.tone === "offline"
                  ? "border-dashed border-[var(--ds-offline)] bg-[var(--ds-offline-soft)]"
                  : meta.tone === "disturbed"
                    ? "border-[var(--ds-disturbed)] bg-[var(--ds-disturbed-soft)]"
                    : "border-[var(--ds-border-strong)] bg-[var(--ds-surface)]";

          return (
            <button
              key={bed.id}
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                containerRef.current?.setPointerCapture(e.pointerId);
                dragStartRef.current = { bedId: bed.id, x: e.clientX, y: e.clientY, moved: false };
                setDraggingId(bed.id);
              }}
              onClick={() => {
                if (suppressClickRef.current) {
                  suppressClickRef.current = false;
                  return;
                }
                onSelect(bed.id);
              }}
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              className={`absolute w-32 cursor-grab touch-none rounded-lg border-2 p-2.5 text-left shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing ${ring}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">{bed.label}</span>
                {!bed.online && <WifiOff className="h-3.5 w-3.5 text-[var(--ds-offline)]" />}
              </div>
              <div className="mt-1 font-mono text-xs font-semibold ds-tabular">
                {formatVolume(bed.volumeMl)}
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[10px] text-[var(--ds-text-muted)] ds-tabular">
                <span>{meta.shortLabel}</span>
                <span>{formatEta(bed.minutesLeft)}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
