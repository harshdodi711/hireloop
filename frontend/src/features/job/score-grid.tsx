"use client";

import { ArrowRight, Download, GitCompareArrows, ShieldAlert, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useState } from "react";

import { Avatar } from "@/components/hl/avatar";
import { SortHead, type Sort } from "@/components/hl/controls";
import { FORWARD, Morph } from "@/components/hl/motion";
import { ScoreLegend } from "@/components/hl/score-bar";
import { ScoreRing } from "@/components/hl/score-ring";
import { StageBadge } from "@/components/hl/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CandidateEvaluation, CandidateStage, Ranking } from "@/lib/api/client";
import { useWarm } from "@/lib/api/hooks";
import { downloadCsv } from "@/lib/csv";
import { formatScore, plural } from "@/lib/format";
import { scoreStep, STAGE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

import { useCandidateLabel } from "./candidate-names";
import { useWorkspace } from "./workspace";

export const MAX_COMPARE = 4;
const ANIMATED_ROWS = 60; // sliding rows on sort is for lists people can follow by eye

export interface Row {
  id: string;
  name: string;
  stage: CandidateStage;
  hidden: boolean;
  rank: number | null;
  score: number | null;
  gaps: string[];
  byCriterion: Map<string, Pick<CandidateEvaluation, "score" | "rationale">>;
}

/** Every candidate against every criterion, to compare people. The darker the cell, the stronger the evidence. */
export function ScoreGrid({
  rows: shown,
  criteria,
  sort,
  onSort: setSort,
}: {
  rows: Row[];
  criteria: Ranking["criteria"];
  sort: Sort<string>;
  onSort: (s: Sort<string>) => void;
}) {
  const { jobId, job } = useWorkspace();
  const router = useRouter();
  const warm = useWarm();
  const label = useCandidateLabel();
  const [picked, setPicked] = useState<string[]>([]);
  const [tip, setTip] = useState<{ row: string; criterion: string; x: number; y: number } | null>(null);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_COMPARE ? [...p, id] : p));
  const open = (id: string, criterion?: string) =>
    router.push(`/jobs/${jobId}/candidates/${id}${criterion ? `?criterion=${encodeURIComponent(criterion)}` : ""}`, { transitionTypes: FORWARD });

  const hovered = tip && shown.find((r) => r.id === tip.row);
  const hoveredEval = hovered && tip ? hovered.byCriterion.get(tip.criterion) : undefined;

  return (
    <div className="space-y-4 pb-16">
        <div className="surface overflow-hidden rounded-lg" onPointerLeave={() => setTip(null)}>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10 pl-4">
                  <span className="sr-only">Compare</span>
                </TableHead>
                <SortHead id="rank" sort={sort} onSort={setSort} className="w-12">
                  Rank
                </SortHead>
                <SortHead id="name" sort={sort} onSort={setSort} className="min-w-44">
                  Candidate
                </SortHead>
                <SortHead id="score" sort={sort} onSort={setSort} startDesc className="w-16">
                  Overall
                </SortHead>
                {criteria.map((c) => (
                  <SortHead
                    key={c.name}
                    id={c.name}
                    sort={sort}
                    onSort={setSort}
                    startDesc
                    compact
                    title={`${c.name}${c.must_have ? " (required)" : ""}: ${c.description}`}
                    className={cn("h-auto w-[4.25rem] min-w-[4.25rem] px-1 py-2 align-bottom transition-colors", tip?.criterion === c.name && "bg-muted")}
                  >
                    <span className="line-clamp-3 text-left text-2xs leading-tight whitespace-normal">
                      {c.name}
                      {c.must_have && <span aria-hidden>{"\u00a0"}*</span>}
                    </span>
                  </SortHead>
                ))}
                <TableHead className="pr-4 text-xs text-muted-foreground">Stage</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody
              onPointerOver={(e) => {
                const target = e.target as HTMLElement;
                const row = target.closest<HTMLElement>("tr[data-id]")?.dataset.id;
                if (row) warm(jobId, row);
                const cell = target.closest<HTMLElement>("[data-criterion]");
                if (!cell) return setTip(null);
                const box = cell.getBoundingClientRect();
                setTip({ row: cell.dataset.row!, criterion: cell.dataset.criterion!, x: box.x + box.width / 2, y: box.y });
              }}
            >
              {shown.map((r, i) => (
                <GridRow
                  key={r.id}
                  row={r}
                  index={i}
                  animated={shown.length <= ANIMATED_ROWS}
                  criteria={criteria}
                  href={`/jobs/${jobId}/candidates/${r.id}`}
                  picked={picked.includes(r.id)}
                  pickable={r.score !== null && (picked.includes(r.id) || picked.length < MAX_COMPARE)}
                  onPick={toggle}
                  onOpen={open}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ScoreLegend />
        <p className="text-xs text-muted-foreground sm:ml-auto">* Required. Tick up to {MAX_COMPARE} people to compare them.</p>
        <Button
          variant="outline"
          onClick={() =>
            downloadCsv(
              `${job.title} candidates`,
              ["Rank", "Candidate", "Score", ...criteria.map((c) => c.name), "Missing requirements", "Stage"],
              shown.map((r) => [
                r.rank,
                r.name,
                r.score === null ? null : Number(r.score.toFixed(2)),
                ...criteria.map((c) => r.byCriterion.get(c.name)?.score ?? null),
                r.gaps.join("; "),
                STAGE_LABEL[r.stage],
              ]),
            )
          }
        >
          <Download data-icon="inline-start" />
          Export CSV
        </Button>
      </div>

      {hovered && tip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 w-72 rounded-md bg-foreground px-3 py-2 text-xs text-background shadow-lg"
          style={{ left: Math.min(Math.max(tip.x, 156), window.innerWidth - 156), top: tip.y - 8, transform: "translate(-50%, -100%)" }}
        >
          <span className="text-sm font-semibold tabular-nums">{hoveredEval ? formatScore(hoveredEval.score) : "Not scored"}</span> {tip.criterion}
          <span className="block opacity-75">{hovered.name}</span>
          {hoveredEval && <span className="mt-1 line-clamp-4 block">{hoveredEval.rationale}</span>}
        </div>
      )}

      <AnimatePresence>
        {picked.length > 0 && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="fixed inset-x-0 bottom-20 z-30 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-3 rounded-xl border bg-popover p-2 pl-4 shadow-xl md:bottom-6"
          >
            <div className="flex -space-x-2">
              <AnimatePresence initial={false}>
                {picked.map((id) => (
                  <motion.span key={id} layout initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: "spring", stiffness: 500, damping: 28 }}>
                    <Avatar label={label(id)} className="ring-2 ring-popover" />
                  </motion.span>
                ))}
              </AnimatePresence>
            </div>
            <span className="text-sm" aria-live="polite">
              {picked.length === 1 ? "Pick one more to compare" : plural(picked.length, "candidate")}
            </span>
            {picked.length > 1 && (
              <Link href={`/jobs/${jobId}/compare?ids=${picked.join(",")}`} transitionTypes={FORWARD} className={buttonVariants()}>
                <GitCompareArrows data-icon="inline-start" />
                Compare
              </Link>
            )}
            <Button variant="ghost" size="icon" onClick={() => setPicked([])} aria-label="Clear selection">
              <X />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const GridRow = memo(function GridRow({
  row: r,
  index,
  animated,
  criteria,
  href,
  picked,
  pickable,
  onPick,
  onOpen,
}: {
  row: Row;
  index: number;
  animated: boolean;
  criteria: { name: string; must_have: boolean }[];
  href: string;
  picked: boolean;
  pickable: boolean;
  onPick: (id: string) => void;
  onOpen: (id: string, criterion?: string) => void;
}) {
  return (
    <motion.tr
      data-id={r.id}
      layout={animated ? "position" : false}
      transition={{ type: "spring", stiffness: 420, damping: 40 }}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest("a, button, [role=checkbox]")) return;
        onOpen(r.id, target.closest<HTMLElement>("[data-criterion]")?.dataset.criterion);
      }}
      className={cn("group cursor-pointer border-b transition-colors last:border-b-0 hover:bg-muted/50", picked && "bg-accent/60")}
    >
      <TableCell className="py-1 pl-4">
        <Checkbox checked={picked} disabled={!pickable} onCheckedChange={() => onPick(r.id)} aria-label={`Select ${r.name} to compare`} />
      </TableCell>
      <TableCell className="py-1 text-muted-foreground tabular-nums">{r.rank}</TableCell>
      <TableCell className="py-1">
        <Link href={href} transitionTypes={FORWARD} className="flex items-center gap-2.5 font-medium transition-colors group-hover:text-primary">
          <Morph name={`who-${r.id}`}>
            <Avatar label={r.name} className="size-7 text-2xs" />
          </Morph>
          {r.name}
          {r.hidden && <ShieldAlert className="size-3.5 text-warning" aria-label="Hidden text was removed from this resume" />}
          <ArrowRight className="size-3.5 -translate-x-1 opacity-0 transition-[opacity,transform] group-hover:translate-x-0 group-hover:opacity-100" aria-hidden />
        </Link>
      </TableCell>
      <TableCell className="py-1">
        {r.score === null ? (
          <span className="text-xs text-muted-foreground">None</span>
        ) : (
          <Morph name={`score-${r.id}`}>
            <ScoreRing value={r.score} size={34} />
          </Morph>
        )}
      </TableCell>
      {criteria.map((c, col) => {
        const score = r.byCriterion.get(c.name)?.score;
        const step = score === undefined ? null : scoreStep(score);
        return (
          <TableCell key={c.name} data-criterion={c.name} data-row={r.id} className="p-px">
            <span
              className={cn(
                "cell-in flex h-9 items-center justify-center rounded-sm text-xs tabular-nums transition-transform hover:scale-105",
                step === 0 && "border border-dashed text-muted-foreground",
                step === null && "text-muted-foreground",
              )}
              style={{
                animationDelay: `${Math.min((index + col) * 18, 500)}ms`,
                ...(step ? { backgroundColor: `var(--score-${step})`, color: `var(--score-ink-${step})` } : {}),
              }}
            >
              {score === undefined ? "" : score === 0 ? "0" : formatScore(score)}
            </span>
          </TableCell>
        );
      })}
      <TableCell className="py-1 pr-4 pl-3">
        <StageBadge stage={r.stage} />
      </TableCell>
    </motion.tr>
  );
});
