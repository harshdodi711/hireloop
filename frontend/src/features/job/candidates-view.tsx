"use client";

import { ShieldAlert, Users } from "lucide-react";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/hl/page";
import { Avatar } from "@/components/hl/avatar";
import { ScoreRing } from "@/components/hl/score-ring";
import { MatchChip, StageBadge } from "@/components/hl/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { Candidate, CandidateStage } from "@/lib/api/client";
import { useCandidates, useRanking } from "@/lib/api/hooks";
import type { Snapshot } from "@/lib/api/types";
import { cn } from "@/lib/utils";

import { useCandidateLabel } from "./candidate-names";
import { CandidatePanel } from "./candidate-panel";

type Filter = "all" | "review" | "shortlist" | "unscored";

const FILTERS: { id: Filter; label: string; match: (s: CandidateStage) => boolean }[] = [
  { id: "all", label: "All", match: () => true },
  { id: "shortlist", label: "Shortlisted", match: (s) => s === "shortlisted" || s === "interview" },
  { id: "review", label: "Needs review", match: (s) => s === "needs_review" },
  { id: "unscored", label: "Not scored yet", match: (s) => s === "new" },
];

/** Ranked list on the left, the selected candidate's evidence on the right. */
export function CandidatesView({
  jobId,
  snapshot,
  selectedId,
  onSelect,
}: {
  jobId: string;
  snapshot: Snapshot | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const candidates = useCandidates(jobId);
  const ranking = useRanking(jobId);
  const label = useCandidateLabel();
  const [filter, setFilter] = useState<Filter>("all");

  const list = candidates.data;
  const byId = useMemo(() => new Map((ranking.data?.ranking ?? []).map((r) => [r.candidate_id, r])), [ranking.data]);
  // The live stage arrives a moment before the list refetches.
  const stageOf = (c: Candidate): CandidateStage => snapshot?.stages[c.id] ?? c.stage;

  const sorted = useMemo(
    () =>
      [...(list ?? [])].sort((a, b) => (byId.get(a.id)?.rank ?? 1e9) - (byId.get(b.id)?.rank ?? 1e9)),
    [list, byId],
  );

  if (!list) {
    return (
      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]" aria-busy>
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  if (list.length === 0) {
    return <EmptyState icon={<Users />} title="No candidates" description="Upload resumes to this job to see them here." />;
  }

  const activeFilter = FILTERS.find((f) => f.id === filter) ?? FILTERS[0];
  const shown = sorted.filter((c) => activeFilter.match(stageOf(c)));
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, sorted.filter((c) => f.match(stageOf(c))).length]));
  const selected = (selectedId && sorted.some((c) => c.id === selectedId) ? selectedId : (shown[0] ?? sorted[0]).id) as string;
  const screening = snapshot?.phase === "screening";

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[20rem_1fr]">
      <section aria-label="Candidates" className="lg:sticky lg:top-4">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {FILTERS.filter((f) => f.id === "all" || counts[f.id] > 0).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                filter === f.id ? "border-primary bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {f.label} <span className="num opacity-70">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <ul className="surface max-h-[calc(100vh-16rem)] divide-y overflow-y-auto rounded-xl">
          {shown.map((c) => {
            const r = byId.get(c.id);
            const stage = stageOf(c);
            const active = c.id === selected;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onSelect(c.id)}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "flex w-full items-center gap-3 border-l-2 px-3 py-3 text-left outline-none transition-colors focus-visible:bg-muted",
                    active ? "border-primary bg-accent/60" : "border-transparent hover:bg-muted/50",
                  )}
                >
                  <Avatar label={label(c.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{label(c.id)}</span>
                      {c.flags.includes("hidden_text_removed") && (
                        <ShieldAlert className="size-3.5 shrink-0 text-warning" aria-label="Hidden text removed" />
                      )}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      {r && <span className="num">#{r.rank}</span>}
                      {r && stage === "screening" ? (
                        <MatchChip score={r.score} />
                      ) : screening && stage === "new" ? (
                        <span className="flex items-center gap-1.5 text-ai">
                          <span className="size-1.5 animate-pulse rounded-full bg-ai" aria-hidden />
                          Scoring…
                        </span>
                      ) : (
                        <StageBadge stage={stage} />
                      )}
                    </span>
                  </span>
                  {r && <ScoreRing value={r.score} size={38} />}
                </button>
              </li>
            );
          })}
          {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No candidates in this group.</li>}
        </ul>
      </section>

      <section aria-label="Candidate details" className="surface min-h-96 min-w-0 rounded-xl">
        <CandidatePanel jobId={jobId} candidateId={selected} />
      </section>
    </div>
  );
}
