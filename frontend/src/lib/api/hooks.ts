"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, type DecisionBody } from "./client";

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
    ["usage", id],
    ["candidate", id],
  ];
}

export const useOverview = () =>
  useQuery({ queryKey: ["overview"], queryFn: api.overview, refetchInterval: 5000 });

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

export const useLatestEval = () => useQuery({ queryKey: ["eval-latest"], queryFn: api.evals.latest });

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

export function useStartPipeline(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.pipeline.start(id),
    onSuccess: () => jobKeys(id).forEach((k) => qc.invalidateQueries({ queryKey: k })),
    onError: (e: Error) => toast.error("Could not start the pipeline", { description: e.message }),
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
