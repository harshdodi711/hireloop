/**
 * The recruiter's journey through one job, in plain words.
 *
 * Turns the run's phase and milestones into (a) six steps for the step bar and (b) one
 * "what is happening and what should I do" message. Pure and tested: this is the text that
 * tells a person where they are, so it must never be wrong or vague.
 */

import type { JobStatus } from "./api/client";
import type { Phase, Snapshot } from "./api/types";

export type StepState = "done" | "current" | "waiting" | "upcoming" | "skipped" | "failed";
export type NextTone = "idle" | "working" | "you" | "done" | "failed";
export type ActionKind = "start" | "retry" | "criteria" | "shortlist" | "interviews";

export interface JourneyStep {
  id: string;
  label: string;
  state: StepState;
}

export interface NextStepModel {
  tone: NextTone;
  title: string;
  body: string;
  action?: { label: string; kind: ActionKind };
}

export interface JourneyInput {
  phase: Phase;
  status: JobStatus;
  total: number;
  scored: number;
  needsReview: number;
  milestones: Snapshot["milestones"];
}

/** Before the live stream connects, work out the phase from what the plain API calls tell us. */
export function phaseFromStatus(status: JobStatus, pendingKind: string | null): Phase {
  if (status === "failed") return "failed";
  if (pendingKind) return `${pendingKind}_approval` as Phase;
  if (status === "done") return "done";
  if (status === "running") return "screening";
  return "idle";
}

const has = (m: JourneyInput["milestones"], key: string) => key in m;

export function deriveJourney(input: JourneyInput): { steps: JourneyStep[]; next: NextStepModel } {
  const { phase, total, milestones: ms } = input;
  const ended = phase === "done";
  const failed = phase === "failed";

  const criteriaDone = has(ms, "rubric_approved");
  const scoringDone = has(ms, "ranked");
  const shortlistDone = has(ms, "shortlist_decided");
  const shortlisted = Number((ms.shortlist_decided as { chosen?: number } | undefined)?.chosen ?? 0);
  const interviewsReady = has(ms, "interview_ready") || has(ms, "drafted");

  const steps: JourneyStep[] = [
    {
      id: "criteria",
      label: "Lock criteria",
      state: criteriaDone
        ? "done"
        : phase === "rubric_approval"
          ? "waiting"
          : phase === "rubric_draft"
            ? "current"
            : "upcoming",
    },
    { id: "resumes", label: "Add resumes", state: total > 0 ? "done" : "current" },
    {
      id: "scoring",
      label: "AI scores candidates",
      state: scoringDone ? "done" : phase === "screening" ? "current" : "upcoming",
    },
    {
      id: "shortlist",
      label: "Choose shortlist",
      state: shortlistDone ? "done" : phase === "shortlist_approval" ? "waiting" : "upcoming",
    },
    {
      id: "interviews",
      label: "Prepare interviews",
      state: interviewsReady
        ? "done"
        : phase === "interview_kit"
          ? "current"
          : "upcoming",
    },
    { id: "done", label: "Done", state: ended ? "done" : "upcoming" },
  ];

  // A run that ended early leaves later steps unvisited.
  if (ended) {
    for (const step of steps) if (step.state === "upcoming") step.state = "skipped";
  }
  if (failed) {
    const active = steps.find((s) => s.state === "current" || s.state === "waiting" || s.state === "upcoming");
    if (active) active.state = "failed";
  }

  return { steps, next: nextStep(input, { shortlisted, interviewsReady }) };
}

function nextStep(
  { phase, total, scored, needsReview, milestones: ms }: JourneyInput,
  { shortlisted, interviewsReady }: { shortlisted: number; interviewsReady: boolean },
): NextStepModel {
  const reviewNote =
    needsReview > 0
      ? ` ${needsReview} candidate${needsReview === 1 ? "" : "s"} could not be scored reliably: find them under "Needs review" and read the resume yourself.`
      : "";

  switch (phase) {
    case "idle":
      return total === 0
        ? {
            tone: "idle",
            title: "This job has no resumes yet",
            body: "Add the resumes below. Screening starts as soon as they are in.",
          }
        : {
            tone: "idle",
            title: `Ready to screen ${total} candidate${total === 1 ? "" : "s"}`,
            body: has(ms, "rubric_approved")
              ? "Every resume is scored on the criteria you locked."
              : "The AI will first draft the criteria it scores people on, then stop and ask you to approve them. Nobody is scored before you do.",
            action: { label: "Start screening", kind: "start" },
          };
    case "rubric_draft":
      return {
        tone: "working",
        title: "Drafting the criteria…",
        body: "The AI is reading the job description and turning it into criteria. This takes a few seconds. Nothing is needed from you yet.",
      };
    case "rubric_approval":
      return {
        tone: "you",
        title: "Review the criteria",
        body: "These are what every candidate will be scored on. Edit anything that is wrong, then approve. Nobody is scored until you do.",
        action: { label: "Review criteria", kind: "criteria" },
      };
    case "screening":
      return {
        tone: "working",
        title: `Scoring candidates: ${scored} of ${total} done`,
        body: "Each score is backed by a quote from the resume and checked by a second AI pass. Nothing is needed from you." + reviewNote,
      };
    case "shortlist_approval":
      return {
        tone: "you",
        title: "Choose who to interview",
        body: `All ${scored} scored candidates are ranked. The AI suggests a shortlist, but you make the final call.` + reviewNote,
        action: { label: "Choose shortlist", kind: "shortlist" },
      };
    case "interview_kit":
      return {
        tone: "working",
        title: "Writing interview questions…",
        body: "The AI is writing five questions for each person on your shortlist, aimed at what their resume left open.",
      };
    case "failed":
      return {
        tone: "failed",
        title: "Something went wrong",
        body: "The run stopped before finishing. Nothing already scored or decided is lost: retrying continues from the last saved point.",
        action: { label: "Retry", kind: "retry" },
      };
    case "done":
    default: {
      if (!has(ms, "shortlist_decided")) {
        return {
          tone: "done",
          title: "Finished",
          body: scored === 0 ? "No candidate could be scored." + reviewNote : "Everyone is scored." + reviewNote,
        };
      }
      if (shortlisted === 0) {
        return {
          tone: "done",
          title: "You rejected the shortlist, so the run ended",
          body: "No interview questions were written. You can still choose people under Shortlist.",
        };
      }
      return {
        tone: "done",
        title: interviewsReady ? "Ready to interview" : "Finished",
        body: `Questions are ready for ${shortlisted} candidate${shortlisted === 1 ? "" : "s"}. Invite them to a written interview with the AI, or ask the questions yourself.` + reviewNote,
        action: { label: "Open interviews", kind: "interviews" },
      };
    }
  }
}
