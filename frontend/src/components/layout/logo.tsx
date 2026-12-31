import { cn } from "@/lib/utils";

const LOOP = "M16 10c-2.6-4.2-5-6-8-6a6 6 0 1 0 0 12c3 0 5.4-1.8 8-6Zm0 0c2.6 4.2 5 6 8 6a6 6 0 1 0 0-12c-3 0-5.4 1.8-8 6Z";

/** The mark is a loop: work that goes round and returns to a person for a decision. */
export function LoopMark({ className, running = false }: { className?: string; running?: boolean }) {
  return (
    <svg viewBox="0 0 32 20" className={cn("h-5 w-8 text-primary", className)} fill="none" aria-hidden>
      <path d={LOOP} stroke="currentColor" strokeOpacity={running ? 0.2 : 1} strokeWidth="3" strokeLinejoin="round" />
      {running && (
        <path
          d={LOOP}
          pathLength={1}
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="0.28 0.72"
          className="animate-[loop-run_1.2s_linear_infinite]"
        />
      )}
    </svg>
  );
}

export function Logo({ className, markOnly }: { className?: string; markOnly?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-heading text-[1.1rem] font-semibold tracking-tight", className)}>
      <LoopMark />
      {!markOnly && "HireLoop"}
    </span>
  );
}
