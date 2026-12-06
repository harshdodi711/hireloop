"use client";

import { ArrowRight, Bot, Briefcase, CircleDollarSign, Cpu, FileText, ListChecks, Plus, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";

import { AgentPipeline, HeroIllustration } from "@/components/hl/illustrations";
import { ChartCard } from "@/components/hl/charts";
import { OrbitArt } from "@/components/hl/ornaments";
import { SectionTitle } from "@/components/hl/page";
import { Stat, StatStrip } from "@/components/hl/stats";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { WaitingList } from "@/features/approvals/waiting-list";
import { NeedsAttention } from "./panels";
import { JobsTable } from "@/features/jobs/jobs-table";
import { useOverview, useShowCost } from "@/lib/api/hooks";
import { formatTokens, formatUsd, plural } from "@/lib/format";

const HOW = [
  { icon: FileText, title: "Add a job and resumes", body: "Describe the role and upload PDFs. Names and contact details are masked before the AI reads anything." },
  { icon: ListChecks, title: "The AI scores, you approve", body: "It drafts criteria, scores every candidate with a quote from the resume, and asks you before each decision." },
  { icon: Bot, title: "AI interviews the best", body: "Approve a shortlist and the AI prepares tailored questions for your AI Interview Agent." },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** Where the AI use went, one bar per job, biggest first: dollars when priced, else tokens. */
function SpendByJob({
  jobs,
  showCost,
}: {
  jobs: { job_id: string; job_title: string; calls: number; tokens: number; cost_usd: number }[];
  showCost: boolean;
}) {
  const metric = (r: { tokens: number; cost_usd: number }) => (showCost ? r.cost_usd : r.tokens);
  const rows = [...jobs].sort((a, b) => metric(b) - metric(a)).slice(0, 5);
  const peak = Math.max(0.0001, ...rows.map(metric));
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">No AI usage yet.</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.job_id}>
          <Link href={`/jobs/${r.job_id}`} className="group block">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate group-hover:underline">{r.job_title}</span>
              <span className="num shrink-0 font-medium">
                {showCost ? formatUsd(r.cost_usd) : `${formatTokens(r.tokens)} tokens`}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-gradient-to-r from-primary to-ai" style={{ width: `${Math.max(3, (metric(r) / peak) * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {plural(r.calls, "AI call")}
              {showCost ? ` · ${formatTokens(r.tokens)} tokens` : ""}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The recruiter's home: what needs a decision first, then how hiring is going. */
export function Dashboard() {
  const { data, isPending, error } = useOverview();
  const showCost = useShowCost();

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

  const { totals, cost, waiting_on_you } = data;
  const totalTokens = cost.by_job.reduce((n, j) => n + j.tokens, 0);
  const totalCalls = cost.by_job.reduce((n, j) => n + j.calls, 0);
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
          {showCost ? (
            <Stat
              icon={CircleDollarSign}
              label="Estimated cost"
              value={formatUsd(cost.total_usd)}
              hint={cost.per_scored_candidate_usd !== null ? `${formatUsd(cost.per_scored_candidate_usd)} per candidate` : "no usage yet"}
            />
          ) : (
            <Stat
              icon={Cpu}
              label="AI tokens used"
              value={formatTokens(totalTokens)}
              hint={totalCalls > 0 ? plural(totalCalls, "AI call") : "no usage yet"}
            />
          )}
        </StatStrip>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <NeedsAttention />
          <ChartCard
            title={showCost ? "AI spend by job" : "AI usage by job"}
            note={showCost ? formatUsd(cost.total_usd) : `${formatTokens(totalTokens)} tokens`}
          >
            <SpendByJob jobs={cost.by_job} showCost={showCost} />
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

      </div>
    </div>
  );
}
