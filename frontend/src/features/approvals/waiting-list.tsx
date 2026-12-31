"use client";

import { ArrowRight, ListChecks, MessagesSquare, Star, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";

import { FORWARD } from "@/components/hl/motion";
import { buttonVariants } from "@/components/ui/button";
import type { WaitingItem } from "@/lib/api/client";
import { useWarm } from "@/lib/api/hooks";
import { timeAgo } from "@/lib/format";
import { APPROVAL_LABEL } from "@/lib/labels";

const WHAT: Record<WaitingItem["kind"], { icon: LucideIcon; text: string; action: string; page: string }> = {
  rubric: { icon: ListChecks, text: "The AI drafted what it will score people on. Nobody is scored until you approve it.", action: "Review criteria", page: "criteria" },
  shortlist: { icon: Star, text: "Everyone is scored and ranked. Choose who moves on to an interview.", action: "Choose shortlist", page: "shortlist" },
  outreach: { icon: MessagesSquare, text: "Interview questions are ready to read.", action: "Open", page: "interviews" },
};

/** Decisions the AI is waiting for, each with one way in. A decided one slides out of the list. */
export function WaitingList({ items }: { items: WaitingItem[] }) {
  const warm = useWarm();
  return (
    <ul className="surface divide-y overflow-hidden rounded-lg">
      <AnimatePresence initial={false}>
        {items.map((item) => {
          const { icon: Icon, text, action, page } = WHAT[item.kind];
          return (
            <motion.li
              key={item.approval_id}
              onPointerEnter={() => warm(item.job_id)}
              layout
              exit={{ opacity: 0, x: 40, height: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
                <Icon className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-sm font-semibold">
                  {APPROVAL_LABEL[item.kind]} <span className="font-normal text-muted-foreground">for {item.job_title}</span>
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>
              </div>
              <span className="text-xs text-muted-foreground">{timeAgo(item.created_at)}</span>
              <Link href={`/jobs/${item.job_id}/${page}`} transitionTypes={FORWARD} className={buttonVariants()}>
                {action}
                <ArrowRight data-icon="inline-end" />
              </Link>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
