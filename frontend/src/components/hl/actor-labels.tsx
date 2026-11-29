import { Check, Sparkles, UserCheck, X } from "lucide-react";

import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Marks content the AI produced or proposed. A person has not decided on it yet. */
export function AiLabel({ children = "AI draft", className }: { children?: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-sm border border-ai-border bg-ai-soft px-1.5 text-2xs font-medium text-ai",
        className,
      )}
    >
      <Sparkles className="size-3" aria-hidden />
      {children}
    </span>
  );
}

/** Marks a decision a person made. Solid and permanent, unlike the dashed AI proposal. */
export function DecisionStamp({
  status,
  at,
  className,
}: {
  status: "approved" | "rejected" | "pending";
  at?: string | null;
  className?: string;
}) {
  if (status === "pending") {
    return <span className={cn("text-2xs text-muted-foreground", className)}>Awaiting your decision</span>;
  }
  const approved = status === "approved";
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-sm px-1.5 text-2xs font-medium",
        approved ? "bg-success-soft text-success" : "bg-destructive/10 text-destructive",
        className,
      )}
    >
      {approved ? <UserCheck className="size-3" aria-hidden /> : <X className="size-3" aria-hidden />}
      You {approved ? "approved" : "rejected"}
      {at && <span className="font-normal opacity-80">· {timeAgo(at)}</span>}
    </span>
  );
}

export function DoneMark({ className }: { className?: string }) {
  return <Check className={cn("size-4 text-success", className)} aria-hidden />;
}
