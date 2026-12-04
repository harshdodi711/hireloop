"use client";

import { motion } from "motion/react";
import { CircleAlert } from "lucide-react";
import Link from "next/link";

import { EmptyState, SectionTitle } from "@/components/hl/page";
import { Stat, StatStrip } from "@/components/hl/stats";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Usage } from "@/lib/api/client";
import { useShowCost, useUsage } from "@/lib/api/hooks";
import { formatTokens, formatUsd, plural } from "@/lib/format";

import { useCandidateLabel } from "./candidate-names";

/** Agent steps as a recruiter would name them. Unknown steps fall back to the raw name. */
const NODE_LABEL: Record<string, string> = {
  draft_rubric: "Drafting criteria",
  screen_candidate: "Scoring candidates",
  critic: "Checking quotes",
  interview_kit: "Interview questions",
  draft_email: "Writing emails",
};

function CostSection({ usage }: { usage: Usage }) {
  const label = useCandidateLabel();
  const showCost = useShowCost();
  const { total, by_node, by_candidate } = usage;
  const maxTokens = Math.max(...by_node.map((n) => n.input_tokens + n.output_tokens), 1);

  if (total.calls === 0) {
    return (
      <EmptyState
        title="No AI calls yet"
        description="Usage appears here as soon as the AI starts working: how much text each step processed."
      />
    );
  }

  return (
    <div className="space-y-8">
      <StatStrip>
        {showCost ? (
          <>
            <Stat label="Estimated cost" value={formatUsd(total.cost_usd)} hint="this job so far" />
            <Stat
              label="Per candidate"
              value={usage.avg_cost_per_candidate === null ? "n/a" : formatUsd(usage.avg_cost_per_candidate)}
              hint={`average over ${plural(by_candidate.length, "candidate")}`}
            />
          </>
        ) : (
          <Stat
            label="Per candidate"
            value={
              by_candidate.length > 0
                ? formatTokens(
                    Math.round(
                      by_candidate.reduce((n, c) => n + c.input_tokens + c.output_tokens, 0) / by_candidate.length,
                    ),
                  )
                : "n/a"
            }
            hint={`tokens, average over ${plural(by_candidate.length, "candidate")}`}
          />
        )}
        <Stat
          label="Text processed"
          value={formatTokens(total.input_tokens + total.output_tokens)}
          hint={`${formatTokens(total.input_tokens)} read · ${formatTokens(total.output_tokens)} written (tokens)`}
        />
        <Stat label="AI calls" value={String(total.calls)} />
      </StatStrip>

      {showCost && usage.unpriced_models.length > 0 && (
        <p className="flex items-center gap-2 text-xs text-warning">
          <CircleAlert className="size-3.5" aria-hidden />
          No price on file for {usage.unpriced_models.join(", ")}: those calls show tokens but no cost.
        </p>
      )}

      <section>
        <SectionTitle>Where it went, by step</SectionTitle>
        <div className="surface overflow-hidden rounded-xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Step</TableHead>
                <TableHead className="w-24 text-right">Calls</TableHead>
                <TableHead className="w-64">Text processed</TableHead>
                {showCost && <TableHead className="w-28 text-right">Cost</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {by_node.map((n) => {
                const tokens = n.input_tokens + n.output_tokens;
                return (
                  <TableRow key={n.node}>
                    <TableCell className="font-medium">{NODE_LABEL[n.node] ?? n.node}</TableCell>
                    <TableCell className="num text-right">{n.calls}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <motion.div
                            className="h-full rounded-full bg-primary"
                            initial={{ width: 0 }}
                            animate={{ width: `${(tokens / maxTokens) * 100}%` }}
                            transition={{ duration: 0.4, ease: "easeOut" }}
                          />
                        </div>
                        <span className="num w-12 text-right text-xs text-muted-foreground">{formatTokens(tokens)}</span>
                      </div>
                    </TableCell>
                    {showCost && <TableCell className="num text-right">{formatUsd(n.cost_usd)}</TableCell>}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>

      {by_candidate.length > 0 && (
        <section>
          <SectionTitle>Per candidate</SectionTitle>
          <div className="surface max-h-72 overflow-y-auto rounded-xl">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Candidate</TableHead>
                  <TableHead className="w-24 text-right">Calls</TableHead>
                  <TableHead className="w-28 text-right">Text</TableHead>
                  {showCost && <TableHead className="w-28 text-right">Cost</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {by_candidate.map((c) => (
                  <TableRow key={c.candidate_id}>
                    <TableCell className="font-medium">{label(c.candidate_id)}</TableCell>
                    <TableCell className="num text-right">{c.calls}</TableCell>
                    <TableCell className="num text-right">{formatTokens(c.input_tokens + c.output_tokens)}</TableCell>
                    {showCost && <TableCell className="num text-right">{formatUsd(c.cost_usd)}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        {showCost
          ? "Estimated from list prices; your provider's bill may differ. "
          : "Token counts as reported by the model provider; free tiers and local models have no dollar cost. "}
        {usage.langfuse_enabled
          ? "Every call is also traced in Langfuse, tagged with this job and candidate. "
          : "Add Langfuse keys to also get a full trace of every call. "}
        How well the AI performs on test resumes is under{" "}
        <Link href="/analytics" className="font-medium text-primary hover:underline">
          Insights
        </Link>
        .
      </p>
    </div>
  );
}

export function Insights({ jobId }: { jobId: string }) {
  const usage = useUsage(jobId);
  if (usage.error) return <EmptyState title="Could not load costs" description={usage.error.message} />;
  if (!usage.data) return <Skeleton className="h-64 w-full" />;
  return <CostSection usage={usage.data} />;
}
