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
export type WaitingItem = S["WaitingItem"];
export type EvalReport = S["EvalReport"];
export type EvalMetric = S["Metric"];
export type Session = { email: string; token: string; expires_at: number };
export type Me = { email: string; auth_enabled: boolean };
export type JobStatus = Job["status"];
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
  return (await res.json()) as T;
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
  jobs: {
    list: () => request<JobSummary[]>("/jobs"),
    get: (id: string) => request<Job>(`/jobs/${id}`),
    create: (body: { title: string; description: string }) => request<Job>("/jobs", json(body)),
    uploadResumes: (id: string, files: File[]) => {
      const form = new FormData();
      files.forEach((f) => form.append("files", f));
      return request<IngestResponse>(`/jobs/${id}/resumes`, { method: "POST", body: form });
    },
    candidates: (id: string) => request<Candidate[]>(`/jobs/${id}/candidates`),
    usage: (id: string) => request<Usage>(`/jobs/${id}/usage`),
    candidate: (id: string, candidateId: string) =>
      request<CandidateDetail>(`/jobs/${id}/candidates/${candidateId}`),
  },
  evals: {
    latest: () => request<EvalReport | null>("/evals/latest"),
  },
  pipeline: {
    status: (id: string) => request<PipelineStatus>(`/jobs/${id}/pipeline`),
    start: (id: string) => request<PipelineStatus>(`/jobs/${id}/pipeline/start`, { method: "POST" }),
    decide: (id: string, body: DecisionBody) =>
      request<PipelineStatus>(`/jobs/${id}/pipeline/decision`, json(body)),
    ranking: (id: string) => request<Ranking>(`/jobs/${id}/ranking`),
    approvals: (id: string) => request<Approval[]>(`/jobs/${id}/approvals`),
  },
};
