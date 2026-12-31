/**
 * Shapes the OpenAPI schema leaves open: the pending-approval payload and the live snapshot.
 * They mirror backend/app/agents (interrupt payloads) and services/insight.py (snapshot).
 */

import type { CandidateStage, JobStatus } from "./client";

export interface RubricCriterion {
  name: string;
  description: string;
  weight: number;
  must_have: boolean;
}

export interface RubricPending {
  kind: "rubric";
  rubric_id: string;
  criteria: RubricCriterion[];
}

export interface ShortlistRow {
  candidate_id: string;
  display_name: string;
  rank: number;
  score: number;
  must_have_gaps: string[];
}

export interface ShortlistPending {
  kind: "shortlist";
  approval_id: string;
  candidates: ShortlistRow[];
  suggested: string[];
}

export interface InterviewQuestion {
  criterion: string;
  question: string;
  why: string;
}

export type PendingApproval = RubricPending | ShortlistPending;

export type Phase =
  | "idle"
  | "rubric_draft"
  | "rubric_approval"
  | "screening"
  | "shortlist_approval"
  | "interview_kit"
  | "done"
  | "failed";

export interface ActivityItem {
  at: string;
  actor: string;
  action: string;
  target: string;
  who: string | null;
  detail: Record<string, unknown>;
}

export interface Snapshot {
  job_id: string;
  status: JobStatus;
  phase: Phase;
  pending_kind: "rubric" | "shortlist" | null;
  candidates_total: number;
  candidates_scored: number;
  candidates_needs_review: number;
  /** Uploaded, not scored yet. */
  candidates_new: number;
  /** Scored, not on a shortlist yet. */
  candidates_undecided: number;
  round: number;
  stages: Record<string, CandidateStage>;
  /** Candidate id to how far their interview is; changes whenever it moves on. */
  interviews: Record<string, string>;
  milestones: Record<string, Record<string, unknown>>;
  critic_retries: number;
  github_checked: number;
  activity: ActivityItem[];
}
