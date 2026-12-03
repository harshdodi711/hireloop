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
      return <Check className="size-3.5" strokeWidth={3} aria-hidden />;
    case "current":
      return <Loader2 className="size-3.5 animate-spin" aria-hidden />;
    case "waiting":
      return <Hand className="size-3.5" aria-hidden />;
    case "failed":
      return <X className="size-3.5" strokeWidth={3} aria-hidden />;
    case "skipped":
      return <Minus className="size-3.5" aria-hidden />;
    default:
      return <span className="num text-xs">{index + 1}</span>;
  }
}

/** The whole journey at a glance: where you are, what is done, what needs you. */
export function Stepper({ steps }: { steps: JourneyStep[] }) {
  return (
    <ol className="flex w-full items-start" aria-label="Progress">
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        return (
          <li key={step.id} className={cn("relative flex min-w-0 flex-1 flex-col items-center", last && "flex-none")}>
            <div className="flex w-full items-center">
              <div className={cn("h-px flex-1", i === 0 && "invisible", steps[i - 1]?.state === "done" ? "bg-success" : "bg-border")} />
              <motion.span
                key={step.state}
                initial={{ scale: 0.85 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
                className={cn("z-10 flex size-7 shrink-0 items-center justify-center rounded-full border-2", RING[step.state])}
                role="img"
                aria-label={`${step.label}: ${STATE_WORD[step.state]}`}
              >
                <Mark step={step} index={i} />
              </motion.span>
              <div className={cn("h-px flex-1", last && "invisible", step.state === "done" ? "bg-success" : "bg-border")} />
            </div>
            <span
              className={cn(
                "mt-2 px-0.5 text-center text-2xs leading-tight sm:px-1 sm:text-xs",
                step.state === "upcoming" || step.state === "skipped" ? "text-muted-foreground" : "font-medium text-foreground",
                step.state === "waiting" && "text-warning",
                step.state === "failed" && "text-destructive",
              )}
            >
              {step.label}
              {step.state === "waiting" && <span className="mt-0.5 block text-2xs font-normal">needs you</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
