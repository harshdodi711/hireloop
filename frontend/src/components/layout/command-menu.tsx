"use client";

import {
  BarChart3,
  Briefcase,
  CornerDownLeft,
  Inbox,
  LayoutDashboard,
  Plus,
  Search,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { JobStatusBadge } from "@/components/hl/status-badge";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useJobs } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

interface Item {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  group: "Go to" | "Jobs";
  status?: Parameters<typeof JobStatusBadge>[0]["status"];
}

const PAGES: Item[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
    group: "Go to",
  },
  {
    id: "inbox",
    label: "Approvals",
    href: "/approvals",
    icon: Inbox,
    group: "Go to",
  },
  {
    id: "jobs",
    label: "All jobs",
    href: "/jobs",
    icon: Briefcase,
    group: "Go to",
  },
  {
    id: "new",
    label: "New job",
    href: "/jobs/new",
    icon: Plus,
    group: "Go to",
  },
  {
    id: "insights",
    label: "Insights",
    href: "/analytics",
    icon: BarChart3,
    group: "Go to",
  },
];

/** Search box that opens with Ctrl+K (Cmd+K on Mac): jump to any page or job without touching the sidebar. */
export function CommandMenu({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const jobs = useJobs().data;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const items = useMemo<Item[]>(() => {
    const jobItems: Item[] = (jobs ?? []).map((j) => ({
      id: j.id,
      label: j.title,
      href: `/jobs/${j.id}`,
      icon: Briefcase,
      group: "Jobs",
      status: j.status,
    }));
    const q = query.trim().toLowerCase();
    return [...PAGES, ...jobItems]
      .filter((i) => !q || i.label.toLowerCase().includes(q))
      .slice(0, 12);
  }, [jobs, query]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    onOpenChange(false);
    router.push(item.href);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setQuery("");
          setActive(0);
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, items.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(items[active]);
              }
            }}
            placeholder="Search jobs and pages"
            aria-label="Search jobs and pages"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border px-1.5 text-2xs text-muted-foreground">
            Esc
          </kbd>
        </div>
        <ul className="max-h-80 overflow-y-auto p-1.5" role="listbox">
          {items.length === 0 && (
            <li className="px-3 py-8 text-center text-sm text-muted-foreground">
              Nothing found.
            </li>
          )}
          {items.map((item, i) => (
            <li key={item.id} role="option" aria-selected={i === active}>
              {(i === 0 || items[i - 1].group !== item.group) && (
                <p className="px-2.5 pt-2 pb-1 text-2xs font-medium text-muted-foreground">
                  {item.group}
                </p>
              )}
              <button
                type="button"
                onClick={() => go(item)}
                onMouseMove={() => setActive(i)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm",
                  i === active && "bg-accent text-accent-foreground",
                )}
              >
                <item.icon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.status && <JobStatusBadge status={item.status} />}
                {i === active && (
                  <CornerDownLeft
                    className="size-3.5 text-muted-foreground"
                    aria-hidden
                  />
                )}
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** Opens the menu with Ctrl+K or Cmd+K from anywhere. */
export function useCommandShortcut(toggle: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
}
