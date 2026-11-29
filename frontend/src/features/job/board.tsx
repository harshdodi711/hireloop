"use client";

import { AnimatePresence, motion } from "motion/react";
import { ShieldAlert } from "lucide-react";

import { EmptyState } from "@/components/hl/page";
import { ScoreBar } from "@/components/hl/score-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Candidate, CandidateStage } from "@/lib/api/client";
import { useCandidates, useRanking } from "@/lib/api/hooks";
import type { Snapshot } from "@/lib/api/types";
import { cn } from "@/lib/utils";

import { useCandidateLabel } from "./candidate-names";

const COLUMNS: { stage: CandidateStage; title: string; hint: string }[] = [
  { stage: "new", title: "Waiting", hint: "Not scored yet" },
  { stage: "screening", title: "Scored", hint: "Scored with cited evidence" },
  { stage: "needs_review", title: "Needs review", hint: "The AI could not score these reliably" },
  { stage: "shortlisted", title: "Shortlisted", hint: "You approved these" },
  { stage: "interview", title: "Invited", hint: "Invitation sent" },
];

function Card({
  candidate,
  score,
  rank,
  working,
  onOpen,
}: {
  candidate: Candidate;
  score?: number;
  rank?: number;
  working: boolean;
  onOpen: (id: string) => void;
}) {
  const label = useCandidateLabel();
  const injected = candidate.flags.includes("hidden_text_removed");
  return (
    <motion.button
      layout
      layoutId={candidate.id}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ type: "spring", stiffness: 500, damping: 40 }}
      type="button"
      onClick={() => onOpen(candidate.id)}
      className="w-full rounded-md border bg-card p-2.5 text-left outline-none transition-colors hover:border-ring focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium">{label(candidate.id)}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {injected && (
            <Tooltip>
              <TooltipTrigger render={<span className="text-warning" />}>
                <ShieldAlert className="size-3.5" aria-label="Hidden text removed" />
              </TooltipTrigger>
              <TooltipContent className="max-w-56">
                Hidden text was found in this resume and removed before scoring (a possible prompt-injection attempt).
              </TooltipContent>
            </Tooltip>
          )}
          {rank !== undefined && <span className="num text-2xs text-muted-foreground">#{rank}</span>}
        </span>
      </div>
      {score !== undefined ? (
        <ScoreBar value={score} className="mt-2" />
      ) : working ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-ai">
          <span className="size-1.5 animate-pulse rounded-full bg-ai" aria-hidden />
          Screening…
        </p>
      ) : null}
    </motion.button>
  );
}

export function Board({
  jobId,
  snapshot,
  onOpen,
}: {
  jobId: string;
  snapshot: Snapshot | null;
  onOpen: (id: string) => void;
}) {
  const candidates = useCandidates(jobId);
  const ranking = useRanking(jobId);

  const list = candidates.data;
  if (!list) {
    return (
      <div className="grid grid-cols-5 gap-3" aria-busy>
        {COLUMNS.map((c) => (
          <Skeleton key={c.stage} className="h-56" />
        ))}
      </div>
    );
  }
  if (list.length === 0) {
    return <EmptyState title="No candidates" description="Upload resumes to this job to see them here." />;
  }

  const rows = ranking.data?.ranking ?? [];
  const scoreOf = new Map(rows.map((r) => [r.candidate_id, r]));
  const screening = snapshot?.phase === "screening";

  // Prefer the live stage from the stream: it arrives a moment before the list refetches.
  const stageOf = (c: Candidate): CandidateStage => snapshot?.stages[c.id] ?? c.stage;

  return (
    <div className="grid grid-cols-5 gap-3 overflow-x-auto">
      {COLUMNS.map((col) => {
        const items = list
          .filter((c) => stageOf(c) === col.stage)
          .sort((a, b) => (scoreOf.get(a.id)?.rank ?? 1e9) - (scoreOf.get(b.id)?.rank ?? 1e9));
        return (
          <section
            key={col.stage}
            aria-label={col.title}
            className={cn("min-w-44 rounded-lg bg-muted/50 p-2", col.stage === "needs_review" && items.length > 0 && "bg-warning-soft")}
          >
            <header className="mb-2 flex items-baseline justify-between px-1">
              <Tooltip>
                <TooltipTrigger render={<h3 className="text-xs font-semibold" />}>{col.title}</TooltipTrigger>
                <TooltipContent>{col.hint}</TooltipContent>
              </Tooltip>
              <span className="num text-xs text-muted-foreground">{items.length}</span>
            </header>
            <div className="flex min-h-24 flex-col gap-2">
              <AnimatePresence mode="popLayout">
                {items.map((c) => (
                  <Card
                    key={c.id}
                    candidate={c}
                    score={scoreOf.get(c.id)?.score}
                    rank={scoreOf.get(c.id)?.rank}
                    working={screening && col.stage === "new"}
                    onOpen={onOpen}
                  />
                ))}
              </AnimatePresence>
            </div>
          </section>
        );
      })}
    </div>
  );
}
