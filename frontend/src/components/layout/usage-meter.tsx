"use client";

import Link from "next/link";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useQuota } from "@/lib/api/hooks";

/** Only there when today's token budget is nearly gone, because then the AI is about to stop. */
export function UsageMeter() {
  const { data } = useQuota();
  if (!data?.daily_budget || data.tokens_today < data.daily_budget * 0.8) return null;
  const { tokens_today: used, daily_budget: budget, calls_today: calls } = data;
  const share = Math.min(1, used / budget);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href="/usage"
            className="hidden h-8 items-center gap-2 rounded-lg px-2 text-xs whitespace-nowrap text-warning outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:flex"
          />
        }
      >
        <span className="h-1.5 w-12 overflow-hidden rounded-full bg-muted" aria-hidden>
          <span className="block h-full rounded-full bg-warning" style={{ width: `${share * 100}%` }} />
        </span>
        <span className="tabular-nums">{Math.round(share * 100)}% of today&apos;s AI budget used</span>
      </TooltipTrigger>
      <TooltipContent className="block text-left">
        {used.toLocaleString("en")} of {budget.toLocaleString("en")} tokens, in {calls} AI calls today.
      </TooltipContent>
    </Tooltip>
  );
}
