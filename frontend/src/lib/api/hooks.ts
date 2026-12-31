"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";

import { api, type ActivityFilter, type DecisionBody, type Job } from "./client";

export const keys = {
  jobs: ["jobs"] as const,
  job: (id: string) => ["job", id] as const,
  candidates: (id: string) => ["candidates", id] as const,
  candidate: (id: string, candidateId: string) => ["candidate", id, candidateId] as const,
  pipeline: (id: string) => ["pipeline", id] as const,
  ranking: (id: string) => ["ranking", id] as const,
  approvals: (id: string) => ["approvals", id] as const,
};

/** Everything that can change while a run is in progress. */
export function jobKeys(id: string) {
  return [
    keys.job(id),
    keys.candidates(id),
    keys.pipeline(id),
    keys.ranking(id),
    keys.approvals(id),
    keys.jobs,
    ["overview"],
    ["pool"],
    ["interviews"],
    ["activity"],
    ["usage", id],
    ["candidate", id],
  ];
}

export const useOverview = () =>
  useQuery({ queryKey: ["overview"], queryFn: api.overview, refetchInterval: 5000 });

/** AI tokens used today. */
export const useQuota = () =>
  useQuery({ queryKey: ["quota"], queryFn: api.quota, refetchInterval: 15000, retry: false });

/**
 * Show dollar costs only when the configured models have list prices (models listed in backend core/pricing.py).
 * On free tiers and local models a cost would read as a misleading $0: show token usage instead.
 */
export const useShowCost = () => useQuota().data?.models?.priced ?? false;

export const useJobs = () =>
  useQuery({ queryKey: keys.jobs, queryFn: api.jobs.list, refetchInterval: 5000 });

export const useJob = (id: string) =>
  useQuery({ queryKey: keys.job(id), queryFn: () => api.jobs.get(id) });

export const useCandidates = (id: string) =>
  useQuery({ queryKey: keys.candidates(id), queryFn: () => api.jobs.candidates(id) });

export const usePipeline = (id: string) =>
  useQuery({ queryKey: keys.pipeline(id), queryFn: () => api.pipeline.status(id) });

export const useUsage = (id: string) =>
  useQuery({ queryKey: ["usage", id], queryFn: () => api.jobs.usage(id), refetchInterval: 10000 });

/** Saved evaluation reports, and whether one describes the models in use now. */
export const useEvalBoard = () => useQuery({ queryKey: ["evals"], queryFn: api.evals.board });

/** Every candidate across all jobs. */
export const usePool = () => useQuery({ queryKey: ["pool"], queryFn: api.candidates, refetchInterval: 10000 });

export const useInterviews = () =>
  useQuery({ queryKey: ["interviews"], queryFn: api.interviews, refetchInterval: 10000 });

export const useUsageReport = (days: number) =>
  useQuery({ queryKey: ["usage-report", days], queryFn: () => api.usage(days), placeholderData: keepPreviousData });

/** The audit log, newest first. `limit` is the page size. */
export const useActivity = (filter: ActivityFilter = {}, limit = 50) =>
  useInfiniteQuery({
    queryKey: ["activity", filter, limit],
    queryFn: ({ pageParam }) => api.activity({ ...filter, limit, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    placeholderData: keepPreviousData,
  });

export const useApprovals = (id: string) =>
  useQuery({ queryKey: keys.approvals(id), queryFn: () => api.pipeline.approvals(id) });

/** Empty until a rubric is approved. */
export const useRanking = (id: string) =>
  useQuery({ queryKey: keys.ranking(id), queryFn: () => api.pipeline.ranking(id) });

export const useCandidateDetail = (id: string, candidateId: string | null) =>
  useQuery({
    queryKey: keys.candidate(id, candidateId ?? ""),
    queryFn: () => api.jobs.candidate(id, candidateId as string),
    enabled: candidateId !== null,
  });

/**
 * Load a job (and one candidate) before it is opened, e.g. when the pointer reaches its row. The
 * next page then has its data at once: no skeleton, and the score can travel across.
 */
export function useWarm() {
  const qc = useQueryClient();
  return useCallback(
    (jobId: string, candidateId?: string) => {
      const load = (queryKey: readonly unknown[], queryFn: () => Promise<unknown>) =>
        void qc.prefetchQuery({ queryKey, queryFn, staleTime: 15_000 });
      load(keys.job(jobId), () => api.jobs.get(jobId));
      load(keys.candidates(jobId), () => api.jobs.candidates(jobId));
      load(keys.pipeline(jobId), () => api.pipeline.status(jobId));
      load(keys.ranking(jobId), () => api.pipeline.ranking(jobId));
      if (candidateId) load(keys.candidate(jobId, candidateId), () => api.jobs.candidate(jobId, candidateId));
    },
    [qc],
  );
}

/** The key sits under the candidate's, so live updates refresh both. */
const interviewKey = (id: string, candidateId: string) => [...keys.candidate(id, candidateId), "interview"] as const;

export const useInterview = (id: string, candidateId: string) =>
  useQuery({
    queryKey: interviewKey(id, candidateId),
    queryFn: () => api.interview.get(id, candidateId),
    // Outside the job's own pages there are no live updates.
    refetchInterval: (q) => (q.state.data && !q.state.data.report && !q.state.data.report_error ? 5000 : false),
  });

export function useInterviewLink(id: string, candidateId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.interview.createLink(id, candidateId),
    onSuccess: (interview) => {
      qc.setQueryData(interviewKey(id, candidateId), interview);
      qc.invalidateQueries({ queryKey: ["interviews"] });
    },
    onError: (e: Error) => toast.error("Could not make the link", { description: e.message }),
  });
}

