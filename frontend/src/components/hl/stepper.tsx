"use client";

import { motion } from "motion/react";
import { Check, Hand, Loader2, Minus, X } from "lucide-react";

import type { JourneyStep } from "@/lib/journey";
import { cn } from "@/lib/utils";

const RING: Record<JourneyStep["state"], string> = {
  done: "border-success bg-success text-background",
  current: "border-ai bg-ai-soft text-ai",
  waiting: "border-warning bg-warning-soft text-warning",
  upcoming: "border-border bg-background text-muted-foreground",
  skipped: "border-border bg-muted text-muted-foreground",
  failed: "border-destructive bg-destructive/10 text-destructive",
};

const STATE_WORD: Record<JourneyStep["state"], string> = {
  done: "done",
  current: "in progress",
  waiting: "needs you",
  upcoming: "not started",
  skipped: "skipped",
  failed: "failed",
};

function Mark({ step, index }: { step: JourneyStep; index: number }) {
  switch (step.state) {
    case "done":
      return <Check className="size-3" strokeWidth={3} aria-hidden />;
    case "current":
      return <Loader2 className="size-3 animate-spin" aria-hidden />;
    case "waiting":
      return <Hand className="size-3" aria-hidden />;
    case "failed":
      return <X className="size-3" strokeWidth={3} aria-hidden />;
    case "skipped":
      return <Minus className="size-3" aria-hidden />;
    default:
      return <span className="num text-2xs">{index + 1}</span>;
  }
}

/** The whole journey in one slim row: small dots, the active step named, the rest quiet. */
export function Stepper({ steps }: { steps: JourneyStep[] }) {
  const active = (st: JourneyStep["state"]) => st === "current" || st === "waiting" || st === "failed";
  return (
    <ol className="flex w-full items-center gap-1.5" aria-label="Progress">
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        const on = active(step.state);
        return (
          <li key={step.id} className={cn("flex min-w-0 items-center gap-1.5", !last && "flex-1")}>
            <motion.span
              key={step.state}
              initial={{ scale: 0.85 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
              className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border", RING[step.state])}
              role="img"
              aria-label={`${step.label}: ${STATE_WORD[step.state]}`}
              title={`${step.label}: ${STATE_WORD[step.state]}`}
            >
              <Mark step={step} index={i} />
            </motion.span>
            <span
              className={cn(
                "truncate text-xs",
                on ? "hidden font-medium sm:inline" : "hidden lg:inline",
                step.state === "done" && "text-muted-foreground",
                step.state === "upcoming" || step.state === "skipped" ? "text-muted-foreground/70" : "",
                step.state === "waiting" && "text-warning",
                step.state === "failed" && "text-destructive",
                step.state === "current" && "text-foreground",
              )}
            >
              {step.label}
              {step.state === "waiting" && <span className="ml-1 font-normal">· needs you</span>}
            </span>
            {!last && <div className={cn("h-px min-w-3 flex-1", step.state === "done" ? "bg-success/70" : "bg-border")} />}
          </li>
        );
      })}
    </ol>
  );
}
