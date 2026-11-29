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

function Progress({ scored, total, review }: { scored: number; total: number; review: number }) {
  if (total === 0) return <span className="text-xs text-muted-foreground">No resumes yet</span>;
  const pct = Math.round((scored / total) * 100);
  return (
    <div className="flex items-center gap-3">
      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="num text-xs text-muted-foreground">
        {scored}/{total} scored
        {review > 0 && <span className="text-warning"> · {review} to review</span>}
      </span>
    </div>
  );
}

export function JobsTable() {
  const router = useRouter();
  const { data: jobs, isPending, error } = useJobs();

  if (error) {
    return (
      <EmptyState
        title="Could not load jobs"
        description={error.message}
        icon={<Briefcase />}
      />
    );
  }

  if (isPending) {
    return (
      <div className="space-y-2" aria-busy>
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (jobs.length === 0) {
    return (
      <EmptyState
        icon={<Briefcase />}
        title="No jobs yet"
        description="Add a job description and a folder of resumes. HireLoop drafts the rubric, screens every candidate and asks you before anything is decided."
        action={
          <Link href="/jobs/new" className={buttonVariants()}>
            <Plus data-icon="inline-start" />
            New job
          </Link>
        }
      />
    );
  }

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Job</TableHead>
            <TableHead className="w-36">Status</TableHead>
            <TableHead className="w-72">Screening</TableHead>
            <TableHead className="w-32 text-right">Created</TableHead>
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
              <TableCell className="font-medium">{job.title}</TableCell>
              <TableCell>
                <JobStatusBadge status={job.status} />
              </TableCell>
              <TableCell>
                <Progress
                  scored={job.candidates_scored}
                  total={job.candidates_total}
                  review={job.candidates_needs_review}
                />
              </TableCell>
              <TableCell className="text-right text-xs text-muted-foreground">{timeAgo(job.created_at)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
