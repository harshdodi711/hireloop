"use client";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { ActivityItem } from "@/lib/api/types";

import { ActivityFeed } from "./activity-feed";

/** The whole history of a job in a slide-over, newest first. Opened from the header or the overview. */
export function ActivitySheet({
  open,
  onOpenChange,
  items,
  onOpenCandidate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: ActivityItem[];
  onOpenCandidate: (id: string) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <div className="border-b px-5 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">Activity</SheetTitle>
          <SheetDescription className="mt-0.5">Everything the AI and you did on this job, newest first.</SheetDescription>
        </div>
        <div className="p-5">
          <ActivityFeed
            items={items}
            onOpen={(id) => {
              onOpenChange(false);
              onOpenCandidate(id);
            }}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
