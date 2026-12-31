"use client";

import { CoverageBars, FunnelFlow, Panel } from "@/components/hl/charts";
import { Rise } from "@/components/hl/motion";
import { EmptyState, Page } from "@/components/hl/page";
import { ScoreLegend } from "@/components/hl/score-bar";
import { FieldLegend, ScoreField } from "@/components/hl/score-field";
import { Skeleton } from "@/components/ui/skeleton";
import { isChosen } from "@/features/home/field-lanes";
import { useRanking } from "@/lib/api/hooks";
import { STEP_LABEL, scoreStep } from "@/lib/labels";

import { useCandidateLabel } from "./candidate-names";
import { useWorkspace } from "./workspace";

/** One job in charts: how many got how far, where they stand, and what the pool lacks. */
export function JobInsights() {
  const { jobId, candidates, scored, stageOf } = useWorkspace();
  const label = useCandidateLabel();
  const ranking = useRanking(jobId);

  if (candidates.length === 0) {
    return (
      <Page>
        <EmptyState title="Nothing to chart yet" description="Charts appear here once resumes are added and scored." />
      </Page>
    );
  }
  if (!ranking.data) {
    return <Page>{ranking.error ? <EmptyState title="No scores yet" description={ranking.error.message} /> : <Skeleton className="h-96 w-full" />}</Page>;
  }

  const rows = ranking.data.ranking;
  const chosen = candidates.filter((c) => isChosen(stageOf(c))).length;
  const ready = candidates.filter((c) => stageOf(c) === "interview").length;
  const criteria = [...ranking.data.criteria]
    .sort((a, b) => Number(b.must_have) - Number(a.must_have) || b.weight - a.weight)
    .map((c) => ({
      name: c.name,
      required: c.must_have,
      scores: rows.flatMap((r) => r.evaluations.filter((e) => e.criterion === c.name).map((e) => e.score)),
    }));
  const steps = [
    { label: "Resumes", value: candidates.length, hint: "resumes read" },
    { label: "Scored", value: scored, hint: "scored with quotes" },
    { label: "Meet every requirement", value: rows.filter((r) => r.must_have_gaps.length === 0).length, hint: "score 2 or more on every required criterion" },
    { label: "Shortlisted", value: chosen, hint: "chosen by you" },
    { label: "Interview ready", value: ready, hint: "with questions prepared" },
  ];

  return (
    <Page className="space-y-6">
      <Rise>
        <Panel title="From resume to interview" note="The band pinches where people drop out." table={{ head: ["Step", "Candidates"], rows: steps.map((s) => [s.label, s.value]) }}>
          <FunnelFlow steps={steps} />
        </Panel>
      </Rise>

      {rows.length > 0 && (
        <>
          <Rise i={1}>
            <Panel
              title="Where everyone stands"
              note="One dot per candidate, at their overall score out of 5."
              table={{ head: ["Candidate", "Score", "Rank"], rows: rows.map((r) => [label(r.candidate_id), r.score.toFixed(1), r.rank]) }}
            >
              <ScoreField
                lanes={[
                  {
                    id: jobId,
                    label: "",
                    points: rows.map((r) => ({
                      id: r.candidate_id,
                      label: label(r.candidate_id),
                      score: r.score,
                      rank: r.rank,
                      href: `/jobs/${jobId}/candidates/${r.candidate_id}`,
                      chosen: isChosen(r.stage),
                      gaps: r.must_have_gaps,
                    })),
                  },
                ]}
                radius={8}
              />
              <FieldLegend className="mt-4" />
            </Panel>
          </Rise>

          <Rise i={2}>
            <Panel
              title="What this pool is strong at"
              note="Every candidate's score on each criterion, strongest on the left."
              table={{
                head: ["Criterion", ...[5, 4, 3, 2, 1, 0].map((s) => STEP_LABEL[s])],
                rows: criteria.map((c) => [c.name, ...[5, 4, 3, 2, 1, 0].map((s) => c.scores.filter((x) => scoreStep(x) === s).length)]),
              }}
            >
              <CoverageBars rows={criteria} />
              <ScoreLegend className="mt-5" />
            </Panel>
          </Rise>
        </>
      )}
    </Page>
  );
}
