import { cn } from "@/lib/utils";

/** The mark is a loop with a gap: work that returns to a person for a decision. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 24 24" className="size-6 text-primary" fill="none" aria-hidden>
        <path
          d="M12 4.5a7.5 7.5 0 1 0 7.2 9.6"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="18.5" cy="6.5" r="2.4" fill="currentColor" />
      </svg>
      HireLoop
    </span>
  );
}
