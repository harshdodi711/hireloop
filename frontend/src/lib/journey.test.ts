import { describe, expect, it } from "vitest";

import { deriveJourney, phaseFromStatus, type JourneyInput } from "./journey";
import { matchLabel } from "./labels";

const base: JourneyInput = { phase: "idle", status: "draft", total: 6, scored: 0, needsReview: 0, milestones: {} };

describe("phaseFromStatus", () => {
  it("works out where a job is before the live stream connects", () => {
    expect(phaseFromStatus("draft", null)).toBe("idle");
    expect(phaseFromStatus("waiting_approval", "rubric")).toBe("rubric_approval");
    expect(phaseFromStatus("waiting_approval", "shortlist")).toBe("shortlist_approval");
    expect(phaseFromStatus("running", null)).toBe("screening");
    expect(phaseFromStatus("done", null)).toBe("done");
    expect(phaseFromStatus("failed", null)).toBe("failed");
  });
});

describe("deriveJourney", () => {
  it("invites you to start when resumes are in and nothing has run", () => {
    const { steps, next } = deriveJourney(base);
    // Criteria come first (locked at intake), then resumes.
    expect(steps.map((s) => s.state)).toEqual(["upcoming", "done", "upcoming", "upcoming", "upcoming", "upcoming"]);
    expect(next.tone).toBe("idle");
    expect(next.title).toBe("Ready to screen 6 candidates");
    expect(next.action).toEqual({ label: "Start screening", kind: "start" });
  });

  it("tells you there is nothing to do when a job has no resumes", () => {
    const { steps, next } = deriveJourney({ ...base, total: 0 });
    expect(steps[1].state).toBe("current");
    expect(next.action).toBeUndefined();
  });

  it("says the criteria need you, and what happens if you do nothing", () => {
    const { steps, next } = deriveJourney({
      ...base,
      phase: "rubric_approval",
      status: "waiting_approval",
      milestones: { rubric_drafted: {} },
    });
    expect(steps[0].state).toBe("waiting");
    expect(next.tone).toBe("you");
    expect(next.body).toMatch(/nobody is scored until you do/i);
    expect(next.action?.kind).toBe("criteria");
  });

  it("shows scoring progress and does not ask anything of you", () => {
    const { steps, next } = deriveJourney({
      ...base,
      phase: "screening",
      status: "running",
      scored: 4,
      needsReview: 1,
      milestones: { rubric_drafted: {}, rubric_approved: {} },
    });
    expect(steps.map((s) => s.state).slice(0, 3)).toEqual(["done", "done", "current"]);
    expect(next.tone).toBe("working");
    expect(next.title).toBe("Scoring candidates: 4 of 6 done");
    expect(next.body).toMatch(/1 candidate could not be scored reliably/);
    expect(next.action).toBeUndefined();
  });

  it("marks the shortlist as needing you, then writes interview questions", () => {
    const shortlist = deriveJourney({ ...base, phase: "shortlist_approval", scored: 6, milestones: { rubric_approved: {}, ranked: {} } });
    expect(shortlist.steps[3].state).toBe("waiting");
    expect(shortlist.next.title).toBe("Choose who to interview");
    expect(shortlist.next.action?.kind).toBe("shortlist");

    const prepping = deriveJourney({
      ...base,
      phase: "interview_kit",
      scored: 6,
      milestones: { rubric_approved: {}, ranked: {}, shortlist_decided: { chosen: 2 } },
    });
    expect(prepping.steps[4].state).toBe("current");
    expect(prepping.next.title).toMatch(/writing interview questions/i);
  });

  it("explains a rejected shortlist and skips what never happened", () => {
    const { steps, next } = deriveJourney({
      ...base,
      phase: "done",
      status: "done",
      scored: 6,
      milestones: { rubric_approved: {}, ranked: {}, shortlist_decided: { chosen: 0 } },
    });
    // Only the interview questions were never written.
    expect(steps.map((s) => s.state)).toEqual(["done", "done", "done", "done", "skipped", "done"]);
    expect(next.title).toMatch(/rejected the shortlist/i);
  });

  it("says who is ready to interview when a run completes", () => {
    const { steps, next } = deriveJourney({
      ...base,
      phase: "done",
      status: "done",
      scored: 6,
      milestones: {
        rubric_approved: {},
        ranked: {},
        shortlist_decided: { chosen: 2 },
        interview_ready: {},
      },
    });
    expect(steps.every((s) => s.state === "done")).toBe(true);
    expect(next.title).toBe("Ready to interview");
    expect(next.body).toMatch(/ready for 2 candidates/);
    expect(next.body).toMatch(/written interview with the AI/);
    expect(next.action?.kind).toBe("interviews");
  });

  it("offers a retry when the run failed, and says nothing is lost", () => {
    const { steps, next } = deriveJourney({ ...base, phase: "failed", status: "failed", milestones: { rubric_approved: {} } });
    expect(steps.some((s) => s.state === "failed")).toBe(true);
    expect(next.action?.kind).toBe("retry");
    expect(next.body).toMatch(/nothing already scored or decided is lost/i);
  });
});

describe("matchLabel", () => {
  it("turns a 0 to 5 score into a word", () => {
    expect(matchLabel(5).label).toBe("Strong match");
    expect(matchLabel(4).label).toBe("Strong match");
    expect(matchLabel(3.5).label).toBe("Good match");
    expect(matchLabel(2).label).toBe("Partial match");
    expect(matchLabel(1.9).label).toBe("Weak match");
    expect(matchLabel(0).label).toBe("Weak match");
  });
});
