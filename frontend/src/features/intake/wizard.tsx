"use client";

import { AlertCircle, ArrowLeft, ArrowRight, Check, CheckCheck, ClipboardCheck, Loader2, Lock, Rocket, Sparkles } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import type { Rubric } from "@/lib/api/client";
import { cn } from "@/lib/utils";

import { ReviewStep } from "./review";
import { acceptAll, issuesByTab, suggestionsByTab, TABS, validate, type WizardTab } from "./rubric";
import { CriteriaTab } from "./tab-criteria";
import { KnockoutsTab } from "./tab-knockouts";
import { RoleTab } from "./tab-role";
import { SignalsTab } from "./tab-signals";

/** The four editing steps, then a read-only review where the rubric is locked. */
export type Step = WizardTab | 5;
export const REVIEW = 5 as const;

/** One line under each step's heading: what this step decides. */
const INTRO: Record<Step, string> = {
  1: "The basics every resume is read against.",
  2: "Pass or fail rules. A candidate who fails one is not scored.",
  3: "How the score is built: category weights, skills and your own criteria.",
  4: "What to watch for, and how the shortlist is cut.",
  5: "Check this once, and change anything that is wrong. Every resume in this job is scored against exactly this.",
};

export function Wizard({
  rubric,
  onChange,
  step,
  onStep,
  changedTabs,
  deploying,
  onDeploy,
  onCancel,
}: {
  rubric: Rubric;
  onChange: (r: Rubric) => void;
  step: Step;
  onStep: (s: Step) => void;
  changedTabs: Set<WizardTab>;
  deploying: boolean;
  onDeploy: () => void;
  onCancel: () => void;
}) {
  const issues = issuesByTab(rubric);
  const suggestions = suggestionsByTab(rubric);
  const suggestedLeft = Object.values(suggestions).reduce((a, b) => a + b, 0);
  const allIssues = validate(rubric).length;
  const ready = allIssues === 0;
  const scroller = useRef<HTMLDivElement>(null);
  const title = step === REVIEW ? "Review & lock" : TABS[step - 1].title;
  const flashing = step !== REVIEW && changedTabs.has(step);

  // Each step starts at its top.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [step]);

  return (
    <div className="surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl">
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav
          aria-label="Criteria steps"
          className="flex shrink-0 gap-1 overflow-x-auto overflow-y-hidden border-b p-2 md:w-60 md:flex-col md:overflow-visible md:border-r md:border-b-0 md:p-3"
        >
          {TABS.map((t) => (
            <StepItem
              key={t.n}
              n={t.n}
              title={t.title}
              hint={t.hint}
              active={step === t.n}
              done={t.n < step && !issues[t.n]}
              issues={issues[t.n]}
              suggestions={suggestions[t.n]}
              flash={changedTabs.has(t.n)}
              onClick={() => onStep(t.n)}
            />
          ))}
          <div className="mx-2 my-1 hidden border-t md:block" aria-hidden />
          <StepItem
            n={REVIEW}
            title="Review & lock"
            hint={ready ? "Ready to lock" : `${allIssues} to fix first`}
            active={step === REVIEW}
            done={false}
            issues={0}
            suggestions={0}
            icon={<ClipboardCheck className="size-3.5" aria-hidden />}
            onClick={() => onStep(REVIEW)}
          />
        </nav>

        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-3xl">
            <header className="mb-5">
              <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
              <p className="text-sm text-muted-foreground">{INTRO[step]}</p>
            </header>
            <div key={flashing ? `flash-${step}` : `step-${step}`} className={cn("rounded-xl", flashing && "animate-ai-flash")}>
              {step === 1 && <RoleTab rubric={rubric} onChange={onChange} />}
              {step === 2 && <KnockoutsTab rubric={rubric} onChange={onChange} />}
              {step === 3 && <CriteriaTab rubric={rubric} onChange={onChange} />}
              {step === 4 && <SignalsTab rubric={rubric} onChange={onChange} />}
              {step === REVIEW && <ReviewStep rubric={rubric} onGoTo={onStep} />}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 py-3 pr-16 pl-4 sm:pl-6">
        <div className="flex items-center gap-2">
          <Button variant="ghost" className="text-muted-foreground" onClick={onCancel}>
            Cancel
          </Button>
          {suggestedLeft > 0 && (
            <button
              type="button"
              onClick={() => onChange(acceptAll(rubric))}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-ai-border bg-ai-soft px-2.5 text-xs font-medium text-ai transition-colors hover:border-solid hover:border-ai hover:bg-ai hover:text-background"
              title="Accept every remaining AI suggestion as is"
            >
              <CheckCheck className="size-3.5" aria-hidden />
              {suggestedLeft === 1 ? "Accept 1 suggestion" : `Accept all ${suggestedLeft} suggestions`}
            </button>
          )}
        </div>
        <div className="flex gap-2">
          {step > 1 && (
            <Button variant="outline" onClick={() => onStep((step - 1) as Step)}>
              <ArrowLeft data-icon="inline-start" />
              Back
            </Button>
          )}
          {step < REVIEW ? (
            <Button onClick={() => onStep((step + 1) as Step)}>
              {step === 4 ? "Review" : "Next"}
              <ArrowRight data-icon="inline-end" />
            </Button>
          ) : (
            <Button onClick={onDeploy} disabled={deploying} title={ready ? undefined : "Fix the issues marked in red first"}>
              {deploying ? <Loader2 className="animate-spin" data-icon="inline-start" /> : ready ? <Rocket data-icon="inline-start" /> : <Lock data-icon="inline-start" />}
              {deploying ? "Locking…" : "Lock criteria and add resumes"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function StepItem({
  n,
  title,
  hint,
  active,
  done,
  issues,
  suggestions,
  flash,
  icon,
  onClick,
}: {
  n: Step;
  title: string;
  hint: string;
  active: boolean;
  done: boolean;
  issues: number;
  suggestions: number;
  flash?: boolean;
  icon?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "step" : undefined}
      className={cn(
        "group flex min-w-44 shrink-0 items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors md:min-w-0",
        active ? "bg-accent" : "hover:bg-muted/60",
        flash && "animate-ai-flash",
      )}
    >
      <span
        className={cn(
          "num flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors",
          active
            ? "bg-primary text-primary-foreground"
            : issues
              ? "bg-destructive/15 text-destructive"
              : done
                ? "bg-success/15 text-success"
                : "bg-muted text-muted-foreground group-hover:text-foreground",
        )}
      >
        {issues && !active ? <AlertCircle className="size-3.5" aria-hidden /> : done ? <Check className="size-3.5" aria-hidden /> : (icon ?? n)}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm font-medium", active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground")}>
          {title}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{hint}</span>
      </span>
      {issues > 0 ? (
        <span className="num rounded-full bg-destructive/15 px-1.5 text-2xs font-semibold text-destructive" title={`${issues} to fix`}>
          {issues}
        </span>
      ) : suggestions > 0 ? (
        <span
          className="num inline-flex items-center gap-0.5 rounded-full bg-ai-soft px-1.5 text-2xs font-semibold text-ai"
          title={`${suggestions} AI suggestion${suggestions === 1 ? "" : "s"} to review`}
        >
          <Sparkles className="size-2.5" aria-hidden />
          {suggestions}
        </span>
      ) : null}
    </button>
  );
}
