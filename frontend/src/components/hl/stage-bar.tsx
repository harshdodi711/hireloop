"use client";

import { motion } from "motion/react";

import type { CandidateStage } from "@/lib/api/client";
import { STAGE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

const ORDER: CandidateStage[] = ["interview", "shortlisted", "screening", "needs_review", "new", "rejected"];

const COLOR: Record<CandidateStage, string> = {
  interview: "bg-success",
  shortlisted: "bg-success/60",
  screening: "bg-primary",
  needs_review: "bg-warning",
  new: "bg-muted-foreground/30",
  rejected: "bg-destructive",
};

/** Where a job's candidates are, as one thin bar. The words are in its title and accessible name. */
export function StageBar({ counts, className }: { counts: Partial<Record<CandidateStage, number>>; className?: string }) {
  const parts = ORDER.filter((s) => (counts[s] ?? 0) > 0);
  const total = parts.reduce((n, s) => n + (counts[s] ?? 0), 0);
  const words = parts.map((s) => `${counts[s]} ${STAGE_LABEL[s].toLowerCase()}`).join(", ") || "No candidates yet";
  return (
    <div className={cn("flex h-2 w-full gap-0.5", className)} role="img" aria-label={words} title={words}>
      {total === 0 && <span className="h-full w-full rounded-full bg-muted" />}
      {parts.map((s) => (
        <motion.span
          key={s}
          className={cn("h-full first:rounded-l-full last:rounded-r-full", COLOR[s])}
          initial={{ width: 0 }}
          animate={{ width: `${((counts[s] ?? 0) / total) * 100}%` }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
    </div>
  );
}

export function StageLegend({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {ORDER.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={cn("size-2 rounded-full", COLOR[s])} aria-hidden />
          {STAGE_LABEL[s]}
        </li>
      ))}
    </ul>
  );
}
