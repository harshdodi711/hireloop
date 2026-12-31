import type { CandidateStage, JobStatus } from "@/lib/api/client";
import { matchLabel, STAGE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "primary" | "ai" | "warning" | "success" | "danger";

const TONE: Record<Tone, { chip: string; dot: string }> = {
  neutral: { chip: "bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
  primary: { chip: "bg-accent text-accent-foreground", dot: "bg-primary" },
  ai: { chip: "bg-ai-soft text-ai", dot: "bg-ai" },
  warning: { chip: "bg-warning-soft text-warning", dot: "bg-warning" },
  success: { chip: "bg-success-soft text-success", dot: "bg-success" },
  danger: { chip: "bg-destructive/10 text-destructive", dot: "bg-destructive" },
};

export function Chip({
  tone = "neutral",
  pulse = false,
  className,
  children,
}: {
  tone?: Tone;
  pulse?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const t = TONE[tone];
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1.5 rounded-sm px-1.5 text-2xs font-medium whitespace-nowrap",
        t.chip,
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", t.dot, pulse && "animate-pulse")} aria-hidden />
      {children}
    </span>
  );
}

const JOB: Record<JobStatus, { label: string; tone: Tone; pulse?: boolean }> = {
  draft: { label: "Not started", tone: "neutral" },
  running: { label: "AI working", tone: "ai", pulse: true },
  waiting_approval: { label: "Needs you", tone: "warning" },
  done: { label: "Done", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const s = JOB[status];
  return (
    <Chip tone={s.tone} pulse={s.pulse}>
      {s.label}
    </Chip>
  );
}

const STAGE_TONE: Record<CandidateStage, Tone> = {
  new: "neutral",
  screening: "primary",
  needs_review: "warning",
  shortlisted: "success",
  interview: "success",
  rejected: "danger",
};

export function StageBadge({ stage }: { stage: CandidateStage }) {
  return <Chip tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</Chip>;
}

/** "Strong match" and friends: the score as a word. */
export function MatchChip({ score }: { score: number }) {
  const m = matchLabel(score);
  return <Chip tone={m.tone}>{m.label}</Chip>;
}
