"use client";

import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Circle, Hand, Loader2, MinusCircle, UserCheck, Wrench, XCircle } from "lucide-react";

import { AiLabel } from "@/components/hl/actor-labels";
import { SectionTitle } from "@/components/hl/page";
import { Button } from "@/components/ui/button";
import type { Snapshot } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { deriveSteps, type Actor, type StepState } from "@/lib/workflow";

import { ActivityFeed } from "./activity-feed";

const STATE_LABEL: Record<StepState, string> = {
  pending: "Not started",
  running: "Running",
  waiting: "Needs you",
  done: "Done",
  failed: "Failed",
  skipped: "Skipped",
};

function StateIcon({ state, small = false }: { state: StepState; small?: boolean }) {
  const size = small ? "size-3.5" : "size-5";
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={state}
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.6, opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="inline-flex"
        role="img"
        aria-label={STATE_LABEL[state]}
      >
        {state === "done" && <CheckCircle2 className={cn(size, "text-success")} />}
        {state === "running" && <Loader2 className={cn(size, "animate-spin text-ai")} />}
        {state === "waiting" && <Hand className={cn(size, "text-warning")} />}
        {state === "failed" && <XCircle className={cn(size, "text-destructive")} />}
        {state === "skipped" && <MinusCircle className={cn(size, "text-muted-foreground")} />}
        {state === "pending" && <Circle className={cn(size, "text-muted-foreground/50")} />}
      </motion.span>
    </AnimatePresence>
  );
}

function ActorTag({ actor }: { actor: Actor }) {
  if (actor === "ai") return <AiLabel>AI</AiLabel>;
  const Icon = actor === "human" ? UserCheck : Wrench;
  return (
    <span className="inline-flex h-5 items-center gap-1 rounded-sm bg-muted px-1.5 text-2xs font-medium text-muted-foreground">
      <Icon className="size-3" aria-hidden />
      {actor === "human" ? "You decide" : "Tool"}
    </span>
  );
}

export function Workflow({
  snapshot,
  onReview,
  onOpen,
}: {
  snapshot: Snapshot | null;
  onReview: () => void;
  onOpen: (id: string) => void;
}) {
  const steps = deriveSteps(snapshot);
  return (
    <div className="grid gap-8 lg:grid-cols-5">
      <section className="lg:col-span-3" aria-label="Pipeline steps">
        <SectionTitle>What the AI did, step by step</SectionTitle>
        <ol className="relative">
          {steps.map((step, i) => (
            <li key={step.id} className="relative flex gap-3 pb-5 last:pb-0">
              {i < steps.length - 1 && (
                <span
                  className={cn(
                    "absolute top-6 left-2.5 -ml-px h-[calc(100%-1.5rem)] w-px",
                    step.state === "done" ? "bg-success/40" : "bg-border",
                  )}
                  aria-hidden
                />
              )}
              <div className="relative z-10 mt-0.5 bg-background">
                <StateIcon state={step.state} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className={cn("text-sm font-medium", step.state === "pending" && "text-muted-foreground")}>
                    {step.title}
                  </h3>
                  <ActorTag actor={step.actor} />
                  <span
                    className={cn(
                      "text-xs",
                      step.state === "waiting" ? "font-medium text-warning" : "text-muted-foreground",
                      step.state === "failed" && "font-medium text-destructive",
                    )}
                  >
                    {STATE_LABEL[step.state]}
                    {step.detail && ` · ${step.detail}`}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{step.description}</p>

                {step.state === "waiting" && (
                  <Button size="sm" variant="outline" className="mt-2" onClick={onReview}>
                    Review and decide
                  </Button>
                )}

                {step.children && (
                  <ul className="mt-2 space-y-1.5 border-l pl-3">
                    {step.children.map((child) => (
                      <li key={child.id} className="flex items-center gap-2 text-xs">
                        <StateIcon state={child.state} small />
                        <span className={cn("font-medium", child.state === "pending" && "text-muted-foreground")}>
                          {child.title}
                        </span>
                        {child.detail && <span className="text-muted-foreground">· {child.detail}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="lg:col-span-2" aria-label="Activity">
        <SectionTitle>Activity log</SectionTitle>
        <ActivityFeed items={snapshot?.activity ?? []} onOpen={onOpen} />
      </section>
    </div>
  );
}
