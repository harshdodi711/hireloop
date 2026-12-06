"use client";

import { Gauge } from "lucide-react";

import { useQuota } from "@/lib/api/hooks";
import { formatTokens } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * AI use today. Free-tier providers (Gemini) have no balance API, so the app counts the tokens it
 * spent itself and, when a daily budget is set, shows how much of it is gone.
 */
export function UsageMeter() {
  const { data } = useQuota();
  if (!data || data.calls_today === 0) return null;

  const { tokens_today: used, daily_budget: budget } = data;
  const ratio = budget ? used / budget : 0;
  const tight = ratio >= 0.9;
  const lines = [
    `${used.toLocaleString()} tokens used today across ${data.calls_today} AI calls`,
    budget ? `Daily budget ${budget.toLocaleString()} tokens` : "No daily budget set",
  ];

  return (
    <div
      title={lines.join("\n")}
      className={cn(
        "hidden items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1 text-xs sm:flex",
        tight ? "border-warning text-warning" : "text-muted-foreground",
      )}
    >
      <Gauge className="size-3.5" aria-hidden />
      <span className="num">
        {formatTokens(used)}
        {budget ? ` / ${formatTokens(budget)}` : ""} tokens today
      </span>
    </div>
  );
}
