"use client";

import { motion } from "motion/react";
import { Table2, ChartNoAxesColumn } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { scoreStep, STEP_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

export interface TableView {
  head: string[];
  rows: (string | number)[][];
}

/** A titled panel. With `table`, a button swaps the chart for the same numbers as a table. */
export function Panel({
  title,
  note,
  aside,
  table,
  children,
  className,
}: {
  title: string;
  note?: ReactNode;
  aside?: ReactNode;
  table?: TableView;
  children: ReactNode;
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={cn("surface flex flex-col rounded-lg", className)}>
      <header className="flex items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <h2 className="font-heading text-base font-semibold tracking-tight">{title}</h2>
          {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {aside}
          {table && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setAsTable((v) => !v)}
              aria-pressed={asTable}
              aria-label={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`}
              title={asTable ? "Show as a chart" : "Show as a table"}
              className="text-muted-foreground"
            >
              {asTable ? <ChartNoAxesColumn /> : <Table2 />}
            </Button>
          )}
        </div>
      </header>
      <div className="min-w-0 flex-1 px-5 pt-4 pb-5">
        {asTable && table ? (
          <Table>
            <TableHeader>
              <TableRow>
                {table.head.map((h, i) => (
                  <TableHead key={h} className={cn(i > 0 && "text-right")}>
                    {h}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.rows.map((row, r) => (
                <TableRow key={r}>
                  {row.map((cell, i) => (
                    <TableCell key={i} className={cn(i > 0 ? "text-right tabular-nums" : "whitespace-normal")}>
                      {cell}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

/** Wraps a mark so hovering or focusing it shows its value. */
function Mark({ tip, children, className, style }: { tip: ReactNode; children?: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className={cn("cursor-default outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
            style={style}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent className="block text-left">{tip}</TooltipContent>
    </Tooltip>
  );
}

export interface FlowStep {
  label: string;
  value: number;
  hint: string;
}

/**
 * How many people reach each step. The band narrows in proportion to the people who are left, so
 * the place where most drop out is the place where it pinches.
 */
export function FunnelFlow({ steps }: { steps: FlowStep[] }) {
  const top = Math.max(1, ...steps.map((s) => s.value));
  const H = 132;
  const col = 100;
  const h = (v: number) => (v === 0 ? 0 : Math.max(3, (v / top) * H));
  const edge = (i: number) => {
    const a = h(steps[i].value) / 2;
    const b = h(steps[i + 1].value) / 2;
    const x0 = i * col + 3;
    const x1 = (i + 1) * col;
    const m = (x0 + x1) / 2;
    const c = H / 2;
    return `M${x0} ${c - a} C${m} ${c - a} ${m} ${c - b} ${x1} ${c - b} L${x1} ${c + b} C${m} ${c + b} ${m} ${c + a} ${x0} ${c + a}Z`;
  };
  return (
    <div className="no-scrollbar overflow-x-auto">
      <div className="min-w-[34rem]">
        <motion.svg
          viewBox={`0 0 ${steps.length * col} ${H}`}
          preserveAspectRatio="none"
          className="block h-32 w-full"
          initial={{ clipPath: "inset(0 100% 0 0)" }}
          animate={{ clipPath: "inset(0 0% 0 0)" }}
          transition={{ duration: 1, ease: EASE }}
          aria-hidden
        >
          {steps.map((s, i) => (
            <g key={s.label}>
              {i < steps.length - 1 && <path d={edge(i)} fill="var(--primary)" fillOpacity={0.14} />}
              {i === steps.length - 1 && s.value > 0 && (
                <rect x={i * col + 3} y={(H - h(s.value)) / 2} width={col - 3} height={h(s.value)} fill="var(--primary)" fillOpacity={0.14} />
              )}
              <rect x={i * col} y={(H - h(s.value)) / 2} width={3} height={h(s.value)} fill="var(--primary)" />
            </g>
          ))}
        </motion.svg>
        <ol className="mt-3 grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Hiring funnel">
          {steps.map((s, i) => {
            const before = i > 0 ? steps[i - 1].value : null;
            return (
              <li key={s.label} className="border-l pr-3 pl-3">
                <Mark
                  className="block w-full rounded-sm text-left"
                  tip={
                    <>
                      <span className="font-semibold tabular-nums">{s.value}</span> {s.hint}
                      {before ? <span className="block opacity-75">{Math.round((s.value / before) * 100)}% of the step before</span> : null}
                    </>
                  }
                >
                  <span className="block font-heading text-2xl font-semibold tracking-tight">{s.value}</span>
                  <span className="block text-xs text-muted-foreground">{s.label}</span>
                </Mark>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

export interface Coverage {
  name: string;
  required: boolean;
  /** One score per scored candidate. */
  scores: number[];
}

/** For each criterion, how the whole pool scored on it: dark is strong evidence, hatched is none. */
export function CoverageBars({ rows }: { rows: Coverage[] }) {
  return (
    <ul className="space-y-3.5">
      {rows.map((row, r) => {
        const counts = [0, 0, 0, 0, 0, 0];
        row.scores.forEach((s) => counts[scoreStep(s)]++);
        const total = Math.max(1, row.scores.length);
        const strong = counts[4] + counts[5];
        return (
          <li key={row.name}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">
                {row.name}
                {row.required && <span className="ml-2 text-2xs text-muted-foreground">required</span>}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                <span className="font-medium text-foreground tabular-nums">{strong}</span> strong
              </span>
            </div>
            <motion.div
              className="flex h-3.5 gap-0.5"
              initial={{ clipPath: "inset(0 100% 0 0)" }}
              animate={{ clipPath: "inset(0 0% 0 0)" }}
              transition={{ duration: 0.7, ease: EASE, delay: r * 0.05 }}
            >
              {[5, 4, 3, 2, 1, 0].map((step) =>
                counts[step] === 0 ? null : (
                  <Mark
                    key={step}
                    className={cn(
                      "h-full rounded-[3px] transition-[filter] hover:brightness-110",
                      step === 0 && "border border-dashed bg-transparent",
                    )}
                    style={{
                      width: `${(counts[step] / total) * 100}%`,
                      backgroundColor: step === 0 ? undefined : `var(--score-${step})`,
                    }}
                    tip={
                      <>
                        <span className="font-semibold tabular-nums">{counts[step]}</span> of {row.scores.length}{" "}
                        {step === 0 ? "have no evidence" : `scored ${STEP_LABEL[step].toLowerCase()}`}
                      </>
                    }
                  />
                ),
              )}
            </motion.div>
          </li>
        );
      })}
    </ul>
  );
}

export interface Column {
  label: string;
  /** Full text for the tooltip, e.g. the whole date. */
  title: string;
  value: number;
  display: string;
  note?: string;
}

/** Columns over time, one series. Every value is on hover, on keyboard focus and in the table view. */
export function Columns({ data, format }: { data: Column[]; format: (n: number) => string }) {
  const peak = Math.max(...data.map((d) => d.value), 0);
  const step = niceStep(peak);
  const top = step * Math.max(1, Math.ceil(peak / step));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const every = Math.ceil(data.length / 8);
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
      <div className="relative h-44 w-12 text-right text-2xs text-muted-foreground tabular-nums" aria-hidden>
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
            {format(t)}
          </span>
        ))}
      </div>
      <div className="relative h-44">
        {ticks.map((t) => (
          <span key={t} className="absolute inset-x-0 h-px bg-border" style={{ bottom: `${(t / top) * 100}%` }} aria-hidden />
        ))}
        <div className="absolute inset-0 flex items-end gap-0.5">
          {data.map((d, i) => (
            <Mark
              key={d.title}
              className="group flex h-full min-w-0 flex-1 items-end justify-center rounded-sm hover:bg-muted/60"
              tip={
                <>
                  <span className="font-semibold tabular-nums">{d.display}</span> {d.title}
                  {d.note && <span className="block opacity-75">{d.note}</span>}
                </>
              }
            >
              <motion.span
                className="block w-full max-w-6 origin-bottom rounded-t bg-primary group-hover:brightness-110"
                style={{ height: `${(d.value / top) * 100}%` }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.6, ease: EASE, delay: Math.min(i * 0.012, 0.4) }}
              />
            </Mark>
          ))}
        </div>
      </div>
      <span />
      <div className="mt-1.5 flex gap-0.5 text-2xs text-muted-foreground tabular-nums" aria-hidden>
        {data.map((d, i) => (
          <span key={d.title} className="flex min-w-0 flex-1 justify-center">
            {(data.length - 1 - i) % every === 0 && <span className="whitespace-nowrap">{d.label}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A round step (1, 2 or 5 times a power of ten) that gives about four gridlines. */
export function niceStep(peak: number): number {
  if (peak <= 0) return 1;
  const raw = peak / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
}

/** Biggest first, one bar per row, the number at the end. */
export function RankedBars({ rows }: { rows: { key: string; label: ReactNode; value: number; display: string; note?: string }[] }) {
  const peak = Math.max(...rows.map((r) => r.value), 0);
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={r.key} className="group">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="shrink-0 font-medium tabular-nums">{r.display}</span>
          </div>
          <div className="mt-1.5 h-2">
            <motion.div
              className="h-full min-w-0.5 origin-left rounded-r bg-primary"
              style={{ width: `${peak ? (r.value / peak) * 100 : 0}%` }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.6, ease: EASE, delay: i * 0.05 }}
            />
          </div>
          {r.note && <p className="mt-1 text-xs text-muted-foreground">{r.note}</p>}
        </li>
      ))}
    </ul>
  );
}
