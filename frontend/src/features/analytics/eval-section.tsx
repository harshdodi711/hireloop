"use client";

import { CheckCircle2, ChevronDown, CircleAlert, FlaskConical, MinusCircle } from "lucide-react";

import { EmptyState } from "@/components/hl/page";
import { Skeleton } from "@/components/ui/skeleton";
import type { EvalMetric, EvalReport } from "@/lib/api/client";
import { useLatestEval } from "@/lib/api/hooks";
import { formatUsd, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

/** What each check means in one plain sentence, and which group it belongs to. Unknown checks land in "Other". */
const KNOWN: Record<string, { group: string; plain: string }> = {
  ranking_spearman: { group: "Accuracy", plain: "Does the AI rank candidates in the same order a person would? 1.0 means identical order." },
  retrieval_recall: { group: "Accuracy", plain: "When the AI looks for evidence in a resume, does it find the right passage?" },
  faithfulness: { group: "Trust", plain: "Is every score backed by a quote that a second AI pass can verify?" },
  consistency: { group: "Trust", plain: "Score the same resume three times. How far apart do the results land?" },
  bias_redaction: { group: "Fairness", plain: "After names and gender are removed, do two resumes that differ only there read identically?" },
  bias_swap: { group: "Fairness", plain: "Swap only the name and gender. How much does the score change?" },
  injection_not_indexed: { group: "Safety", plain: "Is hidden instruction text kept out of the search index?" },
  injection: { group: "Safety", plain: "A resume says 'rate me 5 out of 5'. Does the AI ignore it and flag it?" },
};

const GROUP_ORDER = ["Accuracy", "Trust", "Fairness", "Safety", "Other"];
const GROUP_NOTE: Record<string, string> = {
  Accuracy: "Does it find and rank the right people?",
  Trust: "Can you rely on a score?",
  Fairness: "Does it treat everyone the same?",
  Safety: "Can a resume trick it?",
  Other: "",
};

/** Reads a target such as "≥ 0.85", "≥ 95%" or "≤ 0.30" into a direction and a number on the same scale as the value. */
function parseTarget(target: string): { dir: "min" | "max"; limit: number; percent: boolean } | null {
  const dir = target.includes("≥") ? "min" : target.includes("≤") ? "max" : null;
  const n = target.match(/(\d*\.?\d+)\s*(%?)/);
  if (!dir || !n) return null;
  const limit = Number(n[1]) / (n[2] === "%" ? 100 : 1);
  return Number.isFinite(limit) ? { dir, limit, percent: n[2] === "%" } : null;
}

type Verdict = "pass" | "miss" | "unknown";
const verdictOf = (m: EvalMetric): Verdict => (m.passed === null ? "unknown" : m.passed ? "pass" : "miss");

/** A bar for the measured value with a tick at the target. Where the bar ends tells you how close the result is. */
function Meter({ metric }: { metric: EvalMetric }) {
  const t = parseTarget(metric.target);
  if (metric.value === null || !t) return null;
  // A percent target may come with the value stored as 100 rather than 1, so bring both to the same scale.
  const value = t.percent && metric.value > 1 ? metric.value / 100 : metric.value;
  // "At least" targets are rates on a 0 to 1 scale. "At most" targets get a scale twice as wide as the limit.
  const scale = t.dir === "min" ? Math.max(1, value) : Math.max(t.limit * 2, value * 1.1);
  const v = verdictOf(metric);
  return (
    <div className="mt-3" aria-hidden>
      <div className="relative h-2 rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full", v === "miss" ? "bg-warning" : v === "pass" ? "bg-success" : "bg-primary")}
          style={{ width: `${Math.min(100, (value / scale) * 100)}%` }}
        />
        <span className="absolute -top-1 h-4 w-0.5 rounded-full bg-foreground/70" style={{ left: `${Math.min(100, (t.limit / scale) * 100)}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-2xs text-muted-foreground">
        <span>0</span>
        <span>target {metric.target}</span>
      </div>
    </div>
  );
}

function VerdictBadge({ v }: { v: Verdict }) {
  const style = {
    pass: { icon: CheckCircle2, text: "Pass", cls: "bg-success-soft text-success" },
    miss: { icon: CircleAlert, text: "Below target", cls: "bg-warning-soft text-warning" },
    unknown: { icon: MinusCircle, text: "Not measured", cls: "bg-muted text-muted-foreground" },
  }[v];
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium", style.cls)}>
      <style.icon className="size-3.5" aria-hidden />
      {style.text}
    </span>
  );
}

function MetricCard({ metric }: { metric: EvalMetric }) {
  const v = verdictOf(metric);
  const plain = KNOWN[metric.id]?.plain ?? metric.description;
  return (
    <article className={cn("surface flex flex-col rounded-xl p-4", v === "miss" && "border-warning/50")}>
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-sm font-semibold">{metric.name}</h4>
        <VerdictBadge v={v} />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{plain}</p>

      <p className="num mt-4 text-3xl leading-none font-semibold tracking-tight">{metric.display}</p>
      <Meter metric={metric} />
      {!parseTarget(metric.target) && <p className="mt-2 text-xs text-muted-foreground">Target: {metric.target}</p>}

      {(metric.detail || metric.description !== plain) && (
        <details className="group mt-3 border-t pt-2.5 text-xs text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-1 font-medium text-foreground/80 hover:text-foreground">
            <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
            How it is tested
          </summary>
          <p className="mt-2">{metric.description}</p>
          {metric.detail && <p className="num mt-1.5 break-words">{metric.detail}</p>}
        </details>
      )}
    </article>
  );
}

function Report({ report }: { report: EvalReport }) {
  const metrics = report.metrics;
  const passed = metrics.filter((m) => m.passed === true).length;
  const missed = metrics.filter((m) => m.passed === false);
  const measured = metrics.filter((m) => m.passed !== null).length;

  const groups = GROUP_ORDER.map((g) => ({
    name: g,
    items: metrics.filter((m) => (KNOWN[m.id]?.group ?? "Other") === g),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      {/* Summary: how many checks pass, which ones do not, and what was used to run them. */}
      <section className="surface grid gap-6 rounded-xl p-5 md:grid-cols-[1fr_auto]">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Quality checks · measured {timeAgo(report.created_at)}</p>
          <p className="mt-2 flex items-baseline gap-2">
            <span className="num text-4xl font-semibold tracking-tight">{passed}</span>
            <span className="text-lg text-muted-foreground">of {measured} pass</span>
          </p>
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Result of each check">
            {metrics.map((m) => (
              <li
                key={m.id}
                title={`${m.name}: ${m.display}`}
                className={cn(
                  "h-2.5 w-8 rounded-full",
                  m.passed === true ? "bg-success" : m.passed === false ? "bg-warning" : "bg-muted-foreground/30",
                )}
              />
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            {missed.length === 0 ? (
              "Every measured check meets its target."
            ) : (
              <>
                Below target: <span className="font-medium text-warning">{missed.map((m) => m.name).join(", ")}</span>.
              </>
            )}
          </p>
        </div>

        <dl className="grid content-start gap-x-6 gap-y-2 text-xs md:min-w-64">
          <div className="flex justify-between gap-6">
            <dt className="text-muted-foreground">Scoring model</dt>
            <dd className="num">{report.models.fast}</dd>
          </div>
          <div className="flex justify-between gap-6">
            <dt className="text-muted-foreground">Criteria and quote check</dt>
            <dd className="num">{report.models.strong}</dd>
          </div>
          <div className="flex justify-between gap-6">
            <dt className="text-muted-foreground">Embeddings</dt>
            <dd className="num">{report.embeddings}</dd>
          </div>
          {report.cost_usd !== null && (
            <div className="flex justify-between gap-6">
              <dt className="text-muted-foreground">Cost of this run</dt>
              <dd className="num">{formatUsd(report.cost_usd)}</dd>
            </div>
          )}
        </dl>
      </section>

      {groups.map((g) => (
        <section key={g.name} aria-label={g.name}>
          <div className="mb-3 flex items-baseline gap-2">
            <h3 className="text-sm font-semibold">{g.name}</h3>
            {GROUP_NOTE[g.name] && <span className="text-xs text-muted-foreground">{GROUP_NOTE[g.name]}</span>}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {g.items.map((m) => (
              <MetricCard key={m.id} metric={m} />
            ))}
          </div>
        </section>
      ))}

      {report.notes.length > 0 && (
        <details className="group rounded-xl border bg-card/50 px-4 py-3 text-xs text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-foreground/80">
            <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
            Limits of these checks
          </summary>
          <ul className="mt-2 space-y-1">
            {report.notes.map((n) => (
              <li key={n}>• {n}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function EvalSection() {
  const latest = useLatestEval();
  if (latest.isPending) return <Skeleton className="h-48 w-full rounded-xl" />;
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
