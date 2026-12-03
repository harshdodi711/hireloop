"use client";

import { AnimatePresence, motion } from "motion/react";

import type { ActivityItem } from "@/lib/api/types";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useCandidateLabel } from "./candidate-names";

type Tone = "neutral" | "ai" | "human" | "warn" | "bad";

interface Line {
  text: string;
  tone: Tone;
  candidateId?: string;
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));

/** One plain-language sentence per audit row. Unknown actions are shown as-is, never hidden. */
function describe(item: ActivityItem, label: (id: string) => string): Line {
  const d = item.detail;
  const candidateId = item.target.startsWith("candidate:") ? item.target.slice("candidate:".length) : undefined;
  const who = candidateId ? label(candidateId) : "a candidate";

  switch (item.action) {
    case "rubric_drafted":
      return { text: `Drafted ${num(d.criteria)} criteria from the job description`, tone: "ai" };
    case "rubric_approved":
      return { text: "You approved the criteria", tone: "human" };
    case "rubric_rejected":
      return { text: "You rejected the criteria and asked for a redraft", tone: "human" };
    case "screened": {
      const tries = num(d.critic_attempts);
      const extras = [tries > 1 ? `critic sent it back ${tries - 1}×` : null, d.github ? "GitHub used" : null].filter(Boolean);
      return { text: `Scored ${who}${extras.length ? ` (${extras.join(", ")})` : ""}`, tone: "ai", candidateId };
    }
    case "needs_review":
      return { text: `${who} needs review: ${String(d.reason ?? "scores could not be verified")}`, tone: "warn", candidateId };
    case "ranked":
      return { text: `Ranked ${num(d.candidates)} candidates by how well they match`, tone: "ai" };
    case "shortlist_decided":
      return { text: num(d.chosen) > 0 ? `You shortlisted ${num(d.chosen)}` : "You rejected the shortlist", tone: "human" };
    case "drafted":
      return { text: `Drafted ${num(d.drafts)} interview emails and question sets`, tone: "ai" };
    case "outreach_decided":
      return { text: `You approved ${num(d.approved)} email${num(d.approved) === 1 ? "" : "s"}`, tone: "human" };
    case "sent":
      return { text: `Invitation sent to ${who}`, tone: "neutral", candidateId };
    case "send_failed":
      return { text: `Could not send to ${who}: ${String(d.error ?? "unknown error")}`, tone: "bad", candidateId };
    default:
      if (item.actor === "agent:tool") {
        const ok = d.ok !== false;
        return {
          text: `Tool ${item.action} ${ok ? "ran" : `failed: ${String(d.error ?? "")}`}`,
          tone: ok ? "neutral" : "bad",
        };
      }
      return { text: item.action.replaceAll("_", " "), tone: "neutral" };
  }
}

const DOT: Record<Tone, string> = {
  neutral: "bg-muted-foreground/50",
  ai: "bg-ai",
  human: "bg-success",
  warn: "bg-warning",
  bad: "bg-destructive",
};

const WHO: Record<Tone, string> = { neutral: "System", ai: "AI", human: "You", warn: "Needs review", bad: "Problem" };

/**
 * A plain timeline: a dot, one sentence, and who did it with when. Used as the short "Recent
 * activity" list on the overview and as the full list in the activity drawer.
 */
export function ActivityFeed({ items, onOpen }: { items: ActivityItem[]; onOpen: (id: string) => void }) {
  const label = useCandidateLabel();
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing has happened yet. Activity appears here as the AI works.</p>;
  }
  return (
    <ul className="relative" aria-live="polite">
      <AnimatePresence initial={false}>
        {items.map((item, i) => {
          const line = describe(item, label);
          const key = `${item.at}-${item.action}-${item.target}`;
          return (
            <motion.li
              key={key}
              layout="position"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="relative flex gap-3 pb-4 text-sm last:pb-0"
            >
              {i < items.length - 1 && <span className="absolute top-3 bottom-0 left-[3px] w-px bg-border" aria-hidden />}
              <span className={cn("relative mt-1.5 size-[7px] shrink-0 rounded-full", DOT[line.tone])} aria-hidden />
              <div className="min-w-0">
                {line.candidateId ? (
                  <button type="button" className="text-left leading-snug hover:underline" onClick={() => onOpen(line.candidateId as string)}>
                    {line.text}
                  </button>
                ) : (
                  <p className="leading-snug">{line.text}</p>
                )}
                <p className="mt-0.5 text-2xs text-muted-foreground">
                  {WHO[line.tone]} · {timeAgo(item.at)}
                </p>
              </div>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
