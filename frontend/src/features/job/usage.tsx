"use client";

import Link from "next/link";

import { Panel, RankedBars } from "@/components/hl/charts";
import { CountUp, FORWARD, Rise } from "@/components/hl/motion";
import { EmptyState } from "@/components/hl/page";
import { Stat, StatStrip } from "@/components/hl/stats";
import { Skeleton } from "@/components/ui/skeleton";
import { useShowCost, useUsage } from "@/lib/api/hooks";
import { formatTokens, formatUsd, plural } from "@/lib/format";
import { stepName } from "@/lib/labels";

import { useCandidateLabel } from "./candidate-names";

/** What the AI used on this job, by step and by candidate. */
export function JobUsage({ jobId }: { jobId: string }) {
  const usage = useUsage(jobId);
  const label = useCandidateLabel();
  const byCost = useShowCost();
  if (usage.error) return <EmptyState title="Could not load AI usage" description={usage.error.message} />;
  if (!usage.data) return <Skeleton className="h-96 w-full" />;
  const { total, by_node, by_candidate, avg_cost_per_candidate, unpriced_models, langfuse_enabled } = usage.data;
  if (total.calls === 0) return <EmptyState title="No AI calls yet" description="Usage appears here as soon as the AI starts working on this job." />;

  const tokens = (u: { input_tokens: number; output_tokens: number }) => u.input_tokens + u.output_tokens;
  const metric = (u: { input_tokens: number; output_tokens: number; cost_usd: number }) => (byCost ? u.cost_usd : tokens(u));
  const show = (n: number) => (byCost ? formatUsd(n) : `${formatTokens(n)} tokens`);
  type Use = { calls: number; input_tokens: number; output_tokens: number; cost_usd: number };
  const bars = <T extends Use>(rows: T[], key: (r: T) => string, name: (r: T) => string) =>
    [...rows]
      .sort((a, b) => metric(b) - metric(a))
      .map((r) => ({ key: key(r), label: name(r), value: metric(r), display: show(metric(r)), note: `${plural(r.calls, "AI call")}${byCost ? `, ${formatTokens(tokens(r))} tokens` : ""}` }));
  const table = <T extends Use>(rows: T[], what: string, name: (r: T) => string) => ({
    head: [what, "Calls", "Read", "Written", "Cost"],
    rows: rows.map((r) => [name(r), r.calls, r.input_tokens.toLocaleString("en"), r.output_tokens.toLocaleString("en"), formatUsd(r.cost_usd)]),
  });

  return (
    <div className="space-y-6">
      <Rise>
        <StatStrip>
          {byCost && <Stat label="Estimated cost" value={<CountUp value={total.cost_usd} as="usd" />} hint="this job so far" />}
          {byCost && avg_cost_per_candidate !== null && <Stat label="Per candidate" value={<CountUp value={avg_cost_per_candidate} as="usd" />} hint={`average of ${by_candidate.length}`} />}
          <Stat label="Tokens" value={<CountUp value={tokens(total)} as="tokens" />} hint={`${formatTokens(total.input_tokens)} read, ${formatTokens(total.output_tokens)} written`} />
          <Stat label="AI calls" value={<CountUp value={total.calls} />} />
        </StatStrip>
      </Rise>
      <Rise i={1} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Panel title="By step" note="What the AI was doing." table={table(by_node, "Step", (r) => stepName(r.node))}>
          <RankedBars rows={bars(by_node, (r) => r.node, (r) => stepName(r.node))} />
        </Panel>
        {by_candidate.length > 0 && (
          <Panel title="By candidate" note={by_candidate.length > 10 ? "The ten highest. The table has everyone." : undefined} table={table(by_candidate, "Candidate", (r) => label(r.candidate_id))}>
            <RankedBars rows={bars(by_candidate, (r) => r.candidate_id, (r) => label(r.candidate_id)).slice(0, 10)} />
          </Panel>
        )}
      </Rise>
      <p className="text-xs text-muted-foreground">
        {byCost ? "Costs are estimates from list prices. " : "Token counts come from the model provider. "}
        {unpriced_models.length > 0 && `No price on file for ${unpriced_models.join(", ")}. `}
        {langfuse_enabled && "Every call is also traced in Langfuse. "}
        <Link href="/usage" transitionTypes={FORWARD} className="font-medium text-primary hover:underline">
          Usage across all jobs
        </Link>
      </p>
    </div>
  );
}
