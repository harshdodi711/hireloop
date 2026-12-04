import { useId } from "react";

import { cn } from "@/lib/utils";

/** The mark is a loop: work that goes round and returns to a person for a decision. */
export function Logo({
  className,
  markOnly,
}: {
  className?: string;
  markOnly?: boolean;
}) {
  const id = useId();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-[1.05rem] font-semibold tracking-tight",
        className,
      )}
    >
      <svg viewBox="0 0 32 20" className="h-5 w-8" fill="none" aria-hidden>
        <defs>
          <linearGradient
            id={id}
            x1="0"
            y1="0"
            x2="32"
            y2="20"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="oklch(0.62 0.2 300)" />
            <stop offset="1" stopColor="oklch(0.48 0.23 275)" />
          </linearGradient>
        </defs>
        <path
          d="M16 10c-2.6-4.2-5-6-8-6a6 6 0 1 0 0 12c3 0 5.4-1.8 8-6Zm0 0c2.6 4.2 5 6 8 6a6 6 0 1 0 0-12c-3 0-5.4 1.8-8 6Z"
          stroke={`url(#${id})`}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      </svg>
      {!markOnly && "HireLoop"}
    </span>
  );
}
