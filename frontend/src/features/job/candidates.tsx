"use client";

import { FileText, ShieldAlert, Users } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { Avatar } from "@/components/hl/avatar";
import { SearchBox, Segmented, type Sort } from "@/components/hl/controls";
import { FORWARD, Morph } from "@/components/hl/motion";
import { EmptyState, Page } from "@/components/hl/page";
import { ScoreRing } from "@/components/hl/score-ring";
import { StageBadge } from "@/components/hl/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ResumeUpload } from "@/features/jobs/resume-upload";
import { useRanking, useWarm } from "@/lib/api/hooks";
import { matchLabel, STRONG_SCORE } from "@/lib/labels";
import { cn } from "@/lib/utils";

import { useCandidateLabel, useNamesHidden } from "./candidate-names";
import { ResumeDialog } from "./resume-file";
import { ScoreGrid, type Row } from "./score-grid";
import { useWorkspace } from "./workspace";

type Filter = "all" | "chosen" | "meets" | "review" | "unscored";

const FILTERS: { value: Filter; label: string; match: (r: Row) => boolean }[] = [
  { value: "all", label: "All", match: () => true },
  { value: "chosen", label: "Shortlisted", match: (r) => r.stage === "shortlisted" || r.stage === "interview" },
  { value: "meets", label: "Meet requirements", match: (r) => r.score !== null && r.gaps.length === 0 },
  { value: "review", label: "Needs review", match: (r) => r.stage === "needs_review" },
  { value: "unscored", label: "Not scored", match: (r) => r.stage === "new" },
];

/** The first page of a job: its people, best match first. The full score table is one click away. */
export function JobCandidates() {
  const { jobId, candidates, stageOf } = useWorkspace();
  const label = useCandidateLabel();
  const ranking = useRanking(jobId);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<"list" | "table">("list");
  const [sort, setSort] = useState<Sort<string>>({ key: "rank", desc: false });

  const criteria = useMemo(
    () => [...(ranking.data?.criteria ?? [])].sort((a, b) => Number(b.must_have) - Number(a.must_have) || b.weight - a.weight),
    [ranking.data],
  );
  const rows = useMemo<Row[]>(() => {
    const ranked = new Map((ranking.data?.ranking ?? []).map((r) => [r.candidate_id, r]));
    return candidates.map((c) => {
      const r = ranked.get(c.id);
      return {
        id: c.id,
        name: label(c.id),
        stage: stageOf(c),
        hidden: c.flags.includes("hidden_text_removed"),
        rank: r?.rank ?? null,
        score: r?.score ?? null,
        gaps: r?.must_have_gaps ?? [],
        byCriterion: new Map((r?.evaluations ?? []).map((e) => [e.criterion, e])),
      };
    });
  }, [ranking.data, candidates, label, stageOf]);

  if (candidates.length === 0) {
    return (
      <Page>
        <section className="surface mx-auto max-w-3xl rounded-lg p-6">
          <h2 className="font-heading text-xl font-semibold tracking-tight">Add resumes</h2>
          <p className="mt-1 mb-5 text-sm text-muted-foreground">Screening starts as soon as they are in, against the criteria you locked.</p>
          <ResumeUpload jobId={jobId} />
        </section>
      </Page>
    );
  }
  if (ranking.isPending) {
    return (
      <Page>
        <Skeleton className="h-96 w-full" />
      </Page>
    );
  }

  const q = query.trim().toLowerCase();
  const active = FILTERS.find((f) => f.value === filter) ?? FILTERS[0];
  // The list is always best first. Only the table has headings to sort by.
  const by = view === "list" ? { key: "rank", desc: false } : sort;
  const value = (r: Row) => (by.key === "rank" ? (r.rank ?? 1e9) : by.key === "score" ? (r.score ?? -1) : (r.byCriterion.get(by.key)?.score ?? -1));
  const shown = rows
    .filter((r) => active.match(r) && (!q || r.name.toLowerCase().includes(q)))
    .sort((a, b) => {
      const order = by.key === "name" ? a.name.localeCompare(b.name, undefined, { numeric: true }) : value(a) - value(b);
      return order * (by.desc ? -1 : 1) || (a.rank ?? 1e9) - (b.rank ?? 1e9);
    });
  const filters = FILTERS.map((f) => ({ ...f, n: rows.filter(f.match).length })).filter((f) => f.value === "all" || f.n > 0);

  return (
    <Page className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchBox value={query} onChange={setQuery} placeholder="Search candidates" className="w-full sm:w-56" />
        {filters.length > 1 && (
          <div className="no-scrollbar max-w-full overflow-x-auto">
            <Segmented label="Show" value={filter} onChange={setFilter} options={filters.map((f) => ({ value: f.value, label: `${f.label} ${f.n}` }))} />
          </div>
        )}
        {criteria.length > 0 && (
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            className="sm:ml-auto"
            options={[
              { value: "list", label: "List" },
              { value: "table", label: "All scores" },
            ]}
          />
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={<Users />} title="Nobody matches" description="Try another search or group." />
      ) : view === "table" ? (
        <ScoreGrid rows={shown} criteria={criteria} sort={sort} onSort={setSort} />
      ) : (
        <CandidateList rows={shown} />
      )}
    </Page>
  );
}

