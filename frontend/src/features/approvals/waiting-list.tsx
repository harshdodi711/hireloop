"use client";

import { ArrowRight, CheckCheck } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useOverview } from "@/lib/api/hooks";
import { timeAgo } from "@/lib/format";
import { APPROVAL_LABEL } from "@/lib/labels";

const WHAT: Record<keyof typeof APPROVAL_LABEL, string> = {
  rubric: "The AI drafted the criteria it will score candidates on.",
  shortlist: "Candidates are scored and ranked. Pick who to interview.",
  outreach: "Interview emails are drafted. Nothing is sent until you approve.",
};

/** Everything across all jobs that is waiting for a human decision. Used on the dashboard and the inbox. */
export function WaitingList() {
  const { data, isPending, error } = useOverview();

  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (isPending) return <Skeleton className="h-24 w-full" />;

  if (data.waiting_on_you.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-dashed px-4 py-5 text-sm text-muted-foreground">
        <CheckCheck className="size-5 text-success" aria-hidden />
        Nothing is waiting on you. When the AI needs a decision, it will appear here.
      </div>
    );
  }

  return (
    <ul className="divide-y overflow-hidden rounded-lg border border-warning/40 bg-card">
      {data.waiting_on_you.map((item) => (
        <li key={item.approval_id} className="flex items-center gap-4 px-4 py-3">
          <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">
              {APPROVAL_LABEL[item.kind]} <span className="font-normal text-muted-foreground">· {item.job_title}</span>
            </p>
            <p className="text-xs text-muted-foreground">
              {WHAT[item.kind]} Waiting {timeAgo(item.created_at).replace("ago", "").trim() || "just now"}.
            </p>
          </div>
          <Link href={`/jobs/${item.job_id}?tab=approvals`} className={buttonVariants({ size: "sm" })}>
            Review
            <ArrowRight data-icon="inline-end" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
