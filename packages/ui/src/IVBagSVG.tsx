import type { DeviceState } from "@drip-sense/contracts";
import { useId, type CSSProperties } from "react";

export interface IVBagSVGProps {
  volumeMl: number | null;
  nominalMl: number | null;
  rateMlH: number | null;
  state: DeviceState;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const FILL_COLORS: Record<DeviceState, string> = {
  nearly_empty_critical: "#ef4444",
  sensor_fault: "#ef4444",
  no_flow: "#dc2626",
  nearly_empty: "#f59e0b",
  fast_flow: "#f59e0b",
  disturbed: "#8b5cf6",
  offline: "#64748b",
  normal: "#0d9488",
  idle: "#94a3b8",
};

export function IVBagSVG({
  volumeMl,
  nominalMl,
  rateMlH,
  state,
  size = "md",
  className,
}: IVBagSVGProps) {
  const ratio =
    volumeMl !== null && nominalMl !== null && nominalMl > 0
      ? Math.max(0, Math.min(1, volumeMl / nominalMl))
      : 0;
  const fillColor = FILL_COLORS[state];
  const dims =
    size === "sm"
      ? { w: 46, h: 74 }
      : size === "lg"
        ? { w: 120, h: 196 }
        : { w: 68, h: 112 };

  const bagTop = 18;
  const bagHeight = 64;
  const fluidHeight = ratio * bagHeight;
  const fluidY = bagTop + (bagHeight - fluidHeight);
  const dripping =
    rateMlH !== null &&
    rateMlH > 2 &&
    state !== "offline" &&
    state !== "idle" &&
    state !== "sensor_fault" &&
    ratio > 0;
  const periodSec = dripping
    ? Math.max(0.45, Math.min(2.6, 140 / Math.max(20, rateMlH!)))
    : 1.8;

  const reactId = useId().replaceAll(":", "");
  const clipId = `bag-clip-${reactId}`;

  return (
    <svg
      width={dims.w}
      height={dims.h}
      viewBox="0 0 80 130"
      role="img"
      aria-label={`IV bag ${Math.round(ratio * 100)} percent full, state ${state}`}
      className={className}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="16" y={bagTop} width="48" height={bagHeight} rx="11" />
        </clipPath>
      </defs>

      {/* Top metal hook */}
      <path
        d="M36 11 C36 4, 44 4, 44 11 L40 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* Bag shell */}
      <rect
        x="15"
        y={bagTop - 1}
        width="50"
        height={bagHeight + 2}
        rx="12"
        fill="currentColor"
        fillOpacity="0.06"
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeWidth="2"
      />

      {/* Fluid level */}
      <g clipPath={`url(#${clipId})`}>
        <rect
          x="16"
          y={fluidY}
          width="48"
          height={fluidHeight + 2}
          fill={fillColor}
          fillOpacity={state === "offline" ? 0.35 : 0.78}
          style={{ transition: "y 600ms ease, height 600ms ease, fill 300ms ease" }}
        />
        {ratio > 0.04 && (
          <ellipse
            cx="40"
            cy={fluidY}
            rx="26"
            ry="2.6"
            fill={fillColor}
            fillOpacity={0.92}
          />
        )}
      </g>

      {/* Graduation ticks */}
      {[0.25, 0.5, 0.75].map((mark) => {
        const y = bagTop + bagHeight * (1 - mark);
        return (
          <line
            key={mark}
            x1="19"
            y1={y}
            x2="27"
            y2={y}
            stroke="currentColor"
            strokeOpacity="0.32"
            strokeWidth="1.5"
          />
        );
      })}

      {/* Specular highlight */}
      <rect
        x="53"
        y={bagTop + 8}
        width="4"
        height="34"
        rx="2"
        fill="#ffffff"
        fillOpacity="0.28"
      />

      {/* Drip chamber */}
      <path d="M35 83 L45 83 L44 109 L36 109 Z" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.5" />
      <rect x="38" y="83" width="4" height="5" fill={fillColor} opacity="0.85" />

      {dripping && (
        <circle
          cx="40"
          cy="86"
          r="2.4"
          fill={fillColor}
          className="ds-drip-drop"
          style={{ "--ds-drip-period": `${periodSec}s` } as CSSProperties}
        />
      )}

      {/* Lower tubing */}
      <line x1="40" y1="109" x2="40" y2="128" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
