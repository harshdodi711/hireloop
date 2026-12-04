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
export type ActionKind = "start" | "approvals" | "candidates" | "retry";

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
  const emailsDone = has(ms, "outreach_decided");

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
      id: "emails",
      label: "Approve emails",
      state: emailsDone
        ? "done"
        : phase === "outreach_approval"
          ? "waiting"
          : phase === "interview_kit" || phase === "sending"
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

  return { steps, next: nextStep(input, { shortlisted, emailsDone }) };
}

function nextStep(
  { phase, total, scored, needsReview, milestones: ms }: JourneyInput,
  { shortlisted, emailsDone }: { shortlisted: number; emailsDone: boolean },
): NextStepModel {
  const reviewNote =
    needsReview > 0
      ? ` ${needsReview} candidate${needsReview === 1 ? "" : "s"} could not be scored reliably: open them under Candidates to read the resume yourself.`
      : "";

  switch (phase) {
    case "idle":
      return total === 0
        ? {
            tone: "idle",
            title: "This job has no resumes yet",
            body: "Upload the resumes below. Screening starts as soon as they are in.",
          }
        : {
            tone: "idle",
            title: `Ready to screen ${total} candidate${total === 1 ? "" : "s"}`,
            body: has(ms, "rubric_approved")
              ? "Every resume is graded against the rubric you locked at intake."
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
        action: { label: "Review criteria", kind: "approvals" },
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
        action: { label: "Review shortlist", kind: "approvals" },
      };
    case "interview_kit":
      return {
        tone: "working",
        title: "Preparing interview questions and emails…",
        body: "The AI is writing five questions per shortlisted candidate and drafting invitation emails. Nothing is sent.",
      };
    case "outreach_approval":
      return {
        tone: "you",
        title: "Approve the interview emails",
        body: "Read each email, edit it if you like, and switch off anyone you do not want to contact. Nothing is sent until you confirm.",
        action: { label: "Review emails", kind: "approvals" },
      };
    case "sending":
      return {
        tone: "working",
        title: "Sending the approved emails…",
        body: "Each email goes out with a calendar invite attached.",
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
          body: scored === 0 ? "No candidate could be scored." + reviewNote : "The run finished." + reviewNote,
          action: { label: "View candidates", kind: "candidates" },
        };
      }
      if (shortlisted === 0) {
        return {
          tone: "done",
          title: "You rejected the shortlist, so the run ended",
          body: "No interview emails were created. Scores and evidence are still available under Candidates.",
          action: { label: "View candidates", kind: "candidates" },
        };
      }
      return {
        tone: "done",
        title: emailsDone ? "All done" : "Finished",
        body: `${shortlisted} candidate${shortlisted === 1 ? "" : "s"} shortlisted. ${
          has(ms, "sent") ? "Interview invitations have been sent." : "No invitations were sent."
        }` + reviewNote,
        action: { label: "View candidates", kind: "candidates" },
      };
    }
  }
}
