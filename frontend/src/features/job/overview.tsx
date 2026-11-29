"use client";

import { ArrowRight, TriangleAlert } from "lucide-react";

import { NextStep } from "@/components/hl/next-step";
import { SectionTitle } from "@/components/hl/page";
import { Stat, StatStrip } from "@/components/hl/stats";
import { Button } from "@/components/ui/button";
import { useUsage } from "@/lib/api/hooks";
import type { Snapshot } from "@/lib/api/types";
import { formatUsd, plural } from "@/lib/format";
import type { ActionKind, NextStepModel } from "@/lib/journey";

import { ActivityFeed } from "./activity-feed";

/** The first thing you see on a job: what is happening, what to do, and the key numbers. */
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
  const activity = snapshot?.activity.slice(0, 6) ?? [];

  return (
    <div className="space-y-8">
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
        <Stat label="Scored" value={`${scored}/${total}`} hint="each with a resume quote as proof" />
        <Stat
          label="Need review"
          value={needsReview}
          tone={needsReview > 0 ? "warning" : undefined}
          hint={needsReview > 0 ? "the AI could not score these" : "none"}
        />
        <Stat label="Cost so far" value={cost === undefined ? "…" : formatUsd(cost)} hint="estimated" />
      </StatStrip>

      {needsReview > 0 && (
        <section className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning-soft p-4">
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

      <section>
        <SectionTitle
          aside={
            <button type="button" onClick={onSeeActivity} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              See everything <ArrowRight className="size-3" aria-hidden />
            </button>
          }
        >
          Latest activity
        </SectionTitle>
        <ActivityFeed items={activity} onOpen={onOpen} />
      </section>
    </div>
  );
}
