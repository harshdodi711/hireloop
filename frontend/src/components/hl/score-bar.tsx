"use client";

import { motion } from "motion/react";

import { formatScore } from "@/lib/format";
import { scoreStep } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** A 0 to 5 score as a bar plus a number. The bar grows to the score, and moves when it changes. */
export function ScoreBar({
  value,
  max = 5,
  className,
  showValue = true,
  delay = 0,
}: {
  value: number;
  max?: number;
  className?: string;
  showValue?: boolean;
  delay?: number;
}) {
  const share = Math.max(0, Math.min(1, value / max));
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div
        className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-label={`Score ${formatScore(value)} out of ${max}`}
      >
        <motion.div
          className="h-full origin-left rounded-full"
          style={{ backgroundColor: `var(--score-${Math.max(1, scoreStep(value))})` }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: share }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay }}
        />
      </div>
      {showValue && <span className="num w-7 text-right text-xs text-foreground">{formatScore(value)}</span>}
    </div>
  );
}

/** The key for anything coloured by score. */
export function ScoreLegend({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2 text-2xs text-muted-foreground", className)}>
      <span>0</span>
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className="h-2.5 w-5 first:rounded-l-sm last:rounded-r-sm" style={{ backgroundColor: `var(--score-${n})` }} />
        ))}
      </span>
      <span>5</span>
      <span className="ml-1 inline-flex items-center gap-1.5">
        <span className="flex h-2.5 w-5 items-center justify-center rounded-sm border border-dashed" aria-hidden />
        no evidence
      </span>
    </div>
  );
}
