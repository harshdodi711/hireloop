"use client";

import { motion } from "motion/react";
import Link from "next/link";

import { EmptyState, SectionTitle } from "@/components/hl/page";
import { Stat, StatStrip } from "@/components/hl/stats";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useOverview } from "@/lib/api/hooks";
import { formatTokens, formatUsd, timeAgo } from "@/lib/format";

import { EvalSection } from "./eval-section";

function CostByJob() {
  const { data, error } = useOverview();
  if (error) return <EmptyState title="Could not load costs" description={error.message} />;
  if (!data) return <Skeleton className="h-40 w-full" />;

  const { cost, totals } = data;
  const max = Math.max(...cost.by_job.map((j) => j.cost_usd), 0);
  return (
    <div className="space-y-4">
      <StatStrip>
        <Stat label="Estimated cost" value={formatUsd(cost.total_usd)} hint="across all jobs" />
        <Stat
          label="Per scored candidate"
          value={cost.per_scored_candidate_usd === null ? "n/a" : formatUsd(cost.per_scored_candidate_usd)}
          hint={`${totals.scored} scored`}
        />
        <Stat label="Jobs with usage" value={cost.by_job.length} hint={`${totals.jobs} jobs in total`} />
      </StatStrip>

      {cost.by_job.length === 0 ? (
        <EmptyState title="No AI usage yet" description="Run a job and its cost appears here." />
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Job</TableHead>
                <TableHead className="w-24 text-right">AI calls</TableHead>
                <TableHead className="w-28 text-right">Text</TableHead>
                <TableHead className="w-56">Cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cost.by_job.map((j) => (
                <TableRow key={j.job_id}>
                  <TableCell>
                    <Link href={`/jobs/${j.job_id}?tab=costs`} className="font-medium hover:underline">
                      {j.job_title}
                    </Link>
                    <p className="text-xs text-muted-foreground">created {timeAgo(j.created_at)}</p>
                  </TableCell>
                  <TableCell className="num text-right">{j.calls}</TableCell>
                  <TableCell className="num text-right">{formatTokens(j.tokens)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <motion.div
                          className="h-full rounded-full bg-primary"
                          initial={{ width: 0 }}
                          animate={{ width: max ? `${(j.cost_usd / max) * 100}%` : 0 }}
                          transition={{ duration: 0.4 }}
                        />
                      </div>
                      <span className="num w-16 text-right text-sm">{formatUsd(j.cost_usd)}</span>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {cost.unpriced_models.length > 0 && (
        <p className="text-xs text-warning">No price on file for {cost.unpriced_models.join(", ")}.</p>
      )}
    </div>
  );
}

export function Analytics() {
  return (
    <div className="space-y-10">
      <section>
        <SectionTitle>Cost</SectionTitle>
        <CostByJob />
      </section>
      <EvalSection />
    </div>
  );
}