/** One line per person: who, how good, what they lack, and their resume. */
function CandidateList({ rows }: { rows: Row[] }) {
  const { jobId } = useWorkspace();
  const router = useRouter();
  const warm = useWarm();
  const hidden = useNamesHidden();
  const [reading, setReading] = useState<Row | null>(null);

  return (
    <>
      <ul className="surface divide-y overflow-hidden rounded-lg">
        {rows.map((r, i) => {
          const href = `/jobs/${jobId}/candidates/${r.id}`;
          const strong = [...r.byCriterion].filter(([, e]) => e.score >= STRONG_SCORE).map(([name]) => name);
          return (
            <motion.li
              key={r.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: Math.min(i * 0.025, 0.3), ease: [0.22, 1, 0.36, 1] }}
              onPointerEnter={() => warm(jobId, r.id)}
              onClick={(e) => {
                if (!(e.target as HTMLElement).closest("a, button")) router.push(href, { transitionTypes: FORWARD });
              }}
              className="group flex cursor-pointer items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50 sm:px-5"
            >
              <span className="hidden w-5 shrink-0 text-right text-sm text-muted-foreground tabular-nums sm:block">{r.rank}</span>
              <Morph name={`who-${r.id}`}>
                <Avatar label={r.name} className="size-10" />
              </Morph>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <Link href={href} transitionTypes={FORWARD} className="truncate font-medium transition-colors group-hover:text-primary">
                    {r.name}
                  </Link>
                  {r.hidden && <ShieldAlert className="size-3.5 shrink-0 text-warning" aria-label="Hidden text was removed from this resume" />}
                </p>
                <p className={cn("truncate text-sm", r.gaps.length ? "text-warning" : "text-muted-foreground")} title={r.gaps.join(", ")}>
                  {r.score === null
                    ? r.stage === "needs_review"
                      ? "The AI could not score this one. Read the resume yourself."
                      : "Waiting to be scored"
                    : r.gaps.length
                      ? `Missing ${r.gaps.join(", ")}`
                      : `Meets every requirement${strong.length ? `, strong on ${strong.slice(0, 2).join(" and ")}` : ""}`}
                </p>
              </div>
              <span className="hidden shrink-0 md:block xl:w-32">
                <StageBadge stage={r.stage} />
              </span>
              <Button variant="outline" onClick={() => setReading(r)} aria-label={`Open the resume of ${r.name}`}>
                <FileText data-icon="inline-start" />
                <span className="hidden sm:inline">Resume</span>
              </Button>
              <span className="flex w-11 shrink-0 items-center justify-end xl:w-32 xl:justify-start xl:gap-2.5">
                {r.score !== null && (
                  <>
                    <Morph name={`score-${r.id}`}>
                      <ScoreRing value={r.score} size={42} />
                    </Morph>
                    <span className="hidden text-xs text-muted-foreground xl:inline">{matchLabel(r.score).label}</span>
                  </>
                )}
              </span>
            </motion.li>
          );
        })}
      </ul>
      <ResumeDialog resume={reading && { jobId, candidateId: reading.id, label: reading.name, hidden }} onClose={() => setReading(null)} />
    </>
  );
}
