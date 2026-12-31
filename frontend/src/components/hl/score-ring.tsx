"use client";

import { motion } from "motion/react";

import { formatScore } from "@/lib/format";
import { scoreStep } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** A 0 to 5 score drawn as a ring that sweeps to its value, with the number in the middle. */
export function ScoreRing({
  value,
  max = 5,
  size = 44,
  className,
}: {
  value: number;
  max?: number;
  size?: number;
  className?: string;
}) {
  const stroke = Math.max(3, Math.round(size / 11));
  const r = (size - stroke) / 2;
  const share = Math.max(0, Math.min(1, value / max));
  const ring = { cx: size / 2, cy: size / 2, r, fill: "none", strokeWidth: stroke };
  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size, color: `var(--score-${Math.max(1, scoreStep(value))})` }}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={`Match ${formatScore(value)} out of ${max}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle {...ring} stroke="var(--border)" />
        <motion.circle
          {...ring}
          stroke="currentColor"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: share }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center font-semibold text-foreground tabular-nums"
        style={{ fontSize: Math.round(size * 0.32) }}
      >
        {formatScore(value)}
      </span>
    </div>
  );
}
