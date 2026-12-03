"use client";

import { motion } from "motion/react";

import { cn } from "@/lib/utils";

/** A card shell for a chart: title, optional note on the right, and the chart below. */
export function ChartCard({
  title,
  note,
  children,
  className,
}: {
  title: string;
  note?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("surface rounded-xl p-4", className)}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      {children}
    </section>
  );
}

/**
 * How many candidates fall in each score band. Bars are coloured by what the band means: low is
 * amber, middle is violet, high is green.
 */
export function ScoreHistogram({ values, max = 5 }: { values: number[]; max?: number }) {
  const bins = Array.from({ length: max }, (_, i) => ({ from: i, to: i + 1, count: 0 }));
  values.forEach((v) => {
    const i = Math.min(max - 1, Math.max(0, Math.floor(v)));
    bins[i].count += 1;
  });
  const peak = Math.max(1, ...bins.map((b) => b.count));
  const tone = (i: number) => (i >= 3 ? "from-success/60 to-success" : i >= 2 ? "from-primary/60 to-primary" : "from-warning/60 to-warning");

  if (values.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">No scores yet.</p>;

  return (
    <div role="img" aria-label={`Score distribution: ${bins.map((b) => `${b.count} scored ${b.from} to ${b.to}`).join(", ")}`}>
      <div className="flex h-32 items-end gap-2.5 border-b">
        {bins.map((b, i) => (
          <div key={b.from} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
            <span className="num text-xs text-muted-foreground">{b.count || ""}</span>
            <motion.div
              className={cn("w-full rounded-t-md bg-gradient-to-t", b.count ? tone(i) : "from-muted to-muted")}
              initial={{ height: 0 }}
              animate={{ height: b.count ? `${Math.max(8, (b.count / peak) * 100)}%` : 3 }}
              transition={{ duration: 0.5, ease: "easeOut", delay: i * 0.05 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-2.5">
        {bins.map((b) => (
          <span key={b.from} className="num flex-1 text-center text-2xs text-muted-foreground">
            {b.from}–{b.to}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A funnel: each step is a bar sized against the first step, with how many made it through. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 0);
  return (
    <ol className="space-y-2.5" aria-label="Candidate funnel">
      {steps.map((s, i) => {
        const pct = (s.value / top) * 100;
        const prev = i > 0 ? steps[i - 1].value : null;
        const kept = prev ? Math.round((s.value / prev) * 100) : null;
        return (
          <li key={s.label}>
            <div className="mb-1 flex items-baseline justify-between text-xs">
              <span className="font-medium">{s.label}</span>
              <span className="num text-muted-foreground">
                {s.value}
                {kept !== null && <span className="ml-1.5 opacity-70">{kept}%</span>}
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-primary to-ai"
                style={{ opacity: 1 - i * 0.14 }}
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.5, ease: "easeOut", delay: i * 0.06 }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** A 0 to 1 result as a bar, with a tick where the target is and a colour for pass or miss. */
export function TargetBar({ value, target, passed }: { value: number; target: number | null; passed: boolean | null }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="relative mt-1.5 h-1.5 w-full rounded-full bg-muted" aria-hidden>
      <div
        className={cn("h-full rounded-full", passed === false ? "bg-warning" : passed ? "bg-success" : "bg-primary")}
        style={{ width: `${pct}%` }}
      />
      {target !== null && (
        <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground/60" style={{ left: `${Math.min(1, target) * 100}%` }} />
      )}
    </div>
  );
}
