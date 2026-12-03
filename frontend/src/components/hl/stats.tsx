import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A row of key numbers, each in its own raised card with an icon. */
export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]", className)}>{children}</dl>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
  icon: Icon,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "warning";
  icon?: LucideIcon;
}) {
  return (
    <div className="surface rounded-xl px-4 py-3.5">
      <div className="flex items-center justify-between">
        <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
        {Icon && (
          <span className={cn("flex size-7 items-center justify-center rounded-md bg-ai-soft text-ai", tone === "warning" && "bg-warning-soft text-warning")}>
            <Icon className="size-3.5" aria-hidden />
          </span>
        )}
      </div>
      <dd className={cn("num mt-2 text-2xl font-semibold leading-none", tone === "warning" && "text-warning")}>{value}</dd>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
