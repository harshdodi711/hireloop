"use client";

import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, CircleAlert, Hand, Loader2, Play } from "lucide-react";
import type { ReactNode } from "react";

import type { NextTone } from "@/lib/journey";
import { cn } from "@/lib/utils";

const STYLE: Record<NextTone, string> = {
  idle: "border-border bg-card",
  working: "border-ai-border bg-ai-soft",
  you: "border-warning/50 bg-warning-soft",
  done: "border-success/40 bg-success-soft",
  failed: "border-destructive/40 bg-destructive/5",
};

function ToneIcon({ tone }: { tone: NextTone }) {
  const base = "size-5 shrink-0";
  switch (tone) {
    case "working":
      return <Loader2 className={cn(base, "animate-spin text-ai")} aria-hidden />;
    case "you":
      return <Hand className={cn(base, "text-warning")} aria-hidden />;
    case "done":
      return <CheckCircle2 className={cn(base, "text-success")} aria-hidden />;
    case "failed":
      return <CircleAlert className={cn(base, "text-destructive")} aria-hidden />;
    default:
      return <Play className={cn(base, "text-primary")} aria-hidden />;
  }
}

const KICKER: Record<NextTone, string> = {
  idle: "Next step",
  working: "In progress · nothing needed from you",
  you: "Needs you",
  done: "Done",
  failed: "Stopped",
};

/**
 * The one place that says, in plain words, what is happening and what to do about it.
 * Every job page leads with this.
 */
export function NextStep({
  tone,
  title,
  body,
  action,
}: {
  tone: NextTone;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <section className={cn("rounded-lg border p-4 transition-colors sm:p-5", STYLE[tone])} aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`${tone}:${title}`}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="flex items-start gap-3"
        >
          <div className="mt-0.5">
            <ToneIcon tone={tone} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">{KICKER[tone]}</p>
            <h2 className="mt-0.5 text-lg font-semibold tracking-tight">{title}</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{body}</p>
          </div>
          {action && <div className="shrink-0 self-center">{action}</div>}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
