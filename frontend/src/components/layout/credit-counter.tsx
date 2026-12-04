"use client";

import { Coins } from "lucide-react";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useCredits } from "@/lib/api/hooks";
import { formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Always-visible AI credit balance. The intake copilot and resume screening spend it. */
export function CreditCounter() {
  const { data, isError, error } = useCredits();
  const known = data?.available && data.remaining_usd !== null;
  const left = data?.remaining_usd ?? 0;
  const empty = known && left <= 0;
  const low = known && (data.low || data.account_empty);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn(
              "num inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
              empty || isError
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : low
                  ? "border-warning/40 bg-warning-soft text-warning"
                  : "bg-card text-foreground",
            )}
            aria-label="AI credits left"
          />
        }
      >
        <Coins className="size-3.5" aria-hidden />
        {known ? formatUsd(left) : isError ? "Unavailable" : data ? "–" : "…"}
        <span className="hidden lg:inline">credits</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72 flex-col items-start gap-0 text-left">
        <p className="font-medium">AI credits (OpenRouter)</p>
        <p className="mt-1">
          The intake copilot and resume screening use these. Manual editing is
          free.
        </p>
        {data && (
          <ul className="mt-1.5 space-y-0.5 tabular-nums">
            {data.account_remaining_usd != null && (
              <li>Account balance: {formatUsd(data.account_remaining_usd)}</li>
            )}
            {data.key_remaining_usd != null && (
              <li>
                Key limit left: {formatUsd(data.key_remaining_usd)}
                {data.limit_usd != null && ` of ${formatUsd(data.limit_usd)}`}
              </li>
            )}
            {data.error && <li>{data.error}</li>}
          </ul>
        )}
        {!empty && data?.account_empty && (
          <p className="mt-1.5 font-medium">
            Your OpenRouter account balance is $0. Calls still work within this key&apos;s
            limit, but top up so larger requests are not refused.
          </p>
        )}
        {empty && (
          <p className="mt-1.5 font-medium">
            Out of credit: AI calls will fail until you top up.
          </p>
        )}
        {isError && (
          <p className="mt-1.5 font-medium">
            Could not read the balance: {error?.message}. If the API was just
            updated, restart it.
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
