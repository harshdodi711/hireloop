"use client";

import { CheckCheck, Hourglass, Inbox } from "lucide-react";

import { EmptyState } from "@/components/hl/page";
import { Skeleton } from "@/components/ui/skeleton";
import { useApprovals, usePipeline } from "@/lib/api/hooks";
import type { PendingApproval } from "@/lib/api/types";

import { OutreachReview } from "./outreach-review";
import { RubricEditor } from "./rubric-editor";
import { ShortlistReview } from "./shortlist-review";

export function ApprovalCenter({ jobId }: { jobId: string }) {
  const pipeline = usePipeline(jobId);
  const approvals = useApprovals(jobId);

  const pipelineData = pipeline.data;
  const approvalList = approvals.data;
  if (pipeline.error)
    return (
      <EmptyState
        title="Could not load approvals"
        description={pipeline.error.message}
      />
    );
  if (!pipelineData || !approvalList) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const pending = pipelineData.pending_approval as PendingApproval | null;
  const status = pipelineData.status;

  return (
    <div>
      {pending?.kind === "rubric" && (
        <RubricEditor key={pending.rubric_id} jobId={jobId} pending={pending} />
      )}
      {pending?.kind === "shortlist" && (
        <ShortlistReview
          key={pending.approval_id}
          jobId={jobId}
          pending={pending}
        />
      )}
      {pending?.kind === "outreach" && (
        <OutreachReview
          key={pending.drafts.map((d) => d.approval_id).join()}
          jobId={jobId}
          pending={pending}
        />
      )}

      {!pending && status === "draft" && (
        <EmptyState
          icon={<Inbox />}
          title="Nothing to approve yet"
          description="Start screening. The AI drafts the criteria first, and they will appear here for your approval."
        />
      )}
      {!pending && (status === "running" || status === "waiting_approval") && (
        <EmptyState
          icon={<Hourglass />}
          title="The agents are working"
          description="You will be asked here as soon as something needs your decision. Progress is under Activity."
        />
      )}
      {!pending && status === "done" && (
        <EmptyState
          icon={<CheckCheck />}
          title="All caught up"
          description="Every approval has been decided."
        />
      )}
      {!pending && status === "failed" && (
        <EmptyState
          title="The run failed"
          description="Use Retry at the top of the page to continue from the last checkpoint."
        />
      )}
    </div>
  );
}
