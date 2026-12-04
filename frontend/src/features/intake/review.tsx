"use client";

import { CheckCircle2, CircleAlert, EyeOff, Eye, Pencil, ThumbsDown, ThumbsUp } from "lucide-react";

import type { Rubric } from "@/lib/api/client";
import { cn } from "@/lib/utils";

import { validate, type WizardTab } from "./rubric";
import { BarPreview } from "./tab-criteria";

const MISSING_INFO: Record<Rubric["controls"]["missing_info"], string> = {
  clarify: "Flag for clarification",
  penalize: "Count as a fail",
};

/** The last wizard step: what still blocks locking, then the whole rubric as it will be locked. */
export function ReviewStep({ rubric, onGoTo }: { rubric: Rubric; onGoTo: (step: WizardTab) => void }) {
  const issues = validate(rubric);
  return (
    <div className="space-y-4">
      {issues.length > 0 ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-destructive">
            <CircleAlert className="size-4" aria-hidden />
            Fix {issues.length === 1 ? "this" : `these ${issues.length}`} before locking
          </p>
          <ul className="mt-2 space-y-1.5">
            {issues.map((i) => (
              <li key={i.code} className="flex items-center justify-between gap-3 text-sm">
                <span>{i.message}</span>
                <button type="button" onClick={() => onGoTo(i.tab as WizardTab)} className="shrink-0 text-xs font-medium text-primary hover:underline">
                  Fix
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft/50 p-4 text-sm font-medium text-success">
          <CheckCircle2 className="size-4" aria-hidden />
          Everything checks out. Lock it to start adding resumes.
        </p>
      )}
      <RubricSummary rubric={rubric} onGoTo={onGoTo} />
    </div>
  );
}

/**
 * The whole rubric in plain language. With `onGoTo` each section links back to its wizard step;
 * without it (a locked job) the summary is read-only.
 */
export function RubricSummary({ rubric, onGoTo }: { rubric: Rubric; onGoTo?: (step: WizardTab) => void }) {
  const { role, controls } = rubric;
  const knockouts = rubric.knockouts.filter((k) => k.enabled);
  const exp = role.experience_max === null ? `${role.experience_min}+ years` : `${role.experience_min}–${role.experience_max} years`;
  const where =
    role.work_model === "remote"
      ? "Remote"
      : `${role.work_model === "hybrid" ? `Hybrid${role.hybrid_days ? `, ${role.hybrid_days} days in office` : ""}` : "Onsite"}`;

  return (
    <div className="space-y-4">
      <Section title="Role" step={1} onGoTo={onGoTo}>
        <p className="text-base font-semibold">{role.title || "Untitled role"}</p>
        <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          <Row label="Seniority" value={role.seniority[0].toUpperCase() + role.seniority.slice(1)} />
          <Row label="Experience" value={exp} />
          <Row label="Work model" value={where} />
          <Row label="Locations" value={role.locations.join(", ") || "Any"} />
          <Row label="Max notice" value={role.max_notice_days === null ? "Any" : `${role.max_notice_days} days`} />
          <Row label="Compensation" value={role.compensation || "Not set"} />
        </dl>
      </Section>

      <Section title="Hard knockouts" step={2} onGoTo={onGoTo}>
        {knockouts.length ? (
          <ul className="space-y-1.5 text-sm">
            {knockouts.map((k) => (
              <li key={k.id}>
                <span className="font-medium">{k.label}</span>
                {k.rule && <span className="text-muted-foreground"> · {k.rule}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No knockouts: every resume gets scored.</Empty>
        )}
      </Section>

      <Section title="Scoring" step={3} onGoTo={onGoTo}>
        <BarPreview rubric={rubric} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Must-have skills</p>
            <Chips items={rubric.must_have.map((s) => s.name)} empty="None" strong />
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Nice-to-have skills</p>
            <Chips items={rubric.nice_to_have.map((s) => s.name)} empty="None" />
          </div>
        </div>
        {rubric.custom_criteria.length > 0 && (
          <div className="mt-4">
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Custom criteria</p>
            <ul className="space-y-1 text-sm">
              {rubric.custom_criteria.map((c, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>{c.name || "Unnamed criterion"}</span>
                  <span className="num text-muted-foreground">{c.weight}%</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section title="Signals & guardrails" step={4} onGoTo={onGoTo}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-success">
              <ThumbsUp className="size-3" aria-hidden />
              Green flags
            </p>
            <Chips items={rubric.green_flags.map((f) => f.label)} empty="None" />
          </div>
          <div>
            <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-destructive">
              <ThumbsDown className="size-3" aria-hidden />
              Red flags
            </p>
            <Chips items={rubric.red_flags.map((f) => f.label)} empty="None" />
          </div>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          <Row label="Shortlist" value={`Top ${controls.shortlist_size}`} />
          <Row label="Minimum score" value={`${controls.min_score}%`} />
          <Row label="Missing info" value={MISSING_INFO[controls.missing_info]} />
          <Row
            label="Names"
            value={
              <span className="inline-flex items-center gap-1">
                {controls.blind_redaction ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
                {controls.blind_redaction ? "Hidden from reviewers" : "Shown"}
              </span>
            }
          />
        </dl>
      </Section>
    </div>
  );
}

function Section({ title, step, onGoTo, children }: { title: string; step: WizardTab; onGoTo?: (s: WizardTab) => void; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card/60 p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {onGoTo && (
        <button
          type="button"
          onClick={() => onGoTo(step)}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <Pencil className="size-3" aria-hidden />
          Edit
        </button>
        )}
      </div>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 sm:justify-start">
      <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate">{value}</dd>
    </div>
  );
}

function Chips({ items, empty, strong }: { items: string[]; empty: string; strong?: boolean }) {
  if (!items.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((s) => (
        <li key={s} className={cn("rounded-full border px-2 py-0.5 text-xs", strong ? "border-primary/40 bg-accent font-medium" : "text-muted-foreground")}>
          {s}
        </li>
      ))}
    </ul>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
