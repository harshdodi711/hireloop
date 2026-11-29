"use client";

import { motion } from "motion/react";

import { formatScore } from "@/lib/format";
import { cn } from "@/lib/utils";

/** A 0 to 5 score as a bar plus a number. The bar animates when the score changes. */
export function ScoreBar({
  value,
  max = 5,
  className,
  showValue = true,
}: {
  value: number;
  max?: number;
  className?: string;
  showValue?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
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
          className="h-full rounded-full bg-primary"
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.4, ease: "easeOut" }}
        />
      </div>
      {showValue && <span className="num w-7 text-right text-xs text-foreground">{formatScore(value)}</span>}
    </div>
  );
}
