"use client";

import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, CircleAlert, Hand, Loader2, Play } from "lucide-react";
import type { ReactNode } from "react";

import type { NextTone } from "@/lib/journey";
import { cn } from "@/lib/utils";

const STYLE: Record<NextTone, string> = {
  idle: "surface",
  working: "border-ai-border bg-ai-soft",
  you: "border-warning/50 bg-warning-soft",
  done: "border-success/40 bg-success-soft",
  failed: "border-destructive/40 bg-destructive/5",
};

function ToneIcon({ tone }: { tone: NextTone }) {
  const base = "size-4 shrink-0";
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
 * A slim banner: loud only when it needs you, quiet otherwise.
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
  const loud = tone === "you" || tone === "failed";
  return (
    <section
      className={cn("rounded-lg border px-3.5 py-2.5 transition-colors", STYLE[tone], loud && "py-3")}
      aria-live="polite"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`${tone}:${title}`}
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="flex items-center gap-3"
        >
          <ToneIcon tone={tone} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm leading-snug" title={`${title}. ${body}`}>
              <span className="font-semibold">{title}</span>
              <span className="sr-only"> ({KICKER[tone]})</span>
              <span className="hidden text-muted-foreground sm:inline"> · {body}</span>
            </p>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
