"use client";

import { FlaskConical } from "lucide-react";

import { EmptyState, SectionTitle } from "@/components/hl/page";
import { Chip } from "@/components/hl/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { EvalMetric, EvalReport } from "@/lib/api/client";
import { useLatestEval } from "@/lib/api/hooks";
import { formatUsd, timeAgo } from "@/lib/format";

function ResultChip({ metric }: { metric: EvalMetric }) {
  if (metric.passed === null) return <Chip>Not measured</Chip>;
  return metric.passed ? <Chip tone="success">Meets target</Chip> : <Chip tone="warning">Below target</Chip>;
}

function Report({ report }: { report: EvalReport }) {
  return (
    <section>
      <SectionTitle aside={<span className="text-xs text-muted-foreground">measured {timeAgo(report.created_at)}</span>}>
        Quality checks
      </SectionTitle>
      <p className="mb-3 max-w-2xl text-sm text-muted-foreground">
        How well the AI behaves on a fixed set of test resumes. Results are shown as measured, including any that miss
        their target.
      </p>
      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Check</TableHead>
              <TableHead className="w-32 text-right">Measured</TableHead>
              <TableHead className="w-44">Target</TableHead>
              <TableHead className="w-36">Result</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.metrics.map((m) => (
              <TableRow key={m.id} className="align-top">
                <TableCell>
                  <p className="font-medium">{m.name}</p>
                  <p className="mt-0.5 max-w-xl text-xs text-muted-foreground">{m.description}</p>
                  {m.detail && <p className="mt-1 max-w-xl text-xs text-muted-foreground">{m.detail}</p>}
                </TableCell>
                <TableCell className="num text-right">{m.display}</TableCell>
                <TableCell className="num text-xs text-muted-foreground">{m.target}</TableCell>
                <TableCell>
                  <ResultChip metric={m} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
        {report.notes.map((n) => (
          <li key={n}>• {n}</li>
        ))}
        <li>
          • Models: {report.models.fast} (scoring), {report.models.strong} (criteria, quote check). Embeddings:{" "}
          {report.embeddings}
          {report.cost_usd !== null && ` · this check cost about ${formatUsd(report.cost_usd)}`}.
        </li>
      </ul>
    </section>
  );
}

export function EvalSection() {
  const latest = useLatestEval();
  if (latest.isPending) return <Skeleton className="h-48 w-full" />;
  if (!latest.data) {
    return (
      <EmptyState
        icon={<FlaskConical />}
        title="No quality check has been run"
        description="Run `uv run hireloop eval` in the backend. It measures ranking, evidence faithfulness, retrieval, consistency, bias and prompt-injection resistance, and the results appear here."
      />
    );
  }
  return <Report report={latest.data} />;
}
