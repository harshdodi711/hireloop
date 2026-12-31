"use client";

import { Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";

import { Avatar } from "@/components/hl/avatar";
import { Picker, Segmented } from "@/components/hl/controls";
import { FORWARD } from "@/components/hl/motion";
import { EmptyState, Page } from "@/components/hl/page";
import { ScoreBar } from "@/components/hl/score-bar";
import { ScoreRing } from "@/components/hl/score-ring";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRanking } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

import { useCandidateLabel } from "./candidate-names";
import { MAX_COMPARE } from "./score-grid";
import { BULLET } from "./score-list";
import { useWorkspace } from "./workspace";

/** Up to four people side by side, criterion by criterion, with the quote behind each score. */
export function Compare() {
  const { jobId } = useWorkspace();
  const label = useCandidateLabel();
  const path = usePathname();
  const params = useSearchParams();
  const ranking = useRanking(jobId);
  const [view, setView] = useState<"all" | "different">("all");

  if (ranking.isPending) {
    return (
      <Page>
        <Skeleton className="h-96 w-full" />
      </Page>
    );
  }
  const rows = ranking.data?.ranking ?? [];
  if (rows.length < 2) {
    return (
      <Page>
        <EmptyState title="Nothing to compare yet" description="Comparing needs at least two scored candidates." />
      </Page>
    );
  }

  // No choice in the link yet: start with the top two.
  const asked = params.get("ids");
  const ids = (asked === null ? rows.slice(0, 2).map((r) => r.candidate_id) : asked.split(","))
    .filter((id, i, all) => all.indexOf(id) === i && rows.some((r) => r.candidate_id === id))
    .slice(0, MAX_COMPARE);
  const people = ids.map((id) => rows.find((r) => r.candidate_id === id)!);
  // replaceState is picked up by useSearchParams, so the link always shows this exact comparison.
  const set = (next: string[]) => window.history.replaceState(null, "", `${path}?ids=${next.join(",")}`);

  const scoreOf = (p: (typeof people)[number], criterion: string) => p.evaluations.find((e) => e.criterion === criterion);
  const criteria = [...(ranking.data?.criteria ?? [])]
    .map((c) => {
      const scores = people.map((p) => scoreOf(p, c.name)?.score ?? 0);
      return { ...c, best: Math.max(...scores), gap: Math.max(...scores) - Math.min(...scores) };
    })
    .filter((c) => view === "all" || c.gap >= 1)
    .sort((a, b) => (view === "different" ? b.gap - a.gap : 0) || Number(b.must_have) - Number(a.must_have) || b.weight - a.weight);
  const columns = { gridTemplateColumns: `minmax(9rem, 14rem) repeat(${people.length}, minmax(13rem, 1fr))` };

  return (
    <Page className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Criteria"
          value={view}
          onChange={setView}
          options={[
            { value: "all", label: "Every criterion" },
            { value: "different", label: "Biggest differences" },
          ]}
        />
        {people.length < MAX_COMPARE && people.length < rows.length && (
          <div className="flex items-center gap-2 sm:ml-auto">
            <Plus className="size-4 text-muted-foreground" aria-hidden />
            <Picker label="Add a candidate" value="" onChange={(id) => id && set([...ids, id])}>
              <option value="">Add a candidate</option>
              {rows
                .filter((r) => !ids.includes(r.candidate_id))
                .map((r) => (
                  <option key={r.candidate_id} value={r.candidate_id}>
                    #{r.rank} {label(r.candidate_id)}
                  </option>
                ))}
            </Picker>
          </div>
        )}
      </div>

      <div className="surface overflow-x-auto rounded-lg">
        <div role="table" aria-label="Comparison" className="min-w-fit">
          <div role="row" className="grid border-b" style={columns}>
            <span role="columnheader" className="sr-only">
              Criterion
            </span>
            <span aria-hidden />
            <AnimatePresence mode="popLayout" initial={false}>
              {people.map((p) => (
                <motion.div
                  role="columnheader"
                  key={p.candidate_id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ type: "spring", stiffness: 400, damping: 36 }}
                  className="flex items-center gap-3 border-l px-4 py-4"
                >
                  <ScoreRing value={p.score} size={48} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/jobs/${jobId}/candidates/${p.candidate_id}`} transitionTypes={FORWARD} className="flex items-center gap-2 font-medium hover:text-primary">
                      <Avatar label={label(p.candidate_id)} className="size-6 text-2xs" />
                      <span className="truncate">{label(p.candidate_id)}</span>
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground" title={p.must_have_gaps.join(", ")}>
                      #{p.rank}
                      {p.must_have_gaps.length > 0 ? `, missing ${p.must_have_gaps.length} required` : ", meets every requirement"}
                    </p>
                  </div>
                  {people.length > 1 && (
                    <Button variant="ghost" size="icon-xs" onClick={() => set(ids.filter((id) => id !== p.candidate_id))} aria-label={`Remove ${label(p.candidate_id)}`}>
                      <X />
                    </Button>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          {criteria.map((c, i) => (
            <motion.div role="row" key={c.name} layout="position" transition={{ type: "spring", stiffness: 400, damping: 40 }} className="grid border-b last:border-b-0" style={columns}>
              <div role="rowheader" className="px-4 py-3.5">
                <p className="text-sm font-medium">{c.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{c.must_have ? "Required" : "Nice to have"}</p>
              </div>
              {people.map((p) => {
                const e = scoreOf(p, c.name);
                const score = e?.score ?? 0;
                // Mark who is ahead only when the gap is more than noise between two runs.
                const ahead = c.gap >= 1 && score === c.best;
                return (
                  <div role="cell" key={p.candidate_id} className={cn("border-l px-4 py-3.5", ahead && "bg-accent/50")}>
                    <ScoreBar value={score} delay={i * 0.03} />
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground" title={e?.evidence[0]?.quote}>
                      {e?.evidence[0] ? `“${e.evidence[0].quote.replace(BULLET, "")}”` : "Nothing in the resume."}
                    </p>
                  </div>
                );
              })}
            </motion.div>
          ))}
          {criteria.length === 0 && <p className="px-4 py-10 text-center text-sm text-muted-foreground">These candidates score within one point of each other on every criterion.</p>}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">A tinted cell is ahead by a point or more. Smaller gaps are within what the AI varies by from run to run.</p>
    </Page>
  );
}
