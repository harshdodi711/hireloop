/** Plain-language names for things the backend calls by their technical names. */

import type { CandidateStage } from "./api/client";

export const STAGE_LABEL: Record<CandidateStage, string> = {
  new: "Not scored yet",
  screening: "Scored",
  needs_review: "Needs review",
  shortlisted: "Shortlisted",
  interview: "Interview ready",
  rejected: "Rejected",
};

export const STAGE_HINT: Record<CandidateStage, string> = {
  new: "The AI has not scored this resume yet.",
  screening: "Scored by the AI, with a quote from the resume behind each score.",
  needs_review: "The AI could not score this resume reliably. Read it yourself and decide.",
  shortlisted: "You chose this candidate to interview.",
  interview: "Shortlisted, with tailored interview questions prepared.",
  rejected: "Rejected.",
};

export const APPROVAL_LABEL = {
  rubric: "Review the criteria",
  shortlist: "Choose the shortlist",
  outreach: "Interview questions",
} as const;

export type Match = { label: string; tone: "success" | "primary" | "neutral" };

/**
 * Which of the five colour steps a 0 to 5 score falls in, or 0 for no evidence at all. One hue,
 * low to high: the colour says how much, never good or bad.
 */
export function scoreStep(score: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (score <= 0) return 0;
  return Math.min(5, Math.floor(score) + 1) as 1 | 2 | 3 | 4 | 5;
}

export const STEP_LABEL = ["No evidence", "Up to 1", "1 to 2", "2 to 3", "3 to 4", "4 to 5"];

/** A criterion scoring at least this is a strength. The backend draws the same line. */
export const STRONG_SCORE = 4;

/** A 0 to 5 score as a word a person can act on. */
export function matchLabel(score: number): Match {
  if (score >= 4) return { label: "Strong match", tone: "success" };
  if (score >= 3) return { label: "Good match", tone: "primary" };
  if (score >= 2) return { label: "Partial match", tone: "neutral" };
  return { label: "Weak match", tone: "neutral" };
}

/** The AI's steps as a recruiter would name them. An unknown step keeps its raw name. */
const STEP_NAME: Record<string, string> = {
  intake_turn: "Helping you write criteria",
  draft_rubric: "Drafting criteria",
  screen_candidate: "Scoring candidates",
  critic: "Checking quotes",
  interview_kit: "Writing interview questions",
  draft_email: "Drafting emails",
  interview_turn: "Interviewing candidates",
  interview_report: "Writing interview reports",
};

export const stepName = (node: string) => STEP_NAME[node] ?? node.replaceAll("_", " ");
