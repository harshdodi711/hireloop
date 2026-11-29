import { cn } from "@/lib/utils";
import type { CandidateStage, JobStatus } from "@/lib/api/client";

type Tone = "neutral" | "ai" | "warning" | "success" | "danger";

const TONE: Record<Tone, { chip: string; dot: string }> = {
  neutral: { chip: "bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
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
  draft: { label: "Draft", tone: "neutral" },
  running: { label: "Running", tone: "ai", pulse: true },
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

const STAGE: Record<CandidateStage, { label: string; tone: Tone }> = {
  new: { label: "New", tone: "neutral" },
  screening: { label: "Scored", tone: "ai" },
  needs_review: { label: "Needs review", tone: "warning" },
  shortlisted: { label: "Shortlisted", tone: "success" },
  interview: { label: "Interview", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
};

export function StageBadge({ stage }: { stage: CandidateStage }) {
  const s = STAGE[stage];
  return <Chip tone={s.tone}>{s.label}</Chip>;
}
