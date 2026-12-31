"use client";

import { Check, Copy, MessagesSquare, Printer } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

import { AiLabel } from "@/components/hl/actor-labels";
import { Avatar } from "@/components/hl/avatar";
import { Chip } from "@/components/hl/status-badge";
import { FORWARD } from "@/components/hl/motion";
import { EmptyState } from "@/components/hl/page";
import { ScoreRing } from "@/components/hl/score-ring";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { InterviewKit, InterviewStatus } from "@/lib/api/client";
import { useInterviews } from "@/lib/api/hooks";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

export const kitText = (kit: Pick<InterviewKit, "label" | "job_title" | "questions">) =>
  [`${kit.label}, ${kit.job_title}`, ...kit.questions.map((q, i) => `${i + 1}. ${q.question}\n   Checks ${q.criterion}: ${q.why}`)].join("\n\n");

const STATE: Record<InterviewStatus | "none", { label: string; tone: "neutral" | "ai" | "primary" | "success"; action: string }> = {
  none: { label: "Not invited", tone: "neutral", action: "Invite to AI interview" },
  ready: { label: "Invited", tone: "primary", action: "Get their link" },
  in_progress: { label: "In progress", tone: "ai", action: "Follow along" },
  finished: { label: "Finished", tone: "success", action: "See the report" },
};

/** People with prepared questions on the left, the selected person's script on the right. */
export function InterviewKits({ jobId }: { jobId?: string }) {
  const kits = useInterviews();
  const [picked, setPicked] = useState<string | null>(null);

  if (kits.error) return <EmptyState title="Could not load interviews" description={kits.error.message} />;
  if (!kits.data) return <Skeleton className="h-96 w-full" />;
  const list = jobId ? kits.data.filter((k) => k.job_id === jobId) : kits.data;
  if (list.length === 0)
    return (
      <EmptyState
        icon={<MessagesSquare />}
        title="No interviews prepared yet"
        description="Approve a shortlist and the AI writes five questions for each person, aimed at what their resume left open."
        action={
          !jobId && (
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              See what is waiting for you
            </Link>
          )
        }
      />
    );

  const groups = [...Map.groupBy(list, (k) => k.job_id).values()];
  const kit = list.find((k) => k.candidate_id === picked) ?? list[0];

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[21rem_minmax(0,1fr)]">
      <div className="space-y-5 lg:sticky lg:top-6" data-print="hide">
        {groups.map((group) => (
          <section key={group[0].job_id}>
            {!jobId && <h2 className="overline-label mb-1.5 px-1">{group[0].job_title}</h2>}
            <ul className="surface overflow-hidden rounded-lg p-1">
              {group.map((k) => {
                const on = k.candidate_id === kit.candidate_id;
                return (
                  <li key={k.candidate_id} className="relative">
                    {on && <motion.span layoutId="kit-active" className="absolute inset-0 rounded-md bg-accent" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                    <button
                      type="button"
                      onClick={() => setPicked(k.candidate_id)}
                      aria-current={on ? "true" : undefined}
                      className="relative flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Avatar label={k.label} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{k.label}</span>
                        <span className="block text-xs text-muted-foreground">
                          {k.rank ? `Ranked #${k.rank}` : "Not ranked"}, {timeAgo(k.created_at)}
                        </span>
                      </span>
                      <Chip tone={STATE[k.status ?? "none"].tone}>{k.interview_score !== null ? `Scored ${k.interview_score.toFixed(1)}` : STATE[k.status ?? "none"].label}</Chip>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={kit.candidate_id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.18 }}>
          <Script kit={kit} />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Script({ kit }: { kit: InterviewKit }) {
  return (
    <article className="surface rounded-lg">
      <header className="flex flex-wrap items-center gap-4 border-b px-6 py-5">
        {kit.score !== null && <ScoreRing value={kit.score} size={52} />}
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-xl font-semibold tracking-tight">{kit.label}</h2>
          <p className="text-sm text-muted-foreground">{kit.job_title}</p>
        </div>
        <div className="flex gap-2" data-print="hide">
          <CopyButton text={kitText(kit)} />
          <Button variant="outline" onClick={() => window.print()}>
            <Printer data-icon="inline-start" />
            Print
          </Button>
          <Link href={`/jobs/${kit.job_id}/candidates/${kit.candidate_id}?view=interview`} transitionTypes={FORWARD} className={buttonVariants()}>
            {STATE[kit.status ?? "none"].action}
          </Link>
        </div>
      </header>
      <Questions questions={kit.questions} className="px-6 py-6" />
    </article>
  );
}

export function Questions({ questions, className }: { questions: InterviewKit["questions"]; className?: string }) {
  return (
    <div className={className}>
      <p className="mb-5 flex items-center gap-2 text-xs text-muted-foreground">
        <AiLabel>Written by AI</AiLabel>
        From this person&apos;s scores and resume. Change the wording as you like.
      </p>
      <ol className="space-y-6">
        {questions.map((q, i) => (
          <motion.li
            key={i}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-[1.75rem_1fr] gap-x-2"
          >
            <span className="font-heading text-lg leading-snug text-muted-foreground tabular-nums">{i + 1}</span>
            <div>
              <p className="max-w-2xl text-base leading-snug font-medium">{q.question}</p>
              <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
                <span className="text-foreground">{q.criterion}.</span> {q.why}
              </p>
            </div>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="outline"
      className={cn(className)}
      onClick={() =>
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        })
      }
    >
      {copied ? <Check data-icon="inline-start" className="text-success" /> : <Copy data-icon="inline-start" />}
      {copied ? "Copied" : label}
    </Button>
  );
}
