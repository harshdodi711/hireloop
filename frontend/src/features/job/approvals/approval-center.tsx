"use client";

import { CheckCheck, Hourglass, Inbox } from "lucide-react";

import { DecisionStamp } from "@/components/hl/actor-labels";
import { EmptyState, SectionTitle } from "@/components/hl/page";
import { Skeleton } from "@/components/ui/skeleton";
import type { Approval } from "@/lib/api/client";
import { useApprovals, usePipeline } from "@/lib/api/hooks";
import type { PendingApproval } from "@/lib/api/types";

import { useCandidateLabel } from "../candidate-names";
import { OutreachReview } from "./outreach-review";
import { RubricEditor } from "./rubric-editor";
import { ShortlistReview } from "./shortlist-review";

const KIND_LABEL: Record<Approval["kind"], string> = {
  rubric: "Criteria",
  shortlist: "Shortlist",
  outreach: "Interview email",
};

function History({ approvals }: { approvals: Approval[] }) {
  const label = useCandidateLabel();
  const decided = approvals.filter((a) => a.status !== "pending").sort((a, b) => (b.decided_at ?? "").localeCompare(a.decided_at ?? ""));
  if (decided.length === 0) return null;

  const summary = (a: Approval): string => {
    const p = a.payload as Record<string, unknown>;
    if (a.kind === "rubric") return `${(p.criteria as unknown[] | undefined)?.length ?? 0} criteria`;
    if (a.kind === "shortlist") {
      const chosen = (p.chosen as unknown[] | undefined)?.length ?? 0;
      return a.status === "approved" ? `${chosen} shortlisted` : "Rejected";
    }
    const who = label(String(p.candidate_id), { fallbackName: String(p.display_name ?? "") });
    if (p.sent) return `${who}: sent`;
    if (p.send_error) return `${who}: could not send (${String(p.send_error)})`;
    return `${who}: ${a.status === "approved" ? "approved" : "not sent"}`;
  };

  return (
    <section className="mt-8">
      <SectionTitle>Your decisions</SectionTitle>
      <ul className="surface divide-y rounded-xl">
        {decided.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="flex items-baseline gap-3">
              <span className="w-28 font-medium">{KIND_LABEL[a.kind]}</span>
              <span className="text-muted-foreground">{summary(a)}</span>
            </span>
            <DecisionStamp status={a.status} at={a.decided_at} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ApprovalCenter({
  jobId,
  onOpenCandidate,
}: {
  jobId: string;
  onOpenCandidate: (id: string) => void;
}) {
  const pipeline = usePipeline(jobId);
  const approvals = useApprovals(jobId);

  const pipelineData = pipeline.data;
  const approvalList = approvals.data;
  if (pipeline.error) return <EmptyState title="Could not load approvals" description={pipeline.error.message} />;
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
      {pending?.kind === "rubric" && <RubricEditor key={pending.rubric_id} jobId={jobId} pending={pending} />}
      {pending?.kind === "shortlist" && (
        <ShortlistReview key={pending.approval_id} jobId={jobId} pending={pending} onOpenCandidate={onOpenCandidate} />
      )}
      {pending?.kind === "outreach" && (
        <OutreachReview key={pending.drafts.map((d) => d.approval_id).join()} jobId={jobId} pending={pending} />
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
          description="You will be asked here as soon as something needs your decision. See the Workflow tab for progress."
        />
      )}
      {!pending && status === "done" && (
        <EmptyState icon={<CheckCheck />} title="All caught up" description="Every approval has been decided." />
      )}
      {!pending && status === "failed" && (
        <EmptyState title="The run failed" description="Use Retry at the top of the page to continue from the last checkpoint." />
      )}

      <History approvals={approvalList} />
    </div>
  );
}
