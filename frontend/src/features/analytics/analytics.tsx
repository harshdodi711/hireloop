"use client";

import { CircleDollarSign, Cpu, Layers } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";

import { ChartCard } from "@/components/hl/charts";
import { EmptyState } from "@/components/hl/page";
import { Stat, StatStrip } from "@/components/hl/stats";
import { Skeleton } from "@/components/ui/skeleton";
import { useOverview } from "@/lib/api/hooks";
import { formatTokens, formatUsd, timeAgo } from "@/lib/format";

import { EvalSection } from "./eval-section";

function Heading({ title, note }: { title: string; note: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>
    </div>
  );
}

function CostByJob() {
  const { data, error } = useOverview();
  if (error) return <EmptyState title="Could not load costs" description={error.message} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;

  const { cost, totals } = data;
  const max = Math.max(...cost.by_job.map((j) => j.cost_usd), 0);
  const calls = cost.by_job.reduce((n, j) => n + j.calls, 0);
  return (
    <div className="space-y-4">
      <StatStrip>
        <Stat icon={CircleDollarSign} label="Total spend" value={formatUsd(cost.total_usd)} hint="across all jobs" />
        <Stat
          icon={Layers}
          label="Per scored candidate"
          value={cost.per_scored_candidate_usd === null ? "n/a" : formatUsd(cost.per_scored_candidate_usd)}
          hint={`${totals.scored} scored`}
        />
        <Stat icon={Cpu} label="AI calls" value={calls} hint={`${cost.by_job.length} of ${totals.jobs} jobs used the AI`} />
      </StatStrip>

      {cost.by_job.length === 0 ? (
        <EmptyState title="No AI usage yet" description="Run a job and its cost appears here." />
      ) : (
        <ChartCard title="Cost by job" note="longest bar is the most expensive job">
          <ul className="space-y-4">
            {cost.by_job.map((j) => (
              <li key={j.job_id}>
                <div className="flex items-baseline justify-between gap-3">
                  <Link href={`/jobs/${j.job_id}?tab=costs`} className="min-w-0 truncate text-sm font-medium hover:underline">
                    {j.job_title}
                  </Link>
                  <span className="num shrink-0 text-sm">{formatUsd(j.cost_usd)}</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-primary to-ai"
                    initial={{ width: 0 }}
                    animate={{ width: max ? `${(j.cost_usd / max) * 100}%` : 0 }}
                    transition={{ duration: 0.5, ease: "easeOut" }}
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {j.calls} AI call{j.calls === 1 ? "" : "s"} · {formatTokens(j.tokens)} text · created {timeAgo(j.created_at)}
                </p>
              </li>
            ))}
          </ul>
        </ChartCard>
      )}
      {cost.unpriced_models.length > 0 && (
        <p className="text-xs text-warning">No price on file for {cost.unpriced_models.join(", ")}.</p>
      )}
    </div>
  );
}

export function Analytics() {
  return (
    <div className="space-y-12">
      <section>
        <Heading title="Quality" note="How well the AI behaves on a fixed set of test resumes. Misses are shown as measured, not hidden." />
        <EvalSection />
      </section>
      <section>
        <Heading title="Cost" note="What the AI calls cost, per job and per scored candidate." />
        <CostByJob />
      </section>
    </div>
  );
}
