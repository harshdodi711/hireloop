"use client";

import Link from "next/link";
import { useState } from "react";

import { Columns, Panel, RankedBars } from "@/components/hl/charts";
import { Segmented } from "@/components/hl/controls";
import { CountUp, FORWARD, Rise } from "@/components/hl/motion";
import { EmptyState } from "@/components/hl/page";
import { Stat, StatStrip } from "@/components/hl/stats";
import { describeModel } from "@/components/layout/model-badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { UsageGroup } from "@/lib/api/client";
import { useOverview, useQuota, useShowCost, useUsageReport } from "@/lib/api/hooks";
import { formatTokens, formatUsd, plural } from "@/lib/format";
import { stepName } from "@/lib/labels";
import { cn } from "@/lib/utils";

const RANGES = [7, 30, 90];
const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" });

/** How much the AI was used: over time, by step, by model and by job. */
export function UsageAndCost() {
  const [days, setDays] = useState(30);
  const priced = useShowCost();
  const [unit, setUnit] = useState<"cost" | "tokens" | null>(null);
  const report = useUsageReport(days);
  const overview = useOverview().data;
  const quota = useQuota().data;

  if (report.error) return <EmptyState title="Could not load usage" description={report.error.message} />;
  if (!report.data || !overview) return <Skeleton className="h-96 w-full" />;

  // Free and local models have no price, so tokens are the honest default there.
  const byCost = (unit ?? (priced ? "cost" : "tokens")) === "cost";
  const show = (n: number) => (byCost ? formatUsd(n) : formatTokens(n));
  const metric = (g: { cost_usd: number; tokens: number }) => (byCost ? g.cost_usd : g.tokens);
  const other = (g: UsageGroup) => `${plural(g.calls, "AI call")}, ${byCost ? `${formatTokens(g.tokens)} tokens` : formatUsd(g.cost_usd)}`;
  const { by_day, by_step, by_model, unpriced_models } = report.data;
  const total = by_day.reduce((t, d) => ({ calls: t.calls + d.calls, tokens: t.tokens + d.tokens, cost: t.cost + d.cost_usd }), { calls: 0, tokens: 0, cost: 0 });
  const bars = (groups: UsageGroup[], name: (n: string) => string) =>
    [...groups].sort((a, b) => metric(b) - metric(a)).map((g) => ({ key: g.name, label: name(g.name), value: metric(g), display: show(metric(g)), note: other(g) }));
  const table = (groups: UsageGroup[], what: string, name: (n: string) => string) => ({
    head: [what, "Calls", "Tokens", "Cost"],
    rows: groups.map((g) => [name(g.name), g.calls, g.tokens.toLocaleString("en"), formatUsd(g.cost_usd)]),
  });
  const model = (n: string) => describeModel(n).model;

  return (
    <div className={cn("space-y-6 transition-opacity", report.isPlaceholderData && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Period" value={days} onChange={setDays} options={RANGES.map((d) => ({ value: d, label: `${d} days` }))} />
        <Segmented
          label="Show as"
          value={byCost ? "cost" : "tokens"}
          onChange={setUnit}
          options={[
            { value: "cost", label: "Cost" },
            { value: "tokens", label: "Tokens" },
          ]}
        />
      </div>

      <Rise>
        <StatStrip>
          <Stat label="Estimated cost" value={<CountUp value={total.cost} as="usd" />} hint={`last ${days} days`} />
          <Stat label="Tokens" value={<CountUp value={total.tokens} as="tokens" />} hint="read and written" />
          <Stat label="AI calls" value={<CountUp value={total.calls} />} hint={`last ${days} days`} />
          <Stat
            label="Cost per scored candidate"
            value={overview.cost.per_scored_candidate_usd === null ? "None yet" : <CountUp value={overview.cost.per_scored_candidate_usd} as="usd" />}
            hint="all time"
          />
          {quota && (
            <Stat
              label="Tokens today"
              value={<CountUp value={quota.tokens_today} as="tokens" />}
              tone={quota.daily_budget && quota.tokens_today > quota.daily_budget * 0.8 ? "warning" : undefined}
              hint={quota.daily_budget ? `of a ${formatTokens(quota.daily_budget)} daily limit` : "no daily limit set"}
            />
          )}
        </StatStrip>
      </Rise>

      {total.calls === 0 ? (
        <EmptyState title={`No AI use in the last ${days} days`} description="Choose a longer period, or start screening a job." />
      ) : (
        <>
          <Rise i={1}>
            <Panel title={byCost ? "Cost per day" : "Tokens per day"} note="Days are in UTC." table={table([...by_day].reverse(), "Day", shortDay)}>
              <Columns
                format={show}
                data={by_day.map((d) => ({ label: shortDay(d.name), title: shortDay(d.name), value: metric(d), display: show(metric(d)), note: other(d) }))}
              />
            </Panel>
          </Rise>
          <Rise i={2} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <Panel title="By step" note="What the AI was doing." table={table(by_step, "Step", stepName)}>
              <RankedBars rows={bars(by_step, stepName)} />
            </Panel>
            <Panel title="By model" table={table(by_model, "Model", model)}>
              <RankedBars rows={bars(by_model, model)} />
            </Panel>
          </Rise>
        </>
      )}

      {overview.cost.by_job.length > 0 && (
        <Rise i={3}>
          <Panel title="By job" note="All time.">
            <RankedBars
              rows={[...overview.cost.by_job]
                .sort((a, b) => metric(b) - metric(a))
                .map((j) => ({
                  key: j.job_id,
                  label: (
                    <Link href={`/jobs/${j.job_id}/usage`} transitionTypes={FORWARD} className="hover:text-primary">
                      {j.job_title}
                    </Link>
                  ),
                  value: metric(j),
                  display: show(metric(j)),
                  note: `${plural(j.calls, "AI call")}, ${byCost ? `${formatTokens(j.tokens)} tokens` : formatUsd(j.cost_usd)}`,
                }))}
            />
          </Panel>
        </Rise>
      )}
      <p className="text-xs text-muted-foreground">
        Costs are estimates from list prices. Your provider&apos;s bill is the real number.
        {unpriced_models.length > 0 && ` No price on file for ${unpriced_models.map(model).join(", ")}, so their cost is not counted.`}
      </p>
    </div>
  );
}