export function useRetryReport(id: string, candidateId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.interview.retryReport(id, candidateId),
    onSuccess: () => qc.invalidateQueries({ queryKey: interviewKey(id, candidateId) }),
    onError: (e: Error) => toast.error("Could not write the report", { description: e.message }),
  });
}

/** Per-job display settings (e.g. hide names). Updates the cached job at once. */
export function useJobSettings(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { blind_names: boolean }) => api.jobs.updateSettings(id, body),
    onMutate: (body) => {
      const prev = qc.getQueryData<Job>(keys.job(id));
      if (prev) qc.setQueryData<Job>(keys.job(id), { ...prev, ...body });
      return { prev };
    },
    onError: (e: Error, _b, ctx) => {
      if (ctx?.prev) qc.setQueryData(keys.job(id), ctx.prev);
      toast.error("Could not save the setting", { description: e.message });
    },
    onSuccess: (job) => qc.setQueryData(keys.job(id), job),
  });
}

export function useStartPipeline(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.pipeline.start(id),
    onSuccess: () => jobKeys(id).forEach((k) => qc.invalidateQueries({ queryKey: k })),
    onError: (e: Error) => toast.error("Could not start the pipeline", { description: e.message }),
  });
}

/** Score people who applied late, or reopen the shortlist of a finished job. */
export function useNextRound(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.pipeline.nextRound(id),
    onSuccess: () => jobKeys(id).forEach((k) => qc.invalidateQueries({ queryKey: k })),
    onError: (e: Error) => toast.error("Could not start a new round", { description: e.message }),
  });
}

/** Lists that show a job or a person, but not the page of the thing itself: it is gone. */
const LISTS = [keys.jobs, ["overview"], ["pool"], ["interviews"], ["activity"]];

export function useDeleteJob(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.jobs.remove(id),
    onSuccess: () => {
      LISTS.forEach((k) => qc.invalidateQueries({ queryKey: k }));
      toast.success("Job deleted");
    },
    onError: (e: Error) => toast.error("Could not delete this job", { description: e.message }),
  });
}

export function useDeleteCandidate(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (candidateId: string) => api.jobs.removeCandidate(id, candidateId),
    onSuccess: () => {
      [...LISTS, keys.candidates(id), keys.ranking(id), keys.pipeline(id), keys.approvals(id)].forEach((k) => qc.invalidateQueries({ queryKey: k }));
      toast.success("Candidate deleted");
    },
    onError: (e: Error) => toast.error("Could not delete this candidate", { description: e.message }),
  });
}

/** Score one candidate again, for a resume the AI could not score the first time. */
export function useRescore(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (candidateId: string) => api.jobs.rescore(id, candidateId),
    onSuccess: () => {
      toast.success("Scoring again", { description: "This takes a minute. The page updates by itself." });
      jobKeys(id).forEach((k) => qc.invalidateQueries({ queryKey: k }));
    },
    onError: (e: Error) => toast.error("Could not start scoring", { description: e.message }),
  });
}

export function useDecide(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DecisionBody) => api.pipeline.decide(id, body),
    onSuccess: () => jobKeys(id).forEach((k) => qc.invalidateQueries({ queryKey: k })),
    onError: (e: Error) => toast.error("Could not save your decision", { description: e.message }),
  });
}
