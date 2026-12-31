"use client";

import { Loader2, ScrollText } from "lucide-react";
import { useState } from "react";

import { Picker, Segmented } from "@/components/hl/controls";
import { EmptyState } from "@/components/hl/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useActivity, useJobs } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

import { ActivityList } from "./activity-list";

type By = "all" | "person" | "ai";

/** The full audit log. Give it a job to show only that job's lines. */
export function ActivityLog({ jobId }: { jobId?: string }) {
  const [by, setBy] = useState<By>("all");
  const [job, setJob] = useState("");
  const jobs = useJobs().data ?? [];
  const log = useActivity({ jobId: jobId ?? (job || undefined), by: by === "all" ? undefined : by });
  const items = log.data?.pages.flatMap((p) => p.items);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Who"
          value={by}
          onChange={setBy}
          options={[
            { value: "all", label: "Everything" },
            { value: "person", label: "Your decisions" },
            { value: "ai", label: "What the AI did" },
          ]}
        />
        {!jobId && (
          <Picker label="Job" value={job} onChange={setJob}>
            <option value="">All jobs</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </Picker>
        )}
      </div>

      {log.error ? (
        <EmptyState title="Could not load the log" description={log.error.message} />
      ) : !items ? (
        <Skeleton className="h-96 w-full" />
      ) : items.length === 0 ? (
        <EmptyState icon={<ScrollText />} title="Nothing here yet" description="Every step the AI takes and every decision you make is written here." />
      ) : (
        <div className={cn("surface rounded-lg px-5 py-4 transition-opacity", log.isPlaceholderData && "opacity-60")}>
          <ActivityList items={items} showJob={!jobId} byDay />
          {log.hasNextPage && (
            <div className="pt-4 text-center">
              <Button variant="outline" onClick={() => void log.fetchNextPage()} disabled={log.isFetchingNextPage}>
                {log.isFetchingNextPage && <Loader2 className="animate-spin" data-icon="inline-start" />}
                Load older
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
