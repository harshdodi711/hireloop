"use client";

import { CheckCheck, Hourglass, Loader2, UserRoundPlus } from "lucide-react";

import { EmptyState, Page, SectionTitle } from "@/components/hl/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { InterviewKits } from "@/features/interviews/kits";
import { ActivityList } from "@/features/quality/activity-list";
import { ActivityLog } from "@/features/quality/activity-log";
import { useActivity, useNextRound, usePipeline } from "@/lib/api/hooks";
import type { PendingApproval } from "@/lib/api/types";
import { plural } from "@/lib/format";

import { RubricEditor } from "./approvals/rubric-editor";
import { ShortlistReview } from "./approvals/shortlist-review";
import { JobDetails } from "./job-details";
import { JobUsage } from "./usage";
import { useWorkspace } from "./workspace";

/** The smaller pages of a job. Each fills the space under the job's header. */

/** What the AI has stopped for in this job, or null. Undefined while loading. */
function usePending(jobId: string) {
  const { data } = usePipeline(jobId);
  return data && (data.pending_approval as PendingApproval | null);
}

export function ShortlistPage() {
  const { jobId, status, undecided } = useWorkspace();
  const pending = usePending(jobId);
  const nextRound = useNextRound(jobId);
  const past = useActivity({ jobId, by: "person" }, 20).data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Page className="space-y-10">
      {pending === undefined ? (
        <Skeleton className="h-72 w-full" />
      ) : pending?.kind === "shortlist" ? (
        <ShortlistReview key={pending.approval_id} jobId={jobId} pending={pending} />
      ) : status !== "done" ? (
        <EmptyState icon={<Hourglass />} title="No shortlist yet" description="Once everyone is scored, the AI suggests a shortlist and you choose here who to interview." />
      ) : undecided > 0 ? (
        <EmptyState
          icon={<UserRoundPlus />}
          title="Your shortlist is done"
          description={`${plural(undecided, "scored candidate")} ${undecided === 1 ? "is" : "are"} not on it. If someone drops out, you can choose more people. Nobody is scored again.`}
          action={
            <Button variant="outline" onClick={() => nextRound.mutate()} disabled={nextRound.isPending}>
              {nextRound.isPending && <Loader2 className="animate-spin" data-icon="inline-start" />}
              Choose more people
            </Button>
          }
        />
      ) : (
        <EmptyState icon={<CheckCheck />} title="Nobody left to choose" description="Everyone who was scored is on your shortlist." />
      )}
      {past.length > 0 && (
        <section>
          <SectionTitle>Your decisions so far</SectionTitle>
          <div className="surface rounded-lg px-5 py-3">
            <ActivityList items={past} showJob={false} />
          </div>
        </section>
      )}
    </Page>
  );
}

/** The criteria: yours to change until you approve them, then locked. */
export function CriteriaPage() {
  const { jobId } = useWorkspace();
  const pending = usePending(jobId);
  return (
    <Page>
      {pending === undefined ? (
        <Skeleton className="h-72 w-full" />
      ) : pending?.kind === "rubric" ? (
        <RubricEditor key={pending.rubric_id} jobId={jobId} pending={pending} />
      ) : (
        <JobDetails jobId={jobId} />
      )}
    </Page>
  );
}

export function InterviewsPage() {
  const { jobId } = useWorkspace();
  return (
    <Page>
      <InterviewKits jobId={jobId} />
    </Page>
  );
}

export function ActivityPage() {
  const { jobId } = useWorkspace();
  return (
    <Page>
      <ActivityLog jobId={jobId} />
    </Page>
  );
}

export function UsagePage() {
  const { jobId } = useWorkspace();
  return (
    <Page>
      <JobUsage jobId={jobId} />
    </Page>
  );
}
