"use client";

import { ArrowRight, FileText, ListChecks, Send } from "lucide-react";
import Link from "next/link";

import { SectionTitle } from "@/components/hl/page";
import { StageBar } from "@/components/hl/stage-bar";
import { Stat, StatStrip } from "@/components/hl/stats";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { WaitingList } from "@/features/approvals/waiting-list";
import { JobsTable } from "@/features/jobs/jobs-table";
import { useOverview } from "@/lib/api/hooks";
import { formatUsd } from "@/lib/format";

const HOW = [
  { icon: FileText, title: "Add a job and resumes", body: "Describe the role and upload PDFs. Names and contact details are masked before the AI reads anything." },
  { icon: ListChecks, title: "The AI scores, you approve", body: "It drafts criteria, scores every candidate with a quote from the resume, and asks you before each decision." },
  { icon: Send, title: "Interview the best", body: "Approve a shortlist, then approve each interview email. Nothing is sent without you." },
];

export function Dashboard() {
  const { data, isPending, error } = useOverview();

  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (isPending) {
    return (
      <div className="space-y-6" aria-busy>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const { totals, stages, cost } = data;

  if (totals.jobs === 0) {
    return (
      <div>
        <SectionTitle>How HireLoop works</SectionTitle>
        <ol className="grid gap-3 sm:grid-cols-3">
          {HOW.map((step, i) => (
            <li key={step.title} className="rounded-lg border bg-card p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span className="num flex size-6 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">{i + 1}</span>
                {step.title}
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
        <Link href="/jobs/new" className={`${buttonVariants()} mt-5`}>
          Create your first job
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section>
        <SectionTitle>Needs you</SectionTitle>
        <WaitingList />
      </section>

      <StatStrip>
        <Stat label="Active jobs" value={totals.active_jobs} hint={`${totals.jobs} in total`} />
        <Stat label="Candidates" value={totals.candidates} hint="across all jobs" />
        <Stat label="Scored" value={totals.scored} hint="with quotes as evidence" />
        <Stat
          label="Need review"
          value={totals.needs_review}
          tone={totals.needs_review > 0 ? "warning" : undefined}
          hint={totals.needs_review > 0 ? "the AI could not score these" : "none"}
        />
        <Stat
          label="Estimated cost"
          value={formatUsd(cost.total_usd)}
          hint={cost.per_scored_candidate_usd !== null ? `${formatUsd(cost.per_scored_candidate_usd)} per candidate` : "no usage yet"}
        />
      </StatStrip>

      <div className="grid gap-8 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <SectionTitle
            aside={
              <Link href="/jobs" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                All jobs <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          >
            Recent jobs
          </SectionTitle>
          <JobsTable limit={5} />
        </section>
        <section>
          <SectionTitle>Where candidates are</SectionTitle>
          <div className="rounded-lg border bg-card p-4">
            <StageBar counts={stages} />
          </div>
        </section>
      </div>
    </div>
  );
}
