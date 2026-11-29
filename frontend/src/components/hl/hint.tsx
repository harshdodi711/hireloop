import { Info } from "lucide-react";
import type { ReactNode } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** A small (i) that explains a term in one sentence. Used wherever a word may be unfamiliar. */
export function Hint({ children, label = "What does this mean?" }: { children: ReactNode; label?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            className="inline-flex rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        <Info className="size-3.5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-left">{children}</TooltipContent>
    </Tooltip>
  );
}

/** A term followed by its hint, so the explanation travels with the word. */
export function Term({ children, hint }: { children: ReactNode; hint: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      {children}
      <Hint>{hint}</Hint>
    </span>
  );
}
