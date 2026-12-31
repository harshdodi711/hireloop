import type { AuditItem } from "./api/client";

export type ActivityTone = "ai" | "person" | "warning" | "problem" | "system";

export interface ActivityLine {
  text: string;
  tone: ActivityTone;
  /** Where the line leads, if it is about one candidate or one job. */
  href?: string;
}

type Item = Pick<AuditItem, "actor" | "action" | "target" | "who" | "job_id" | "detail">;

const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
const people = (n: number) => `${n} candidate${n === 1 ? "" : "s"}`;

/** One plain sentence per audit row. Unknown actions are shown as they are, never hidden. */
export function describeActivity(item: Item): ActivityLine {
  const d = item.detail;
  const who = item.who ?? "a candidate";
  const candidateId = item.target.startsWith("candidate:") ? item.target.slice("candidate:".length) : null;
  const job = item.job_id ? `/jobs/${item.job_id}` : undefined;
  const person = job && candidateId ? `${job}/candidates/${candidateId}` : job;

  switch (item.action) {
    case "rubric_drafted":
      return { text: `Drafted ${num(d.criteria)} criteria from the job description`, tone: "ai", href: job };
    case "rubric_approved":
      return { text: "You approved the criteria", tone: "person", href: job };
    case "rubric_rejected":
      return { text: "You rejected the criteria and asked for a new draft", tone: "person", href: job };
    case "screened": {
      const again = num(d.critic_attempts) - 1;
      return { text: `Scored ${who}${again > 0 ? `, after the quote check sent it back ${again === 1 ? "once" : `${again} times`}` : ""}`, tone: "ai", href: person };
    }
    case "needs_review":
      return { text: `Could not score ${who} reliably: ${String(d.reason ?? "scores could not be verified")}`, tone: "warning", href: person };
    case "interview_link_created":
      return { text: `You made an interview link for ${who}`, tone: "person", href: person && `${person}?view=interview` };
    case "interview_started":
      return { text: `${item.who ?? "A candidate"} started their interview`, tone: "system", href: person && `${person}?view=interview` };
    case "interview_finished":
      return { text: `${item.who ?? "A candidate"} finished their interview, ${num(d.answered)} of ${num(d.questions)} questions answered`, tone: "system", href: person && `${person}?view=interview` };
    case "interview_scored":
      return { text: `Wrote the interview report for ${who}`, tone: "ai", href: person && `${person}?view=interview` };
    case "round_started":
      return {
        text: num(d.new) > 0 ? `You started scoring ${num(d.new)} late applicant${num(d.new) === 1 ? "" : "s"}` : "You reopened the shortlist",
        tone: "person",
        href: job,
      };
    case "candidate_deleted":
      return { text: "You deleted a candidate and everything about them", tone: "person", href: job };
    case "job_deleted":
      return { text: `You deleted the job ${String(d.title ?? "")}`.trim(), tone: "person" };
    case "ranked":
      return { text: `Ranked ${people(num(d.candidates))}`, tone: "ai", href: job };
    case "shortlist_decided":
      return { text: num(d.chosen) > 0 ? `You shortlisted ${people(num(d.chosen))}` : "You rejected the shortlist", tone: "person", href: job };
    case "interview_prepared":
      return { text: `Wrote ${num(d.questions)} interview questions for ${who}`, tone: "ai", href: person };
    case "interview_ready":
      return { text: `Finished interview questions for ${people(num(d.candidates))}`, tone: "ai", href: job };
    case "drafted":
      return { text: `Drafted ${num(d.drafts)} sets of interview questions`, tone: "ai", href: job };
    default: {
      if (item.actor === "agent:tool" && d.ok === false) {
        return { text: `Tool ${item.action} failed: ${String(d.error ?? "no reason given")}`, tone: "problem", href: person };
      }
      const words = item.action.replaceAll("_", " ");
      const text = words.charAt(0).toUpperCase() + words.slice(1);
      return { text: item.who ? `${text}: ${item.who}` : text, tone: item.actor === "user" ? "person" : "system", href: person };
    }
  }
}

/** "Today", "Yesterday" or the date, for grouping a log by day. */
export function dayLabel(iso: string, now = new Date()): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const at = new Date(iso);
  const ago = Math.round((day(now) - day(at)) / 86_400_000);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  return at.toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long", year: at.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
