"use client";

import { ArrowRight, CheckCheck, ListChecks, Mail, Star, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useOverview } from "@/lib/api/hooks";
import { timeAgo } from "@/lib/format";
import { APPROVAL_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

const WHAT: Record<keyof typeof APPROVAL_LABEL, string> = {
  rubric: "The AI drafted the criteria it will score candidates on.",
  shortlist: "Candidates are scored and ranked. Pick who to interview.",
  outreach: "Interview emails are drafted. Nothing is sent until you approve.",
};

const ICON: Record<keyof typeof APPROVAL_LABEL, { icon: LucideIcon; tone: string }> = {
  rubric: { icon: ListChecks, tone: "bg-ai-soft text-ai" },
  shortlist: { icon: Star, tone: "bg-warning-soft text-warning" },
  outreach: { icon: Mail, tone: "bg-success-soft text-success" },
};

/** Everything across all jobs that is waiting for a human decision. Used on the inbox. */
export function WaitingList() {
  const { data, isPending, error } = useOverview();

  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (isPending) return <Skeleton className="h-24 w-full rounded-xl" />;

  if (data.waiting_on_you.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed bg-card px-5 py-6 text-sm text-muted-foreground">
        <span className="flex size-9 items-center justify-center rounded-full bg-success-soft">
          <CheckCheck className="size-4 text-success" aria-hidden />
        </span>
        <div>
          <p className="font-medium text-foreground">You&apos;re all caught up</p>
          <p>When the AI needs a decision, it will show up here.</p>
        </div>
      </div>
    );
  }

  return (
    <ul className="space-y-2.5">
      {data.waiting_on_you.map((item) => {
        const { icon: Icon, tone } = ICON[item.kind];
        return (
          <li
            key={item.approval_id}
            className="surface flex items-center gap-4 rounded-xl px-4 py-3.5 transition-colors hover:border-primary/40"
          >
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", tone)}>
              <Icon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{APPROVAL_LABEL[item.kind]}</p>
              <p className="truncate text-xs text-muted-foreground">
                {item.job_title} · {WHAT[item.kind]}
              </p>
            </div>
            <span className="hidden text-xs text-muted-foreground sm:block">
              {timeAgo(item.created_at).replace("ago", "").trim() || "just now"}
            </span>
            <Link href={`/jobs/${item.job_id}?tab=approvals`} className={buttonVariants({ size: "sm" })}>
              Review
              <ArrowRight data-icon="inline-end" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
