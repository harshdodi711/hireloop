import { cn } from "@/lib/utils";

const TONES = ["bg-ai-soft text-ai", "bg-success-soft text-success", "bg-warning-soft text-warning", "bg-muted text-muted-foreground"];

/** "Candidate 47" shows as 47, "Priya Shah" as PS. The colour is stable for the same label. */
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
  let hash = 0;
  for (const ch of label) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden
      className={cn(
        "num flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        TONES[hash % TONES.length],
        className,
      )}
    >
      {initialsOf(label)}
    </span>
  );
}
