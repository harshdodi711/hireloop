import { formatScore } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Colour follows meaning: strong match is green, middling is the brand colour, weak is amber. */
function toneFor(value: number) {
  if (value >= 3.5) return "text-success";
  if (value >= 2.5) return "text-primary";
  return "text-warning";
}

/** A 0 to 5 score drawn as a ring with the number in the middle. */
export function ScoreRing({
  value,
  max = 5,
  size = 44,
  className,
}: {
  value: number;
  max?: number;
  size?: number;
  className?: string;
}) {
  const stroke = Math.max(3, Math.round(size / 11));
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value / max));
  return (
    <div
      className={cn("relative shrink-0", toneFor(value), className)}
      style={{ width: size, height: size }}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={`Match ${formatScore(value)} out of ${max}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - pct)}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <span
        className="num absolute inset-0 flex items-center justify-center font-semibold text-foreground"
        style={{ fontSize: Math.round(size * 0.32) }}
      >
        {formatScore(value)}
      </span>
    </div>
  );
}
