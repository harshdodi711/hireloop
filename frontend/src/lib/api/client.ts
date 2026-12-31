/**
 * Typed API client. Request/response types come from the backend's OpenAPI schema
 * (`npm run gen:api`), so a backend change that breaks the UI fails the type check.
 */

import { clearToken, getToken } from "@/lib/auth";

import type { components } from "./schema";

type S = components["schemas"];

export type Job = S["JobOut"];
export type JobSummary = S["JobSummary"];
export type Candidate = S["CandidateOut"];
export type CandidateDetail = S["CandidateDetail"];
export type CandidateEvaluation = S["CandidateEvaluation"];
export type PipelineStatus = S["PipelineStatus"];
export type Ranking = S["RankingOut"];
export type RankedCandidate = S["RankedCandidate"];
export type Approval = S["ApprovalOut"];
export type IngestResponse = S["IngestResponse"];
export type DecisionBody = S["DecisionIn"];
export type Usage = S["UsageOut"];
export type Overview = S["OverviewOut"];
export type Quota = S["QuotaOut"];
export type WaitingItem = S["WaitingItem"];
export type EvalReport = S["EvalReport"];
export type EvalMetric = S["Metric"];
export type EvalBoard = S["EvalBoard"];
export type ActiveModels = S["ActiveModels"];
export type PoolCandidate = S["PoolCandidate"];
export type InterviewKit = S["InterviewKitOut"];
export type AuditItem = S["AuditItem"];
export type AuditPage = S["AuditPage"];
export type UsageReport = S["UsageReport"];
export type UsageGroup = S["UsageGroup"];
export type Rubric = S["JobRequisitionRubric"];
export type RubricSkill = S["Skill"];
export type RubricKnockout = S["Knockout"];
export type RubricFlag = S["Flag"];
export type RubricCustomCriterion = S["CustomCriterion"];
export type RubricIssue = S["Issue"];
export type IntakeTurn = S["TurnResult"];
export type IntakeTurnBody = S["TurnIn"];
export type IntakeTemplate = S["Template"];
export type DeployResult = S["DeployOut"];
export type LockedRubric = S["LockedRubric"];
export type Interview = S["InterviewOut"];
export type InterviewReport = S["InterviewReport"];
export type InterviewStatus = S["InterviewStatus"];
export type PublicInterview = S["PublicInterview"];
export type Session = { email: string; token: string; expires_at: number };
export type Me = { email: string; auth_enabled: boolean };
export type JobStatus = Job["status"];
export type ActivityFilter = { by?: "person" | "ai"; jobId?: string };
export type CandidateStage = Candidate["stage"];

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail)) return body.detail.map((d: { msg: string }) => d.msg).join("; ");
  } catch {
    /* not JSON */
  }
  return `Request failed (${res.status})`;
}

