"use client";

import { ArrowRight, Briefcase, Plus, Search, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/hl/page";
import { JobStatusBadge } from "@/components/hl/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { JobStatus } from "@/lib/api/client";
import { useJobs } from "@/lib/api/hooks";
import { timeAgo } from "@/lib/format";
import { APPROVAL_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

type Filter = "all" | JobStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "waiting_approval", label: "Needs you" },
  { id: "running", label: "AI working" },
  { id: "done", label: "Done" },
  { id: "draft", label: "Not started" },
];

type JobRow = NonNullable<ReturnType<typeof useJobs>["data"]>[number];

function JobCard({ job }: { job: JobRow }) {
  const total = job.candidates_total;
  const pct = total === 0 ? 0 : Math.round((job.candidates_scored / total) * 100);
  const needsYou = job.status === "waiting_approval";
  return (
    <Link
      href={`/jobs/${job.id}`}
      className={cn(
        "surface group flex h-full flex-col rounded-xl p-4 outline-none transition-all hover:-translate-y-0.5 hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring",
        needsYou && "border-warning/50",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <JobStatusBadge status={job.status} />
        <span className="text-xs text-muted-foreground">{timeAgo(job.created_at)}</span>
      </div>

      <h3 className="mt-3 line-clamp-2 text-base leading-snug font-semibold tracking-tight">{job.title}</h3>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Users className="size-3.5" aria-hidden />
        {total === 0 ? "No resumes yet" : `${total} candidate${total === 1 ? "" : "s"}`}
      </p>

      <div className="mt-4 mb-4">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Scored</span>
          <span className="num">
            {job.candidates_scored}/{total}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Scored">
          <div className="h-full rounded-full bg-gradient-to-r from-primary to-ai transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs">
        {job.waiting_on ? (
          <span className="flex items-center gap-1.5 font-medium text-warning">
            <span className="size-1.5 rounded-full bg-warning" aria-hidden />
            {APPROVAL_LABEL[job.waiting_on]}
          </span>
        ) : job.candidates_needs_review > 0 ? (
          <span className="flex items-center gap-1.5 text-warning">
            <TriangleAlert className="size-3.5" aria-hidden />
            {job.candidates_needs_review} need review
          </span>
        ) : (
          <span className="text-muted-foreground">{job.status === "done" ? "All reviewed" : "Open job"}</span>
        )}
        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden />
      </div>
    </Link>
  );
}

/** Jobs as cards. `limit` is used on the Inbox; `controls` adds search and filters on the Jobs page. */
export function JobsTable({ limit, controls = false }: { limit?: number; controls?: boolean }) {
  const { data, isPending, error } = useJobs();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: data?.length ?? 0 };
    data?.forEach((j) => (c[j.status] = (c[j.status] ?? 0) + 1));
    return c;
  }, [data]);

  const grid = controls ? "sm:grid-cols-2 xl:grid-cols-3" : "sm:grid-cols-2";

  if (error) return <EmptyState title="Could not load jobs" description={error.message} icon={<Briefcase />} />;

  if (isPending) {
    return (
      <div className={cn("grid grid-cols-1 gap-4", grid)} aria-busy>
        {Array.from({ length: limit ?? 6 }).map((_, i) => (
          <Skeleton key={i} className="h-44 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <EmptyState
        icon={<Briefcase />}
        title="No jobs yet"
        description="Add a job description and a folder of resumes. The AI scores every candidate, and you approve each decision."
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
  const filtered = data
    .filter((j) => filter === "all" || j.status === filter)
    .filter((j) => !q || j.title.toLowerCase().includes(q));
  // Jobs that need a decision come first, so the list doubles as a to-do list.
  const sorted = controls
    ? [...filtered].sort((a, b) => Number(b.status === "waiting_approval") - Number(a.status === "waiting_approval"))
    : filtered;
  const jobs = sorted.slice(0, limit);

  return (
    <div className="space-y-4">
      {controls && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {FILTERS.filter((f) => f.id === "all" || (counts[f.id] ?? 0) > 0).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  filter === f.id ? "border-primary/40 bg-accent text-accent-foreground" : "bg-card text-muted-foreground hover:bg-muted",
                )}
              >
                {f.label} <span className="num opacity-70">{counts[f.id] ?? 0}</span>
              </button>
            ))}
          </div>
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search jobs" aria-label="Search jobs" className="pl-8" />
          </div>
        </div>
      )}

      {jobs.length === 0 ? (
        <EmptyState icon={<Search />} title="No jobs match" description="Try a different search or filter." />
      ) : (
        <ul className={cn("grid grid-cols-1 gap-4", grid)}>
          {jobs.map((job) => (
            <li key={job.id}>
              <JobCard job={job} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
