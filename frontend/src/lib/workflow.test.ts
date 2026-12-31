import { describe, expect, it } from "vitest";

import type { Snapshot } from "./api/types";
import { deriveSteps } from "./workflow";

const base: Snapshot = {
  job_id: "j",
  status: "draft",
  phase: "idle",
  pending_kind: null,
  candidates_total: 6,
  candidates_scored: 0,
  candidates_needs_review: 0,
  candidates_new: 0,
  candidates_undecided: 0,
  round: 1,
  stages: {},
  interviews: {},
  milestones: {},
  critic_retries: 0,
  github_checked: 0,
  activity: [],
};

const states = (s: Snapshot | null) => Object.fromEntries(deriveSteps(s).map((x) => [x.id, x.state]));

describe("deriveSteps", () => {
  it("shows everything as not started before a run", () => {
    expect(Object.values(states(base)).every((s) => s === "pending")).toBe(true);
    expect(Object.values(states(null)).every((s) => s === "pending")).toBe(true);
  });

  it("marks the rubric step running, then waits for the human", () => {
    expect(states({ ...base, phase: "rubric_draft", status: "running" }).rubric).toBe("running");
    const waiting = states({
      ...base,
      phase: "rubric_approval",
      status: "waiting_approval",
      milestones: { rubric_drafted: {} },
    });
    expect(waiting.rubric).toBe("done");
    expect(waiting.rubric_approval).toBe("waiting");
    expect(waiting.screening).toBe("pending");
  });

  it("reports screening progress and critic retries", () => {
    const running = deriveSteps({
      ...base,
      phase: "screening",
      status: "running",
      candidates_scored: 4,
      critic_retries: 2,
      milestones: { rubric_drafted: {}, rubric_approved: {} },
    });
    const screening = running.find((s) => s.id === "screening")!;
    expect(screening.state).toBe("running");
    expect(screening.detail).toBe("4 of 6 scored");
    expect(screening.children?.find((c) => c.id === "critic")?.detail).toBe("2 scores sent back for another try");

    const finished = deriveSteps({
      ...base,
      phase: "shortlist_approval",
      candidates_scored: 6,
      milestones: { rubric_drafted: {}, rubric_approved: {}, ranked: {} },
    });
    const children = finished.find((s) => s.id === "screening")!.children!;
    expect(children.map((c) => c.id)).toEqual(["critic"]);
    expect(finished.find((s) => s.id === "shortlist")?.state).toBe("waiting");
  });

  it("skips the AI interview prep step when the shortlist is rejected", () => {
    const s = states({
      ...base,
      phase: "done",
      status: "done",
      milestones: {
        rubric_drafted: {},
        rubric_approved: {},
        ranked: {},
        shortlist_decided: { chosen: 0 },
      },
    });
    expect(s.shortlist).toBe("done");
    expect(s.kit).toBe("skipped");
  });

  it("completes every step once AI interviews are ready", () => {
    const s = states({
      ...base,
      phase: "done",
      status: "done",
      milestones: {
        rubric_drafted: {},
        rubric_approved: {},
        ranked: {},
        shortlist_decided: { chosen: 1 },
        interview_ready: {},
      },
    });
    expect(Object.values(s).every((v) => v === "done")).toBe(true);
  });

  it("flags the first unfinished step when the run fails", () => {
    const s = states({
      ...base,
      phase: "failed",
      status: "failed",
      milestones: { rubric_drafted: {}, rubric_approved: {} },
    });
    expect(s.rubric_approval).toBe("done");
    expect(s.screening).toBe("failed");
  });
});
