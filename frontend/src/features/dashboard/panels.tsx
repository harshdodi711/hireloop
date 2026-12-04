"use client";

import { ArrowRight, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Skeleton } from "@/components/ui/skeleton";
import { useJobs } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

function Card({
  title,
  icon: Icon,
  children,
  className,
}: {
  title: string;
  icon: typeof TriangleAlert;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("surface rounded-xl p-4", className)}>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md bg-ai-soft text-ai">
          <Icon className="size-3.5" aria-hidden />
        </span>
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      {children}
    </section>
  );
}

/** Jobs with resumes the AI could not score reliably. Approvals are listed separately above. */
export function NeedsAttention() {
  const { data, isPending } = useJobs();
  const rows = (data ?? []).filter((j) => j.candidates_needs_review > 0).slice(0, 5);
  return (
    <Card title="Needs a manual read" icon={TriangleAlert} className="h-full">
      {isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No resume is waiting for a manual read.</p>
      ) : (
        <ul className="divide-y">
          {rows.map((j) => (
            <li key={j.id}>
              <Link href={`/jobs/${j.id}`} className="group flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium group-hover:underline">{j.title}</span>
                  <span className="block text-xs text-warning">
                    {j.candidates_needs_review} need a manual read
                  </span>
                </span>
                <span className="num text-xs text-muted-foreground">
                  {j.candidates_scored}/{j.candidates_total} scored
                </span>
                <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
