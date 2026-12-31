"use client";

import { Briefcase, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { SearchBox, Segmented, SortHead, type Sort } from "@/components/hl/controls";
import { FORWARD } from "@/components/hl/motion";
import { EmptyState } from "@/components/hl/page";
import { ScoreBar } from "@/components/hl/score-bar";
import { StageBar, StageLegend } from "@/components/hl/stage-bar";
import { JobStatusBadge } from "@/components/hl/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CandidateStage, JobStatus, JobSummary } from "@/lib/api/client";
import { useJobs, usePool, useWarm } from "@/lib/api/hooks";
import { timeAgo } from "@/lib/format";
import { APPROVAL_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

type Filter = "all" | JobStatus;
type Key = "title" | "candidates" | "best" | "created";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "waiting_approval", label: "Needs you" },
  { value: "running", label: "AI working" },
  { value: "done", label: "Done" },
  { value: "failed", label: "Failed" },
  { value: "draft", label: "Not started" },
];

interface Row extends JobSummary {
  stages: Partial<Record<CandidateStage, number>>;
  best: number | null;
}

const COMPARE: Record<Key, (a: Row, b: Row) => number> = {
  title: (a, b) => a.title.localeCompare(b.title),
  candidates: (a, b) => a.candidates_total - b.candidates_total,
  best: (a, b) => (a.best ?? -1) - (b.best ?? -1),
  created: (a, b) => a.created_at.localeCompare(b.created_at),
};

/** Every job with where its candidates are. `compact` is the short version on Home. */
export function JobsTable({ limit, compact = false }: { limit?: number; compact?: boolean }) {
  const router = useRouter();
  const warm = useWarm();
  const jobs = useJobs();
  const pool = usePool().data;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort<Key>>({ key: "created", desc: true });

  const rows = useMemo<Row[]>(() => {
    const byJob = Map.groupBy(pool ?? [], (c) => c.job_id);
    return (jobs.data ?? []).map((job) => {
      const people = byJob.get(job.id) ?? [];
      const stages: Row["stages"] = {};
      people.forEach((c) => (stages[c.stage] = (stages[c.stage] ?? 0) + 1));
      const scores = people.flatMap((c) => (c.score === null ? [] : [c.score]));
      return { ...job, stages, best: scores.length ? Math.max(...scores) : null };
    });
  }, [jobs.data, pool]);

  if (jobs.error) return <EmptyState icon={<Briefcase />} title="Could not load jobs" description={jobs.error.message} />;
  if (jobs.isPending) return <Skeleton className="h-64 w-full" />;
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Briefcase />}
        title="No jobs yet"
        description="Add a job description and a set of resumes. The AI scores every candidate and asks you before each decision."
        action={
          <Link href="/jobs/new" className={buttonVariants()}>
            <Plus data-icon="inline-start" />
            New job
          </Link>
        }
      />
    );
  }

  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((j) => (filter === "all" || j.status === filter) && (!q || j.title.toLowerCase().includes(q)))
    .sort((a, b) => COMPARE[sort.key](a, b) * (sort.desc ? -1 : 1))
    .slice(0, limit);
  const count = (f: Filter) => (f === "all" ? rows.length : rows.filter((j) => j.status === f).length);

  return (
    <div className="space-y-4">
      {!compact && (
        <div className="flex flex-wrap items-center gap-3">
          <SearchBox value={query} onChange={setQuery} placeholder="Search jobs" className="w-full sm:w-64" />
          <div className="no-scrollbar max-w-full overflow-x-auto">
            <Segmented
              label="Status"
              value={filter}
              onChange={setFilter}
              options={FILTERS.filter((f) => f.value === "all" || count(f.value) > 0).map((f) => ({
                value: f.value,
                label: `${f.label} ${count(f.value)}`,
              }))}
            />
          </div>
        </div>
      )}

      {shown.length === 0 ? (
        <EmptyState icon={<Search />} title="No jobs match" description="Try another search or status." />
      ) : (
        <div className="surface overflow-hidden rounded-lg">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {compact ? <TableHead className="pl-5 text-xs text-muted-foreground">Job</TableHead> : <SortHead id="title" sort={sort} onSort={setSort} className="pl-5">Job</SortHead>}
                <TableHead className="w-56 text-xs text-muted-foreground">Where candidates are</TableHead>
                {!compact && (
                  <>
                    <SortHead id="candidates" sort={sort} onSort={setSort} startDesc className="text-right">
                      Candidates
                    </SortHead>
                    <SortHead id="best" sort={sort} onSort={setSort} startDesc className="w-40">
                      Best score
                    </SortHead>
                    <SortHead id="created" sort={sort} onSort={setSort} startDesc>
                      Created
                    </SortHead>
                  </>
                )}
                <TableHead className="pr-5 text-xs text-muted-foreground">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((job) => (
                <TableRow
                  key={job.id}
                  onPointerEnter={() => warm(job.id)}
                  onFocus={() => warm(job.id)}
                  onClick={(e) => {
                    // The whole row opens the job; real links inside it keep working on their own.
                    if (!(e.target as HTMLElement).closest("a, button")) router.push(`/jobs/${job.id}`, { transitionTypes: FORWARD });
                  }}
                  className="group cursor-pointer"
                >
                  <TableCell className="max-w-72 py-3.5 pl-5 whitespace-normal">
                    <Link href={`/jobs/${job.id}`} transitionTypes={FORWARD} className="font-medium transition-colors group-hover:text-primary">
                      {job.title}
                    </Link>
                    {compact && <p className="mt-0.5 text-xs text-muted-foreground">{job.candidates_total} candidates</p>}
                  </TableCell>
                  <TableCell>
                    <StageBar counts={job.stages} />
                  </TableCell>
                  {!compact && (
                    <>
                      <TableCell className="text-right tabular-nums">{job.candidates_total}</TableCell>
                      <TableCell>{job.best === null ? <span className="text-xs text-muted-foreground">Not scored</span> : <ScoreBar value={job.best} />}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{timeAgo(job.created_at)}</TableCell>
                    </>
                  )}
                  <TableCell className="pr-5">
                    <JobStatusBadge status={job.status} />
                    {!compact && job.waiting_on && <p className="mt-1 text-xs text-muted-foreground">{APPROVAL_LABEL[job.waiting_on]}</p>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <StageLegend className={cn(compact && "px-1")} />
    </div>
  );
}
