"use client";

import { ArrowRight, FileText, ListChecks, MessagesSquare, Plus } from "lucide-react";
import Link from "next/link";

import { Panel } from "@/components/hl/charts";
import { Rise } from "@/components/hl/motion";
import { EmptyState, PageHeader, SectionTitle } from "@/components/hl/page";
import { FieldLegend, ScoreField } from "@/components/hl/score-field";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { WaitingList } from "@/features/approvals/waiting-list";
import { JobsTable } from "@/features/jobs/jobs-table";
import { useJobs, useOverview, usePool } from "@/lib/api/hooks";
import { plural } from "@/lib/format";

import { fieldLanes } from "./field-lanes";

const HOW = [
  { icon: FileText, title: "Describe the job", body: "Paste a job description and answer a few questions. You lock the criteria everyone is scored on." },
  { icon: ListChecks, title: "The AI reads every resume", body: "Names and contact details are masked first. Each score comes with the exact quote behind it." },
  { icon: MessagesSquare, title: "You decide who to meet", body: "Approve or change the shortlist. Each person you pick gets their own interview questions." },
];

function Welcome() {
  return (
    <div className="py-8 sm:py-14">
      <Rise>
        <h1 className="max-w-3xl font-heading text-4xl leading-[1.08] font-semibold tracking-tight sm:text-6xl">
          Every score comes with the sentence that earned it.
        </h1>
        <p className="mt-5 max-w-xl text-base text-muted-foreground">
          HireLoop reads the resumes, shows its evidence, and stops for your decision before anyone moves forward.
        </p>
        <Link href="/jobs/new" className={`${buttonVariants({ size: "lg" })} mt-7`}>
          Create your first job
          <ArrowRight data-icon="inline-end" />
        </Link>
      </Rise>
      <ol className="mt-16 grid gap-8 border-t pt-8 sm:grid-cols-3">
        {HOW.map((step, i) => (
          <li key={step.title}>
            <Rise i={i + 2}>
              <step.icon className="size-5 text-primary" aria-hidden />
              <p className="mt-3 font-heading text-lg font-semibold">
                {i + 1}. {step.title}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
            </Rise>
          </li>
        ))}
      </ol>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-6" aria-busy>
      <Skeleton className="h-10 w-96 max-w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-72 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

/** Home: what is waiting for you, your jobs, and where everyone stands. */
export function Home() {
  const overview = useOverview();
  const jobs = useJobs().data;
  const pool = usePool().data;

  if (overview.error) return <EmptyState title="Could not load your jobs" description={overview.error.message} />;
  if (!overview.data || !jobs || !pool) return <HomeSkeleton />;

  const { totals, waiting_on_you: waiting } = overview.data;
  if (totals.jobs === 0) return <Welcome />;
  const lanes = fieldLanes(jobs, pool);

  return (
    <div className="space-y-8">
      <PageHeader
        title={waiting.length > 0 ? `${plural(waiting.length, "decision")} waiting for you` : "Nothing is waiting for you"}
        description={
          waiting.length > 0
            ? "The AI has stopped at these points and continues once you answer."
            : "The AI will stop and ask here when it needs a decision."
        }
        actions={
          <Link href="/jobs/new" className={`${buttonVariants({ variant: waiting.length > 0 ? "outline" : "default" })} md:hidden`}>
            <Plus data-icon="inline-start" />
            New job
          </Link>
        }
      />

      {waiting.length > 0 && (
        <Rise>
          <WaitingList items={waiting} />
        </Rise>
      )}

      <Rise i={1}>
        <SectionTitle
          aside={
            jobs.length > 5 && (
              <Link href="/jobs" className="text-xs font-medium text-primary hover:underline">
                All {jobs.length} jobs
              </Link>
            )
          }
        >
          Your jobs
        </SectionTitle>
        <JobsTable limit={5} compact />
      </Rise>

      {lanes.length > 0 && (
        <Rise i={2}>
          <Panel
            title="Where everyone stands"
            note="Each dot is a candidate at their score out of 5. Open one to see the evidence."
            aside={
              <Link href="/candidates" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                All candidates
                <ArrowRight data-icon="inline-end" />
              </Link>
            }
            table={{
              head: ["Candidate", "Job", "Score", "Rank"],
              rows: lanes.flatMap((l) =>
                [...l.points].sort((a, b) => b.score - a.score).map((p) => [p.label, l.label, p.score.toFixed(1), p.rank ?? ""]),
              ),
            }}
          >
            <ScoreField lanes={lanes} />
            <FieldLegend className="mt-4" />
          </Panel>
        </Rise>
      )}
    </div>
  );
}
