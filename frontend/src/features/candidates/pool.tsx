"use client";

import { Download, FileText, ShieldAlert, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";

import { Avatar } from "@/components/hl/avatar";
import { Picker, SearchBox, SortHead, type Sort } from "@/components/hl/controls";
import { FORWARD, Morph } from "@/components/hl/motion";
import { EmptyState } from "@/components/hl/page";
import { ScoreRing } from "@/components/hl/score-ring";
import { StageBadge } from "@/components/hl/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ResumeDialog } from "@/features/job/resume-file";
import type { CandidateStage, PoolCandidate } from "@/lib/api/client";
import { useJobs, usePool, useWarm } from "@/lib/api/hooks";
import { downloadCsv } from "@/lib/csv";
import { plural } from "@/lib/format";
import { STAGE_LABEL } from "@/lib/labels";

type Key = "label" | "job" | "score";

const COMPARE: Record<Key, (a: PoolCandidate, b: PoolCandidate) => number> = {
  label: (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }),
  job: (a, b) => a.job_title.localeCompare(b.job_title) || (a.rank ?? 1e9) - (b.rank ?? 1e9),
  score: (a, b) => (a.score ?? -1) - (b.score ?? -1),
};

const PAGE = 50;

/** Everyone in every job, to search and filter across roles. */
export function CandidatePool() {
  const router = useRouter();
  const warm = useWarm();
  const pool = usePool();
  const jobs = useJobs().data ?? [];
  const [query, setQuery] = useState("");
  const [job, setJob] = useState("");
  const [stage, setStage] = useState("");
  const [reading, setReading] = useState<PoolCandidate | null>(null);
  const [meetsAll, setMeetsAll] = useState(false);
  const [sort, setSort] = useState<Sort<Key>>({ key: "score", desc: true });
  const [limit, setLimit] = useState(PAGE);
  const search = useDeferredValue(query.trim().toLowerCase());

  const rows = useMemo(
    () =>
      (pool.data ?? [])
        .filter(
          (c) =>
            (!job || c.job_id === job) &&
            (!stage || c.stage === stage) &&
            (!meetsAll || (c.score !== null && c.must_have_gaps.length === 0)) &&
            // Strengths are searchable, so "kafka" finds the people who are strong at it.
            (!search || [c.label, c.job_title, ...c.strengths].join(" ").toLowerCase().includes(search)),
        )
        .sort((a, b) => COMPARE[sort.key](a, b) * (sort.desc ? -1 : 1) || a.label.localeCompare(b.label)),
    [pool.data, job, stage, meetsAll, search, sort],
  );

  if (pool.error) return <EmptyState icon={<Users />} title="Could not load candidates" description={pool.error.message} />;
  if (!pool.data) return <Skeleton className="h-96 w-full" />;
  if (pool.data.length === 0)
    return <EmptyState icon={<Users />} title="No candidates yet" description="Upload resumes to a job and everyone appears here." />;

  const stages = [...new Set(pool.data.map((c) => c.stage))];
  const filtered = !!(query || job || stage || meetsAll);
  const clear = () => {
    setQuery("");
    setJob("");
    setStage("");
    setMeetsAll(false);
  };
  const exportCsv = () =>
    downloadCsv(
      "candidates",
      ["Candidate", "Job", "Score", "Rank", "Stage", "Missing requirements", "Strengths"],
      rows.map((c) => [c.label, c.job_title, c.score === null ? null : Number(c.score.toFixed(2)), c.rank, STAGE_LABEL[c.stage], c.must_have_gaps.join("; "), c.strengths.join("; ")]),
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchBox value={query} onChange={setQuery} placeholder="Search names, jobs or strengths" className="w-full sm:w-72" />
        <Picker label="Job" value={job} onChange={setJob}>
          <option value="">All jobs</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </Picker>
        <Picker label="Stage" value={stage} onChange={setStage}>
          <option value="">Any stage</option>
          {stages.map((s: CandidateStage) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s]}
            </option>
          ))}
        </Picker>
        <label className="flex h-8 cursor-pointer items-center gap-2 rounded-lg px-1 text-sm">
          <input type="checkbox" checked={meetsAll} onChange={(e) => setMeetsAll(e.target.checked)} className="size-4 accent-primary" />
          Meets every requirement
        </label>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
        {filtered ? `${rows.length} of ${plural(pool.data.length, "candidate")}` : plural(rows.length, "candidate")}
        {filtered && (
          <button type="button" onClick={clear} className="ml-3 font-medium text-primary hover:underline">
            Clear filters
          </button>
        )}
        </p>
        <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
          <Download data-icon="inline-start" />
          Export CSV
        </Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<Users />} title="Nobody matches these filters" description="Clear a filter to see more people." />
      ) : (
        <div className="surface overflow-hidden rounded-lg">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <SortHead id="label" sort={sort} onSort={setSort} className="pl-5">
                  Candidate
                </SortHead>
                <SortHead id="score" sort={sort} onSort={setSort} startDesc>
                  Score
                </SortHead>
                <SortHead id="job" sort={sort} onSort={setSort}>
                  Job
                </SortHead>
                <TableHead className="text-xs text-muted-foreground">Strongest on</TableHead>
                <TableHead className="text-xs text-muted-foreground">Missing</TableHead>
                <TableHead className="text-xs text-muted-foreground">Stage</TableHead>
                <TableHead className="pr-5">
                  <span className="sr-only">Resume</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, limit).map((c) => {
                const href = `/jobs/${c.job_id}/candidates/${c.id}`;
                return (
                  <TableRow
                    key={c.id}
                    className="group cursor-pointer"
                    onPointerEnter={() => warm(c.job_id, c.id)}
                    onFocus={() => warm(c.job_id, c.id)}
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest("a, button")) router.push(href, { transitionTypes: FORWARD });
                    }}
                  >
                    <TableCell className="py-2.5 pl-5">
                      <Link href={href} transitionTypes={FORWARD} className="flex items-center gap-3 font-medium transition-colors group-hover:text-primary">
                        <Morph name={`who-${c.id}`}>
                          <Avatar label={c.label} />
                        </Morph>
                        {c.label}
                        {c.flags.includes("hidden_text_removed") && <ShieldAlert className="size-3.5 text-warning" aria-label="Hidden text was removed from this resume" />}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {c.score === null ? (
                        <span className="text-xs text-muted-foreground">Not scored</span>
                      ) : (
                        <Morph name={`score-${c.id}`}>
                          <ScoreRing value={c.score} size={36} />
                        </Morph>
                      )}
                    </TableCell>
                    <TableCell className="max-w-48 truncate text-muted-foreground">{c.job_title}</TableCell>
                    <TableCell className="max-w-44 truncate text-muted-foreground" title={c.strengths.join(", ")}>
                      {c.strengths.slice(0, 2).join(", ")}
                    </TableCell>
                    <TableCell className="max-w-40 truncate" title={c.must_have_gaps.join(", ")}>
                      {c.score === null ? "" : c.must_have_gaps.length === 0 ? <span className="text-muted-foreground">None</span> : <span className="text-warning">{c.must_have_gaps.join(", ")}</span>}
                    </TableCell>
                    <TableCell>
                      <StageBadge stage={c.stage} />
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <Button variant="outline" size="sm" onClick={() => setReading(c)} aria-label={`Open the resume of ${c.label}`}>
                        <FileText data-icon="inline-start" />
                        Resume
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <ResumeDialog
        resume={
          reading && {
            jobId: reading.job_id,
            candidateId: reading.id,
            label: reading.label,
            // Until the job is known, treat its names as hidden: asking once too often is the safe mistake.
            hidden: jobs.find((j) => j.id === reading.job_id)?.blind_names ?? true,
          }
        }
        onClose={() => setReading(null)}
      />
      {rows.length > limit && (
        <div className="text-center">
          <Button variant="outline" onClick={() => setLimit((n) => n + PAGE)}>
            Show {Math.min(PAGE, rows.length - limit)} more
          </Button>
        </div>
      )}
    </div>
  );
}
