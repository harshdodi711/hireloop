import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Several numbers in one ruled strip. Deliberately not a row of identical cards. */
export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <dl className={cn("grid divide-x divide-y overflow-hidden rounded-lg border bg-card sm:divide-y-0", "grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]", className)}>
      {children}
    </dl>
  );
}

export function Stat({ label, value, hint, tone }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: "warning" }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={cn("num mt-1 text-2xl font-semibold leading-none", tone === "warning" && "text-warning")}>{value}</dd>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
