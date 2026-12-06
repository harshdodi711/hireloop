/** Plain-language names for things the backend calls by their technical names. */

import type { CandidateStage } from "./api/client";

export const STAGE_LABEL: Record<CandidateStage, string> = {
  new: "Not scored yet",
  screening: "Scored",
  needs_review: "Needs review",
  shortlisted: "Shortlisted",
  interview: "Ready for AI Interview",
  rejected: "Rejected",
};

export const STAGE_HINT: Record<CandidateStage, string> = {
  new: "The AI has not scored this resume yet.",
  screening: "Scored by the AI, with a quote from the resume behind each score.",
  needs_review: "The AI could not score this resume reliably. Read it yourself and decide.",
  shortlisted: "You chose this candidate to interview.",
  interview: "Shortlisted with tailored questions prepared for the AI Interview Avatar.",
  rejected: "Rejected.",
};

export const APPROVAL_LABEL = {
  rubric: "Review the criteria",
  shortlist: "Choose the shortlist",
  outreach: "AI interview prep",
} as const;

export type Match = { label: string; tone: "success" | "ai" | "warning" | "neutral" };

/** A 0 to 5 score as a word a person can act on. */
export function matchLabel(score: number): Match {
  if (score >= 4) return { label: "Strong match", tone: "success" };
  if (score >= 3) return { label: "Good match", tone: "ai" };
  if (score >= 2) return { label: "Partial match", tone: "warning" };
  return { label: "Weak match", tone: "neutral" };
}
