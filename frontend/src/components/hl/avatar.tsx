import { cn } from "@/lib/utils";

/** "Candidate 47" shows as 47, "Priya Shah" as PS. */
function initialsOf(label: string) {
  const num = label.match(/^Candidate\s+(\d+)/i);
  if (num) return num[1];
  return label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

export function Avatar({ label, className }: { label: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground tabular-nums",
        className,
      )}
    >
      {initialsOf(label)}
    </span>
  );
}
