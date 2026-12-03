"use client";

import { ArrowRight, TriangleAlert } from "lucide-react";

import { ChartCard, Funnel, ScoreHistogram } from "@/components/hl/charts";
import { NextStep } from "@/components/hl/next-step";
import { Stat, StatStrip } from "@/components/hl/stats";
import { Button } from "@/components/ui/button";
import { useCandidates, useRanking, useUsage } from "@/lib/api/hooks";
import type { Snapshot } from "@/lib/api/types";
import { formatUsd, plural } from "@/lib/format";
import type { ActionKind, NextStepModel } from "@/lib/journey";

import { ActivityFeed } from "./activity-feed";

/**
 * The first thing you see on a job. The left column answers "what should I do now?" and "how is it
 * going?". The narrow right column is a short recent-activity list; the full history is in a drawer.
 */
export function JobOverview({
  jobId,
  next,
  snapshot,
  total,
  scored,
  needsReview,
  busy,
  onAction,
  onOpen,
  onSeeActivity,
}: {
  jobId: string;
  next: NextStepModel;
  snapshot: Snapshot | null;
  total: number;
  scored: number;
  needsReview: number;
  busy: boolean;
  onAction: (kind: ActionKind) => void;
  onOpen: (id: string) => void;
  onSeeActivity: () => void;
}) {
  const usage = useUsage(jobId);
  const cost = usage.data?.total.cost_usd;
  const activity = snapshot?.activity.slice(0, 5) ?? [];

  // Chart data: every score, and how many candidates reached each step of the process.
  const scores = (useRanking(jobId).data?.ranking ?? []).map((r) => r.score);
  const stages = (useCandidates(jobId).data ?? []).map((c) => snapshot?.stages[c.id] ?? c.stage);
  const count = (...s: string[]) => stages.filter((x) => s.includes(x)).length;
  const funnel = [
    { label: "Resumes added", value: stages.length },
    { label: "Scored", value: count("screening", "shortlisted", "interview", "rejected") },
    { label: "Shortlisted", value: count("shortlisted", "interview") },
    { label: "Invited", value: count("interview") },
  ];

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-6">
        <NextStep
          tone={next.tone}
          title={next.title}
          body={next.body}
          action={
            next.action && (
              <Button onClick={() => onAction(next.action!.kind)} disabled={busy} variant={next.tone === "you" ? "default" : "outline"}>
                {next.action.label}
                <ArrowRight data-icon="inline-end" />
              </Button>
            )
          }
        />

        <StatStrip>
          <Stat label="Candidates" value={total} />
          <Stat label="Scored" value={`${scored}/${total}`} hint="each with a resume quote" />
          <Stat
            label="Need review"
            value={needsReview}
            tone={needsReview > 0 ? "warning" : undefined}
            hint={needsReview > 0 ? "the AI could not score these" : "none"}
          />
          <Stat label="Cost so far" value={cost === undefined ? "…" : formatUsd(cost)} hint="estimated" />
        </StatStrip>

        {total > 0 && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ChartCard title="Score distribution" note="out of 5">
              <ScoreHistogram values={scores} />
            </ChartCard>
            <ChartCard title="Candidate funnel">
              <Funnel steps={funnel} />
            </ChartCard>
          </div>
        )}

        {needsReview > 0 && (
          <section className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4">
            <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
            <div className="flex-1">
              <h3 className="text-sm font-semibold">
                {plural(needsReview, "candidate")} need{needsReview === 1 ? "s" : ""} your eyes
              </h3>
              <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">
                The AI could not produce scores it could back up for {needsReview === 1 ? "this resume" : "these resumes"}, so it did not guess.
                Open {needsReview === 1 ? "it" : "them"} under Candidates and read the resume yourself.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => onAction("candidates")}>
              Open candidates
            </Button>
          </section>
        )}
      </div>

      <aside className="surface rounded-xl p-4" aria-label="Recent activity">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Recent activity</h2>
          <button type="button" onClick={onSeeActivity} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            View all <ArrowRight className="size-3" aria-hidden />
          </button>
        </div>
        <ActivityFeed items={activity} onOpen={onOpen} />
      </aside>
    </div>
  );
}
