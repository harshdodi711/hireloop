import { describe, expect, it } from "vitest";

import { dayLabel, describeActivity } from "./activity";

const base = { actor: "agent:screen", who: "Ananya Rao", job_id: "j1", target: "candidate:c1", detail: {} };

describe("describeActivity", () => {
  it("links a candidate line to that candidate", () => {
    const line = describeActivity({ ...base, action: "screened", detail: { critic_attempts: 1 } });
    expect(line).toEqual({ text: "Scored Ananya Rao", tone: "ai", href: "/jobs/j1/candidates/c1" });
  });

  it("says when the quote check sent a score back", () => {
    expect(describeActivity({ ...base, action: "screened", detail: { critic_attempts: 2 } }).text).toContain("sent it back once");
    expect(describeActivity({ ...base, action: "screened", detail: { critic_attempts: 3 } }).text).toContain("2 times");
  });

  it("separates an approved shortlist from a rejected one", () => {
    const decided = { ...base, actor: "user", action: "shortlist_decided", target: "job:j1", who: null };
    expect(describeActivity({ ...decided, detail: { chosen: 1 } }).text).toBe("You shortlisted 1 candidate");
    expect(describeActivity({ ...decided, detail: { chosen: 0 } }).text).toBe("You rejected the shortlist");
  });

  it("explains later rounds and deletions without naming anyone", () => {
    const row = { ...base, actor: "user", target: "job:j1", who: null };
    expect(describeActivity({ ...row, action: "round_started", detail: { round: 2, new: 1 } }).text).toBe("You started scoring 1 late applicant");
    expect(describeActivity({ ...row, action: "round_started", detail: { round: 3, new: 0 } }).text).toBe("You reopened the shortlist");
    expect(describeActivity({ ...row, action: "job_deleted", job_id: null, detail: { title: "SRE" } })).toEqual({ text: "You deleted the job SRE", tone: "person" });
  });

  it("never hides an action it does not know", () => {
    expect(describeActivity({ ...base, action: "file_archived", job_id: null })).toEqual({
      text: "File archived: Ananya Rao",
      tone: "system",
      href: undefined,
    });
  });
});

it("names recent days", () => {
  const now = new Date(2026, 11, 31, 9);
  expect(dayLabel(new Date(2026, 11, 31, 0, 5).toISOString(), now)).toBe("Today");
  expect(dayLabel(new Date(2026, 11, 30, 23, 55).toISOString(), now)).toBe("Yesterday");
  expect(dayLabel(new Date(2026, 10, 3).toISOString(), now)).toContain("November");
});