/** Fetch a binary file (e.g. a resume PDF) with the session token, as a Blob. */
async function requestBlob(path: string): Promise<Blob> {
  let res: Response;
  try {
    const token = getToken();
    res = await fetch(`${API_URL}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError(`Cannot reach the API at ${API_URL}. Is the backend running?`, 0);
  }
  if (!res.ok) throw new ApiError(await errorMessage(res), res.status);
  return res.blob();
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    const token = getToken();
    const headers = new Headers(init?.headers);
    if (token) headers.set("authorization", `Bearer ${token}`);
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(`Cannot reach the API at ${API_URL}. Is the backend running?`, 0);
  }
  if (res.status === 401 && path !== "/auth/login") {
    // Session missing or expired: drop it and send the user to sign in.
    clearToken();
    if (typeof window !== "undefined" && window.location.pathname !== "/login") {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/login"; // full reload also clears cached data
    }
  }
  if (!res.ok) throw new ApiError(await errorMessage(res), res.status);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  auth: {
    login: (body: { email: string; password: string }) => request<Session>("/auth/login", json(body)),
    me: () => request<Me>("/auth/me"),
  },
  health: () => request<{ status: string; database: string }>("/health"),
  overview: () => request<Overview>("/overview"),
  quota: () => request<Quota>("/overview/quota"),
  usage: (days: number) => request<UsageReport>(`/overview/usage?days=${days}`),
  candidates: () => request<PoolCandidate[]>("/candidates"),
  interviews: () => request<InterviewKit[]>("/interviews"),
  activity: (filter: ActivityFilter & { cursor?: string | null; limit?: number }) => {
    const query = new URLSearchParams();
    if (filter.by) query.set("by", filter.by);
    if (filter.jobId) query.set("job_id", filter.jobId);
    if (filter.cursor) query.set("cursor", filter.cursor);
    query.set("limit", String(filter.limit ?? 50));
    return request<AuditPage>(`/activity?${query}`);
  },
  jobs: {
    list: () => request<JobSummary[]>("/jobs"),
    get: (id: string) => request<Job>(`/jobs/${id}`),
    remove: (id: string) => request<void>(`/jobs/${id}`, { method: "DELETE" }),
    removeCandidate: (id: string, candidateId: string) => request<void>(`/jobs/${id}/candidates/${candidateId}`, { method: "DELETE" }),
    create: (body: { title: string; description: string }) => request<Job>("/jobs", json(body)),
    uploadResumes: (id: string, files: File[]) => {
      const form = new FormData();
      files.forEach((f) => form.append("files", f));
      return request<IngestResponse>(`/jobs/${id}/resumes`, { method: "POST", body: form });
    },
    candidates: (id: string) => request<Candidate[]>(`/jobs/${id}/candidates`),
    updateSettings: (id: string, body: { blind_names: boolean }) =>
      request<Job>(`/jobs/${id}/settings`, { ...json(body), method: "PATCH" }),
    usage: (id: string) => request<Usage>(`/jobs/${id}/usage`),
    resumeFile: (id: string, candidateId: string) => requestBlob(`/jobs/${id}/candidates/${candidateId}/resume`),
    candidate: (id: string, candidateId: string) =>
      request<CandidateDetail>(`/jobs/${id}/candidates/${candidateId}`),
    rescore: (id: string, candidateId: string) =>
      request<{ status: string }>(`/jobs/${id}/candidates/${candidateId}/rescore`, { method: "POST" }),
  },
  interview: {
    get: (id: string, candidateId: string) => request<Interview | null>(`/jobs/${id}/candidates/${candidateId}/interview`),
    createLink: (id: string, candidateId: string) => request<Interview>(`/jobs/${id}/candidates/${candidateId}/interview`, { method: "POST" }),
    retryReport: (id: string, candidateId: string) =>
      request<{ status: string }>(`/jobs/${id}/candidates/${candidateId}/interview/report`, { method: "POST" }),
  },
  /** The candidate's side. The token from their link is the only permission it needs. */
  room: {
    open: (token: string) => request<PublicInterview>(`/interview/${token}`),
    start: (token: string) => request<PublicInterview>(`/interview/${token}/start`, { method: "POST" }),
    answer: (token: string, body: { text: string; turn: number }) => request<PublicInterview>(`/interview/${token}/answer`, json(body)),
    finish: (token: string) => request<PublicInterview>(`/interview/${token}/finish`, { method: "POST" }),
  },
  evals: {
    board: () => request<EvalBoard>("/evals"),
  },
  intake: {
    parseJd: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return request<S["ParsedJD"]>("/intake/parse-jd", { method: "POST", body: form });
    },
    turn: (body: IntakeTurnBody) => request<IntakeTurn>("/intake/turn", json(body)),
    templates: () => request<IntakeTemplate[]>("/intake/templates"),
    deploy: (body: { rubric: Rubric; source?: string | null }) => request<DeployResult>("/intake/deploy", json(body)),
    jobRubric: (jobId: string) => request<LockedRubric>(`/intake/jobs/${jobId}/rubric`),
  },
  pipeline: {
    status: (id: string) => request<PipelineStatus>(`/jobs/${id}/pipeline`),
    start: (id: string) => request<PipelineStatus>(`/jobs/${id}/pipeline/start`, { method: "POST" }),
    nextRound: (id: string) => request<PipelineStatus>(`/jobs/${id}/pipeline/next-round`, { method: "POST" }),
    decide: (id: string, body: DecisionBody) =>
      request<PipelineStatus>(`/jobs/${id}/pipeline/decision`, json(body)),
    ranking: (id: string) => request<Ranking>(`/jobs/${id}/ranking`),
    approvals: (id: string) => request<Approval[]>(`/jobs/${id}/approvals`),
  },
};
