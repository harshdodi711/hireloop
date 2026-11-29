"use client";

import { motion } from "motion/react";

import type { CandidateStage } from "@/lib/api/client";
import { STAGE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

const ORDER: CandidateStage[] = ["new", "screening", "needs_review", "shortlisted", "interview", "rejected"];

const COLOR: Record<CandidateStage, string> = {
  new: "bg-muted-foreground/30",
  screening: "bg-ai",
  needs_review: "bg-warning",
  shortlisted: "bg-success/60",
  interview: "bg-success",
  rejected: "bg-destructive",
};

/** Where every candidate currently is, as one bar and a legend. Real counts only. */
export function StageBar({ counts }: { counts: Record<string, number> }) {
  const total = ORDER.reduce((n, s) => n + (counts[s] ?? 0), 0);
  if (total === 0) return <p className="text-sm text-muted-foreground">No candidates yet.</p>;
  return (
    <div>
      <div className="flex h-2.5 w-full gap-px overflow-hidden rounded-full bg-muted" role="img" aria-label="Candidates by stage">
        {ORDER.filter((s) => (counts[s] ?? 0) > 0).map((s) => (
          <motion.div
            key={s}
            className={cn("h-full", COLOR[s])}
            initial={{ width: 0 }}
            animate={{ width: `${((counts[s] ?? 0) / total) * 100}%` }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5">
        {ORDER.map((s) => (
          <li key={s} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2">
              <span className={cn("size-2 rounded-full", COLOR[s])} aria-hidden />
              {STAGE_LABEL[s]}
            </span>
            <span className="num text-muted-foreground">{counts[s] ?? 0}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
