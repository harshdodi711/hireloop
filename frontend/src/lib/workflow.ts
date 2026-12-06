/**
 * Turns the backend's run snapshot into the steps shown in the workflow view.
 * Pure function: no React, so it is easy to test.
 */

import type { Snapshot } from "./api/types";

export type StepState = "pending" | "running" | "waiting" | "done" | "failed" | "skipped";
export type Actor = "ai" | "human" | "tool";

export interface SubStep {
  id: string;
  title: string;
  state: StepState;
  detail?: string;
}

export interface Step {
  id: string;
  title: string;
  description: string;
  actor: Actor;
  state: StepState;
  detail?: string;
  children?: SubStep[];
}

const has = (s: Snapshot, key: string) => key in s.milestones;

export function deriveSteps(s: Snapshot | null): Step[] {
  const phase = s?.phase ?? "idle";
  const ended = phase === "done";
  const snap: Snapshot =
    s ??
    ({
      milestones: {},
      candidates_total: 0,
      candidates_scored: 0,
      candidates_needs_review: 0,
      critic_retries: 0,
      github_checked: 0,
    } as unknown as Snapshot);

  // A step that never happened because the run ended early (e.g. shortlist rejected).
  const skippedIfEnded = (state: StepState): StepState => (ended && state === "pending" ? "skipped" : state);

  const rubric: StepState = has(snap, "rubric_drafted")
    ? "done"
    : phase === "rubric_draft"
      ? "running"
      : "pending";
  const rubricApproval: StepState = has(snap, "rubric_approved")
    ? "done"
    : phase === "rubric_approval"
      ? "waiting"
      : "pending";

  const screeningDone = has(snap, "ranked");
  const screening: StepState = screeningDone ? "done" : phase === "screening" ? "running" : "pending";

  const chosen = Number((snap.milestones.shortlist_decided as { chosen?: number } | undefined)?.chosen ?? 0);
  const shortlistDecided = has(snap, "shortlist_decided");
  const shortlist: StepState = shortlistDecided ? "done" : phase === "shortlist_approval" ? "waiting" : "pending";

  const kit: StepState =
    has(snap, "interview_ready") || has(snap, "drafted")
      ? "done"
      : phase === "interview_kit"
        ? "running"
        : "pending";

  const steps: Step[] = [
    {
      id: "rubric",
      title: "Draft criteria",
      description: "Turns the job description into what candidates are scored on.",
      actor: "ai",
      state: rubric,
    },
    {
      id: "rubric_approval",
      title: "Criteria approval",
      description: "You approve, edit or reject the criteria.",
      actor: "human",
      state: rubricApproval,
    },
    {
      id: "screening",
      title: "Score candidates",
      description: "Scores every candidate against the criteria, with a resume quote behind each score.",
      actor: "ai",
      state: screening,
      detail: snap.candidates_total ? `${snap.candidates_scored} of ${snap.candidates_total} scored` : undefined,
      children: [
        {
          id: "critic",
          title: "Quote check",
          state: screeningDone ? "done" : screening === "running" ? "running" : "pending",
          detail:
            snap.critic_retries > 0
              ? `${snap.critic_retries} score${snap.critic_retries === 1 ? "" : "s"} sent back for another try`
              : screeningDone
                ? "No scores needed a retry"
                : undefined,
        },
      ],
    },
    {
      id: "shortlist",
      title: "Shortlist approval",
      description: "The AI proposes a shortlist. You confirm or change it.",
      actor: "human",
      state: shortlist,
      detail: shortlistDecided ? (chosen > 0 ? `${chosen} shortlisted` : "Rejected, run ended") : undefined,
    },
    {
      id: "kit",
      title: "Prepare AI interview scripts",
      description: "Five tailored questions per shortlisted candidate, ready for the AI Interview Agent.",
      actor: "ai",
      state: skippedIfEnded(kit),
    },
  ];

  if (phase === "failed") {
    const current = steps.find((step) => step.state !== "done");
    if (current) current.state = "failed";
  }
  return steps;
}

export const stepIsActive = (state: StepState) => state === "running" || state === "waiting";
