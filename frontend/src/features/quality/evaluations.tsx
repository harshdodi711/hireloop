"use client";

import { Check, ChevronDown, CircleAlert, FlaskConical, Minus, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";

import { Panel } from "@/components/hl/charts";
import { CountUp, Rise } from "@/components/hl/motion";
import { EmptyState, SectionTitle } from "@/components/hl/page";
import { describeEmbeddings, describeModel } from "@/components/layout/model-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CopyButton } from "@/features/interviews/kits";
import type { EvalBoard, EvalMetric, EvalReport } from "@/lib/api/client";
import { useEvalBoard, useQuota } from "@/lib/api/hooks";
import { formatUsd, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

import { GROUPS, groupOf, plainOf, scaleOf, tally } from "./metrics";

const COMMAND = "uv run hireloop eval";

const RESULT = {
  pass: { icon: Check, text: "Meets target", cls: "bg-success-soft text-success", bar: "bg-success" },
  miss: { icon: CircleAlert, text: "Below target", cls: "bg-warning-soft text-warning", bar: "bg-warning" },
  none: { icon: Minus, text: "Not measured", cls: "bg-muted text-muted-foreground", bar: "bg-muted-foreground" },
};
const resultOf = (m: EvalMetric) => RESULT[m.passed === null ? "none" : m.passed ? "pass" : "miss"];

/** Is the AI good enough to trust? Answered only with results from the models in use right now. */
export function Evaluations() {
  const board = useEvalBoard();
  if (board.error) return <EmptyState title="Could not load evaluations" description={board.error.message} />;
  if (!board.data) return <Skeleton className="h-96 w-full" />;
  const { current, reports } = board.data;
  const others = reports.filter((r) => r.created_at !== current?.created_at);

  return (
    <div className="space-y-10">
      <Rise className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Status board={board.data} />
        <ModelsInUse />
      </Rise>
      {current && <Report report={current} />}
      {others.length > 0 && <OtherModels reports={others} hasCurrent={!!current} />}
    </div>
  );
}

function Status({ board }: { board: EvalBoard }) {
  const { current, status, reason } = board;
  if (!current) {
    return (
      <section className="surface flex flex-col justify-center rounded-lg px-6 py-7">
        <h2 className="flex items-center gap-2.5 font-heading text-2xl font-semibold tracking-tight">
          <FlaskConical className="size-5 text-warning" aria-hidden />
          These models have not been tested here yet
        </h2>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
          {reason} Results from other models say nothing about how these behave, so none are shown as yours. Run the test suite in the
          <code className="mx-1 rounded bg-muted px-1 py-0.5 text-xs">backend</code> folder with your model key set:
        </p>
        <Command />
      </section>
    );
  }
  const { passed, measured, missed } = tally(current);
  return (
    <section className="surface rounded-lg px-6 py-6">
      <p className="text-sm text-muted-foreground">Tested {timeAgo(current.created_at)} with the models in use now</p>
      <p className="mt-1 font-heading text-5xl font-semibold tracking-tight">
        <CountUp value={passed} /> <span className="text-2xl text-muted-foreground">of {measured} checks meet their target</span>
      </p>
      <ul className="mt-5 flex gap-1" aria-label="Result of each check">
        {current.metrics.map((m, i) => (
          <motion.li
            key={m.id}
            title={`${m.name}: ${m.display}, ${resultOf(m).text.toLowerCase()}`}
            className={cn("h-2 flex-1 origin-left rounded-full", resultOf(m).bar)}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.4, delay: 0.1 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </ul>
      <p className="mt-4 text-sm">{missed.length === 0 ? "Every measured check meets its target." : <>Below target: {missed.map((m) => m.name).join(", ")}.</>}</p>
      {status === "outdated" && (
        <div className="mt-4 border-t pt-4">
          <p className="flex items-start gap-2 text-sm text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {reason} Run it again for results you can rely on:
          </p>
          <Command />
        </div>
      )}
    </section>
  );
}

function Command() {
  return (
    <div className="mt-4 flex w-fit max-w-full items-center gap-2 rounded-lg border bg-muted/50 p-1.5 pl-4">
      <code className="overflow-x-auto font-mono text-sm whitespace-nowrap">{COMMAND}</code>
      <CopyButton text={COMMAND} />
    </div>
  );
}

function ModelsInUse() {
  const models = useQuota().data?.models;
  const rows = models && [
    { job: "Scores resumes", name: describeModel(models.fast).model },
    { job: "Drafts criteria, checks quotes", name: describeModel(models.strong).model },
    { job: "Searches resumes", name: describeEmbeddings(models.embeddings) },
  ];
  return (
    <Panel title="Models in use">
      {rows ? (
        <>
          <dl className="space-y-3">
            {rows.map((r) => (
              <div key={r.job}>
                <dt className="text-xs text-muted-foreground">{r.job}</dt>
                <dd className="text-sm font-medium break-all">{r.name}</dd>
              </div>
            ))}
          </dl>
          {models.warnings.map((w) => (
            <p key={w} className="mt-4 flex items-start gap-2 text-xs text-warning">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              {w}
            </p>
          ))}
        </>
      ) : (
        <Skeleton className="h-32 w-full" />
      )}
    </Panel>
  );
}

function Report({ report }: { report: EvalReport }) {
  return (
    <div className="space-y-8">
      {GROUPS.map((g, i) => {
        const items = report.metrics.filter((m) => groupOf(m) === g.name);
        if (items.length === 0) return null;
        return (
          <Rise key={g.name} i={i + 1}>
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-[13rem_minmax(0,1fr)]">
              <div>
                <h2 className="font-heading text-lg font-semibold tracking-tight">{g.name}</h2>
                <p className="text-sm text-muted-foreground">{g.question}</p>
              </div>
              <ul className="surface divide-y rounded-lg">
                {items.map((m) => (
                  <MetricRow key={m.id} metric={m} />
                ))}
              </ul>
            </section>
          </Rise>
        );
      })}
      {report.notes.length > 0 && (
        <details className="group text-sm text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-foreground">
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            What these checks do not cover
          </summary>
          <ul className="mt-2 ml-6 list-disc space-y-1">
            {report.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function MetricRow({ metric: m }: { metric: EvalMetric }) {
  const result = resultOf(m);
  const scale = scaleOf(m);
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-72">
          <h3 className="text-sm font-semibold">{m.name}</h3>
          <p className="mt-0.5 max-w-prose text-sm text-muted-foreground">{plainOf(m)}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-heading text-2xl font-semibold tracking-tight">{m.display}</span>
          <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium", result.cls)}>
            <result.icon className="size-3.5" aria-hidden />
            {result.text}
          </span>
        </div>
      </div>
      {scale ? (
        <div className="mt-3" aria-hidden>
          <div className="relative h-2 rounded-full bg-muted">
            <motion.div
              className={cn("h-full origin-left rounded-full", result.bar)}
              style={{ width: `${scale.value * 100}%` }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            />
            <span className="absolute -top-1 h-4 w-0.5 bg-foreground" style={{ left: `${scale.target * 100}%` }} />
          </div>
          <div className="relative mt-1.5 h-4 text-2xs text-muted-foreground">
            <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${Math.min(92, Math.max(8, scale.target * 100))}%` }}>
              target {m.target}
            </span>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Target: {m.target}</p>
      )}
      {(m.detail || m.description !== plainOf(m)) && (
        <details className="group mt-1 text-xs text-muted-foreground">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 hover:text-foreground">
            <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
            How it is tested
          </summary>
          <p className="mt-1.5 max-w-prose">{m.description}</p>
          {m.detail && <p className="mt-1 max-w-prose break-words">{m.detail}</p>}
        </details>
      )}
    </li>
  );
}

/** Saved results of other model sets, so a change of model can be judged side by side. */
function OtherModels({ reports, hasCurrent }: { reports: EvalReport[]; hasCurrent: boolean }) {
  const metrics = [...new Map(reports.flatMap((r) => r.metrics).map((m) => [m.id, m.name])).entries()];
  return (
    <Rise i={5}>
      <SectionTitle className="mb-1">Results from other models</SectionTitle>
      <p className="mb-4 max-w-prose text-sm text-muted-foreground">
        For comparison only. {hasCurrent ? "These models are not in use now." : "They do not describe the models in use now."}
      </p>
      <div className="surface overflow-hidden rounded-lg">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5 text-xs text-muted-foreground">Check</TableHead>
              {reports.map((r) => (
                <TableHead key={r.created_at} className="h-auto py-3 whitespace-normal">
                  <span className="block text-sm font-medium text-foreground">{describeModel(r.models.fast ?? "").model}</span>
                  {r.models.strong !== r.models.fast && <span className="block text-xs">with {describeModel(r.models.strong ?? "").model}</span>}
                  <span className="block text-xs font-normal">
                    {timeAgo(r.created_at)}
                    {r.cost_usd !== null && `, cost ${formatUsd(r.cost_usd)}`}
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {metrics.map(([id, name]) => (
              <TableRow key={id}>
                <TableCell className="pl-5 whitespace-normal">{name}</TableCell>
                {reports.map((r) => {
                  const m = r.metrics.find((x) => x.id === id);
                  if (!m) return <TableCell key={r.created_at} className="text-muted-foreground">Not run</TableCell>;
                  const result = resultOf(m);
                  return (
                    <TableCell key={r.created_at}>
                      <span className="inline-flex items-center gap-2 tabular-nums">
                        <result.icon className={cn("size-3.5", m.passed ? "text-success" : m.passed === false ? "text-warning" : "text-muted-foreground")} aria-label={result.text} />
                        {m.display}
                        <span className="text-xs text-muted-foreground">target {m.target}</span>
                      </span>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Rise>
  );
}
