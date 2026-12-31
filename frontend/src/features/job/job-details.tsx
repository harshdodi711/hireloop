"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, FileText, Lock } from "lucide-react";
import { useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";

import { RubricSummary } from "../intake/review";

/** What this job screens against: the locked rubric, read-only, plus the notes it was built from. */
export function JobDetails({ jobId }: { jobId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["jobs", jobId, "rubric"],
    queryFn: () => api.intake.jobRubric(jobId),
  });
  const [showSource, setShowSource] = useState(false);

  if (isLoading)
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  if (error || !data) return <p className="py-10 text-center text-sm text-muted-foreground">{error?.message ?? "No criteria for this job yet."}</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-muted/30 px-4 py-3 text-sm">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Lock className="size-3.5 text-muted-foreground" aria-hidden />
          Criteria {data.version}
        </span>
        <span className="text-muted-foreground">
          {data.locked_at ? `Locked ${new Date(data.locked_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : "Not locked yet"}
        </span>
        <span className="text-muted-foreground sm:ml-auto">
          {data.structured ? "Every resume in this job is graded against exactly this." : "Older job: converted from its original criteria."}
        </span>
      </div>

      <RubricSummary rubric={data.rubric} />

      {data.description.trim() && (
        <section className="rounded-xl border bg-card/60">
          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            aria-expanded={showSource}
            className="flex w-full items-center gap-2 px-5 py-4 text-left text-sm font-semibold"
          >
            <FileText className="size-4 text-muted-foreground" aria-hidden />
            Original job description
            <ChevronDown className={cn("ml-auto size-4 text-muted-foreground transition-transform", showSource && "rotate-180")} aria-hidden />
          </button>
          {showSource && (
            <pre className="max-h-96 overflow-y-auto border-t px-5 py-4 font-sans text-sm whitespace-pre-wrap text-muted-foreground">{data.description}</pre>
          )}
        </section>
      )}
    </div>
  );
}
