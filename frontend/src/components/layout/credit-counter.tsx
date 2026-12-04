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

/** Always-visible AI spend: what the OpenRouter key has used, and which features used it. */
export function CreditCounter() {
  const { data, isError, error } = useCredits();
  const used = data?.used_usd ?? null;
  const left = data?.available ? data.remaining_usd : null;
  const empty = left !== null && left <= 0;
  const low = !empty && !!data?.low;
  const breakdown = data?.breakdown ?? [];
  const top = Math.max(...breakdown.map((b) => b.cost_usd), 0);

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
            aria-label={used !== null ? `AI spend: ${formatUsd(used)} used` : "AI spend"}
          />
        }
      >
        <Coins className="size-3.5" aria-hidden />
        {used !== null ? formatUsd(used) : isError ? "Unavailable" : data ? "–" : "…"}
        <span className="hidden lg:inline">used</span>
      </TooltipTrigger>
      <TooltipContent className="w-72 flex-col items-stretch gap-0 p-3 text-left">
        <p className="font-medium">AI spend (OpenRouter)</p>

        {data && (
          <dl className="mt-2 grid grid-cols-3 gap-2 tabular-nums">
            <Stat label="Today" value={data.used_today_usd} />
            <Stat label="This week" value={data.used_week_usd} />
            <Stat label="This month" value={data.used_month_usd} />
          </dl>
        )}

        <p className="mt-3 mb-1.5 font-medium">Where it went</p>
        {breakdown.length ? (
          <ul className="space-y-1.5 tabular-nums">
            {breakdown.map((b) => (
              <li key={b.feature}>
                <div className="flex items-baseline justify-between gap-3">
                  <span>{b.label}</span>
                  <span>{formatUsd(b.cost_usd)}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-background/20">
                    <span
                      className="block h-full rounded-full bg-background/70"
                      style={{ width: `${top ? Math.max(4, (b.cost_usd / top) * 100) : 0}%` }}
                    />
                  </span>
                  <span className="w-14 text-right opacity-70">
                    {b.calls} call{b.calls === 1 ? "" : "s"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="opacity-70">
            Nothing yet. The intake copilot and resume screening show up here as
            they run. Manual editing is free.
          </p>
        )}

        {data && (
          <p className="mt-3 border-t border-background/20 pt-2 opacity-70 tabular-nums">
            {used !== null && <>Total on this key: {formatUsd(used)}. </>}
            {left !== null &&
              `Limit left: ${formatUsd(left)}${data.limit_usd != null ? ` of ${formatUsd(data.limit_usd)}` : ""}.`}
          </p>
        )}
        {empty && (
          <p className="mt-1.5 font-medium">
            The key&apos;s limit is used up: AI calls will fail until you raise it.
          </p>
        )}
        {low && <p className="mt-1.5 font-medium">Close to the key&apos;s limit.</p>}
        {(isError || data?.error) && (
          <p className="mt-1.5 font-medium">
            {isError
              ? `Could not read spend: ${error?.message}. If the API was just updated, restart it.`
              : data?.error}
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

function Stat({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div className="rounded-md bg-background/10 px-2 py-1.5">
      <dt className="text-2xs opacity-70">{label}</dt>
      <dd className="font-medium">{value == null ? "–" : formatUsd(value)}</dd>
    </div>
  );
}
