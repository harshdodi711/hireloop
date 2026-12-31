"use client";

import { AnimatePresence, motion } from "motion/react";
import { Bot, Cog, TriangleAlert, UserCheck, X, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { FORWARD } from "@/components/hl/motion";
import { dayLabel, describeActivity, type ActivityTone } from "@/lib/activity";
import type { AuditItem } from "@/lib/api/client";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

const TONE: Record<ActivityTone, { icon: LucideIcon; cls: string; who: string }> = {
  ai: { icon: Bot, cls: "bg-ai-soft text-ai", who: "AI" },
  person: { icon: UserCheck, cls: "bg-success-soft text-success", who: "You" },
  warning: { icon: TriangleAlert, cls: "bg-warning-soft text-warning", who: "AI" },
  problem: { icon: X, cls: "bg-destructive/10 text-destructive", who: "System" },
  system: { icon: Cog, cls: "bg-muted text-muted-foreground", who: "System" },
};

/** The audit log as sentences. New lines push in at the top while the AI works. */
export function ActivityList({ items, showJob = true, byDay = false }: { items: AuditItem[]; showJob?: boolean; byDay?: boolean }) {
  return (
    <ul>
      <AnimatePresence initial={false}>
        {items.map((item, i) => {
          const line = describeActivity(item);
          const { icon: Icon, cls, who } = TONE[line.tone];
          const day = byDay ? dayLabel(item.at) : null;
          const newDay = day && (i === 0 || dayLabel(items[i - 1].at) !== day);
          return (
            <motion.li key={item.id} layout="position" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
              {newDay && <h3 className={cn("mb-2 font-heading text-sm font-semibold", i > 0 && "mt-6")}>{day}</h3>}
              <div className="flex items-start gap-3 py-2">
                <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full", cls)}>
                  <Icon className="size-3.5" aria-label={who} />
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  {line.href ? (
                    <Link href={line.href} transitionTypes={FORWARD} className="hover:text-primary">
                      {line.text}
                    </Link>
                  ) : (
                    <span>{line.text}</span>
                  )}
                  {showJob && item.job_title && <p className="truncate text-xs text-muted-foreground">{item.job_title}</p>}
                </div>
                <time dateTime={item.at} title={new Date(item.at).toLocaleString()} className="shrink-0 pt-0.5 text-xs text-muted-foreground">
                  {byDay ? new Date(item.at).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" }) : timeAgo(item.at)}
                </time>
              </div>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
