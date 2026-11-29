"use client";

import { Briefcase, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { EmptyState } from "@/components/hl/page";
import { JobStatusBadge } from "@/components/hl/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useJobs } from "@/lib/api/hooks";
import { timeAgo } from "@/lib/format";
import { APPROVAL_LABEL } from "@/lib/labels";

function Progress({ scored, total, review }: { scored: number; total: number; review: number }) {
  if (total === 0) return <span className="text-xs text-muted-foreground">No resumes yet</span>;
  const pct = Math.round((scored / total) * 100);
  return (
    <div className="flex items-center gap-3">
      <div className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="num text-xs text-muted-foreground">
        {scored} of {total} scored
        {review > 0 && <span className="text-warning"> · {review} need review</span>}
      </span>
    </div>
  );
}

/** Jobs as a table. `limit` shows only the most recent few (used on the dashboard). */
export function JobsTable({ limit }: { limit?: number }) {
  const router = useRouter();
  const { data, isPending, error } = useJobs();

  if (error) return <EmptyState title="Could not load jobs" description={error.message} icon={<Briefcase />} />;

  if (isPending) {
    return (
      <div className="space-y-2" aria-busy>
        {Array.from({ length: limit ?? 4 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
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

  const jobs = limit ? data.slice(0, limit) : data;
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Job</TableHead>
            <TableHead className={limit ? "w-40" : "w-48"}>Status</TableHead>
            <TableHead>Scoring</TableHead>
            {!limit && <TableHead className="w-28 text-right">Created</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {jobs.map((job) => (
            <TableRow
              key={job.id}
              tabIndex={0}
              role="link"
              aria-label={`Open ${job.title}`}
              className="cursor-pointer outline-none focus-visible:bg-muted/60"
              onClick={() => router.push(`/jobs/${job.id}`)}
              onKeyDown={(e) => e.key === "Enter" && router.push(`/jobs/${job.id}`)}
            >
              <TableCell>
                <p className="font-medium">{job.title}</p>
                <p className="text-xs text-muted-foreground">created {timeAgo(job.created_at)}</p>
              </TableCell>
              <TableCell>
                <div className="flex flex-col items-start gap-1">
                  <JobStatusBadge status={job.status} />
                  {job.waiting_on && <span className="text-xs font-medium text-warning">{APPROVAL_LABEL[job.waiting_on]}</span>}
                </div>
              </TableCell>
              <TableCell>
                <Progress scored={job.candidates_scored} total={job.candidates_total} review={job.candidates_needs_review} />
              </TableCell>
              {!limit && <TableCell className="text-right text-xs text-muted-foreground">{timeAgo(job.created_at)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
