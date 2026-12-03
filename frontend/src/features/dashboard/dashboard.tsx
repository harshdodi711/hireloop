"use client";

import { ArrowRight, Briefcase, CircleDollarSign, FileText, ListChecks, Plus, Send, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";

import { AgentPipeline, HeroIllustration } from "@/components/hl/illustrations";
import { ChartCard, Funnel } from "@/components/hl/charts";
import { OrbitArt } from "@/components/hl/ornaments";
import { SectionTitle } from "@/components/hl/page";
import { StageBar } from "@/components/hl/stage-bar";
import { Stat, StatStrip } from "@/components/hl/stats";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { WaitingList } from "@/features/approvals/waiting-list";
import { JobsTable } from "@/features/jobs/jobs-table";
import { useOverview } from "@/lib/api/hooks";
import { formatUsd, plural } from "@/lib/format";

const HOW = [
  { icon: FileText, title: "Add a job and resumes", body: "Describe the role and upload PDFs. Names and contact details are masked before the AI reads anything." },
  { icon: ListChecks, title: "The AI scores, you approve", body: "It drafts criteria, scores every candidate with a quote from the resume, and asks you before each decision." },
  { icon: Send, title: "Interview the best", body: "Approve a shortlist, then approve each interview email. Nothing is sent without you." },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** The recruiter's home: what needs a decision first, then how hiring is going. */
export function Dashboard() {
  const { data, isPending, error } = useOverview();

  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (isPending) {
    return (
      <div className="space-y-6" aria-busy>
        <Skeleton className="h-14 w-80" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  const { totals, stages, cost, waiting_on_you } = data;
  const waiting = waiting_on_you.length;

  const first = waiting_on_you[0];
  const header = (
    <section
      className="relative mb-8 overflow-hidden rounded-2xl p-6 text-white shadow-[inset_0_1px_0_oklch(1_0_0/0.18),0_8px_30px_-12px_oklch(0.4_0.2_290/0.5)] sm:p-8"
      style={{ backgroundImage: "linear-gradient(135deg, oklch(0.5 0.23 300) 0%, oklch(0.4 0.21 280) 55%, oklch(0.3 0.15 268) 100%)" }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ backgroundImage: "radial-gradient(26rem 14rem at 0% 0%, oklch(1 0 0 / 0.16), transparent 70%)" }}
      />
      <OrbitArt
        className="pointer-events-none absolute top-1/2 -right-10 hidden h-[135%] w-auto -translate-y-1/2 md:block"
      />
      <div className="relative max-w-md">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{greeting()}</h1>
        <p className="mt-1.5 text-sm text-white/75">
          {totals.jobs === 0
            ? "Let's set up your first job."
            : waiting > 0
              ? `${plural(waiting, "decision")} waiting for you. The AI is paused until you answer.`
              : "Nothing is waiting on you. The AI will tell you when it needs a decision."}
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          {first && (
            <Link
              href={`/jobs/${first.job_id}?tab=approvals`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-sm font-medium text-[oklch(0.35_0.2_285)] shadow-sm transition-opacity hover:opacity-90"
            >
              Review now
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
          <Link
            href="/jobs/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3.5 text-sm font-medium ring-1 ring-white/25 transition-colors hover:bg-white/25"
          >
            <Plus className="size-4" aria-hidden />
            New job
          </Link>
        </div>
      </div>
    </section>
  );

  if (totals.jobs === 0) {
    return (
      <div>
        <div className="mb-10 grid items-center gap-6 md:grid-cols-[1.1fr_1fr]">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Hire smarter.
              <br />
              <span className="text-primary">Hire fairer.</span>
            </h1>
            <p className="mt-3 max-w-md text-sm text-muted-foreground">
              An AI assistant that screens and scores every resume with a quote as proof, and asks you before every decision.
            </p>
            <Link href="/jobs/new" className={`${buttonVariants({ size: "lg" })} mt-5`}>
              Create your first job
              <ArrowRight data-icon="inline-end" />
            </Link>
          </div>
          <HeroIllustration />
        </div>
        <SectionTitle>How HireLoop works</SectionTitle>
        <ol className="grid gap-4 sm:grid-cols-3">
          {HOW.map((step, i) => (
            <li key={step.title} className="surface rounded-xl p-5">
              <span className="flex size-10 items-center justify-center rounded-lg bg-ai-soft text-ai">
                <step.icon className="size-5" aria-hidden />
              </span>
              <p className="mt-4 text-sm font-semibold">
                <span className="num mr-1.5 text-muted-foreground">{i + 1}.</span>
                {step.title}
              </p>
              <p className="mt-1.5 text-sm text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
        <SectionTitle className="mt-10">Your AI team</SectionTitle>
        <AgentPipeline />
      </div>
    );
  }

  return (
    <div>
      {header}
      <div className="space-y-8">
        <section aria-label="Needs you">
          <SectionTitle>Needs your decision</SectionTitle>
          <WaitingList />
        </section>

        <StatStrip>
          <Stat icon={Briefcase} label="Active jobs" value={totals.active_jobs} hint={`${totals.jobs} in total`} />
          <Stat icon={Users} label="Candidates" value={totals.candidates} hint={`${totals.scored} scored with quotes`} />
          <Stat
            icon={TriangleAlert}
            label="Need review"
            value={totals.needs_review}
            tone={totals.needs_review > 0 ? "warning" : undefined}
            hint={totals.needs_review > 0 ? "the AI could not score these" : "none"}
          />
          <Stat
            icon={CircleDollarSign}
            label="Estimated cost"
            value={formatUsd(cost.total_usd)}
            hint={cost.per_scored_candidate_usd !== null ? `${formatUsd(cost.per_scored_candidate_usd)} per candidate` : "no usage yet"}
          />
        </StatStrip>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <ChartCard title="Hiring funnel" note="all jobs">
            <Funnel
              steps={[
                { label: "Resumes added", value: Object.values(stages).reduce((n, v) => n + v, 0) },
                { label: "Scored", value: (stages.screening ?? 0) + (stages.shortlisted ?? 0) + (stages.interview ?? 0) + (stages.rejected ?? 0) },
                { label: "Shortlisted", value: (stages.shortlisted ?? 0) + (stages.interview ?? 0) },
                { label: "Invited", value: stages.interview ?? 0 },
              ]}
            />
          </ChartCard>
          <ChartCard title="Where candidates are">
            <StageBar counts={stages} />
          </ChartCard>
        </div>

        <section aria-label="Recent jobs">
          <SectionTitle
            aside={
              <Link href="/jobs" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                All jobs <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          >
            Recent jobs
          </SectionTitle>
          <JobsTable limit={4} />
        </section>

        <section aria-label="Your AI team">
          <SectionTitle>Your AI team</SectionTitle>
          <AgentPipeline />
        </section>
      </div>
    </div>
  );
}
