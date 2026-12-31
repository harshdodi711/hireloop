import type { FieldLane } from "@/components/hl/score-field";
import type { JobSummary, PoolCandidate } from "@/lib/api/client";
import { plural } from "@/lib/format";

const CHOSEN = new Set(["shortlisted", "interview"]);

export const isChosen = (stage: string) => CHOSEN.has(stage);

/** One lane per job that has scores, in the order the jobs are listed. */
export function fieldLanes(jobs: JobSummary[], pool: PoolCandidate[], limit = 6): FieldLane[] {
  const byJob = Map.groupBy(pool, (c) => c.job_id);
  return jobs
    .map((job) => {
      const people = byJob.get(job.id) ?? [];
      const chosen = people.filter((c) => isChosen(c.stage)).length;
      return {
        id: job.id,
        label: job.title,
        href: `/jobs/${job.id}`,
        note: `${plural(people.length, "candidate")}${chosen ? `, ${chosen} shortlisted` : ""}`,
        points: people
          .filter((c) => c.score !== null)
          .map((c) => ({
            id: c.id,
            label: c.label,
            score: c.score as number,
            rank: c.rank,
            href: `/jobs/${job.id}/candidates/${c.id}`,
            chosen: isChosen(c.stage),
            gaps: c.must_have_gaps,
          })),
      };
    })
    .filter((lane) => lane.points.length > 0)
    .slice(0, limit);
}
