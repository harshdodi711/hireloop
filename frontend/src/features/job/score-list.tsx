"use client";

import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { ScoreBar } from "@/components/hl/score-bar";
import { Chip } from "@/components/hl/status-badge";
import type { CandidateEvaluation } from "@/lib/api/client";
import { cn } from "@/lib/utils";

import type { Passage } from "./evidence-board";

/** Names one quote of one criterion, so the resume can mark the passage it came from. */
export const quoteKey = (criterion: string, index: number) => `${criterion}::${index}`;

/** The bullet a resume line starts with is not part of what the person wrote. */
export const BULLET = /^\s*[-•*–]\s+/;

/** What counts most first. */
export const byWeight = (evaluations: CandidateEvaluation[]) =>
  [...evaluations].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0) || b.score - a.score);

/** Each criterion with its score. Opening one shows the reason and the quotes behind it. */
export function ScoreList({
  evaluations,
  passages,
  nothing,
  openId,
  activeKey,
  onChange,
  className,
}: {
  evaluations: CandidateEvaluation[];
  passages: Passage[];
  /** Said when a score has no quote because there was nothing to quote. */
  nothing: string;
  openId: string | null;
  activeKey: string | null;
  onChange: (openId: string | null, activeKey: string | null) => void;
  className?: string;
}) {
  const total = evaluations.reduce((n, e) => n + (e.weight ?? 0), 0);
  return (
    <ul className={cn("divide-y", className)}>
      {evaluations.map((e, i) => {
        const open = openId === e.criterion;
        return (
          <CriterionRow
            key={e.criterion}
            evaluation={e}
            index={i}
            share={e.weight !== null && total > 0 ? Math.round((e.weight / total) * 100) : null}
            passages={passages}
            nothing={nothing}
            open={open}
            activeKey={activeKey}
            onToggle={() => (open ? onChange(null, null) : onChange(e.criterion, e.evidence.length ? quoteKey(e.criterion, 0) : null))}
            onQuote={(key) => onChange(e.criterion, key)}
          />
        );
      })}
    </ul>
  );
}

function CriterionRow({
  evaluation: e,
  index,
  share,
  passages,
  nothing,
  open,
  activeKey,
  onToggle,
  onQuote,
}: {
  evaluation: CandidateEvaluation;
  index: number;
  share: number | null;
  passages: Passage[];
  nothing: string;
  open: boolean;
  activeKey: string | null;
  onToggle: () => void;
  onQuote: (key: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="grid w-full grid-cols-[1fr_9rem_auto] items-center gap-4 px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className="min-w-0">
          <span className="block text-sm font-medium">{e.criterion}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {e.must_have && "Required"}
            {share !== null && <span className="tabular-nums">{share}% of the score</span>}
            {e.rationale.includes("by the critic") && <Chip tone="warning">Lowered by quote check</Chip>}
          </span>
        </span>
        <ScoreBar value={e.score} delay={index * 0.05} />
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform duration-200", open && "rotate-180")} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-2.5 px-4 pb-4">
              <p className="text-sm text-muted-foreground">{e.rationale}</p>
              {e.evidence.length === 0 && (
                <p className={cn("text-sm", e.score > 0 ? "text-warning" : "text-muted-foreground")}>
                  {e.score > 0 ? "No verified quote backs this score. Treat it with caution." : nothing}
                </p>
              )}
              {e.evidence.map((ev, i) => {
                const key = quoteKey(e.criterion, i);
                const from = passages.find((p) => p.id === ev.chunk_id);
                const on = key === activeKey;
                return (
                  <button
                    key={key}
                    id={`from-${key}`}
                    type="button"
                    onClick={() => onQuote(key)}
                    aria-pressed={on}
                    className={cn(
                      "block w-full rounded-md px-3.5 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "bg-ai-soft" : "bg-muted/60 hover:bg-muted",
                    )}
                  >
                    <span className="block text-sm">“{ev.quote.replace(BULLET, "")}”</span>
                    <span className="mt-1 block text-xs text-muted-foreground first-letter:uppercase">{from && [from.title, from.where].filter(Boolean).join(", ")}</span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
