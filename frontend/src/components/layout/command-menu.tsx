"use client";

import { Briefcase, CornerDownLeft, Plus, Search, User, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useJobs, usePool } from "@/lib/api/hooks";
import { formatScore } from "@/lib/format";
import { cn } from "@/lib/utils";

import { ALL_PAGES } from "./nav";

interface Item {
  id: string;
  label: string;
  hint?: string;
  href: string;
  icon: LucideIcon;
  group: "Pages" | "Jobs" | "Candidates";
  search: string;
}

const PAGES: Item[] = [
  ...ALL_PAGES.map((i) => ({
    id: i.href,
    label: i.label,
    href: i.href,
    icon: i.icon,
    group: "Pages" as const,
    search: `${i.label} ${i.also ?? ""}`,
  })),
  { id: "new", label: "New job", href: "/jobs/new", icon: Plus, group: "Pages", search: "new job create add" },
];

/** Search that opens with Ctrl+K (Cmd+K on Mac): any page, job or candidate. */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const jobs = useJobs().data;
  const people = usePool().data;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const items = useMemo<Item[]>(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const match = (i: Item) => words.every((w) => i.search.toLowerCase().includes(w));
    const jobItems = (jobs ?? []).map<Item>((j) => ({
      id: j.id,
      label: j.title,
      hint: `${j.candidates_total} candidates`,
      href: `/jobs/${j.id}`,
      icon: Briefcase,
      group: "Jobs",
      search: j.title,
    }));
    const peopleItems = (people ?? []).map<Item>((c) => ({
      id: c.id,
      label: c.label,
      hint: c.score === null ? c.job_title : `${formatScore(c.score)} · ${c.job_title}`,
      href: `/jobs/${c.job_id}/candidates/${c.id}`,
      icon: User,
      group: "Candidates",
      search: `${c.label} ${c.job_title}`,
    }));
    return [
      ...PAGES.filter(match).slice(0, words.length ? 5 : 9),
      ...jobItems.filter(match).slice(0, 5),
      // People only appear once you type: an unsearched list of names helps nobody.
      ...(words.length ? peopleItems.filter(match).slice(0, 8) : []),
    ];
  }, [jobs, people, query]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    onOpenChange(false);
    router.push(item.href);
  };

  const move = (to: number) => {
    setActive(to);
    document.getElementById(`cmd-${to}`)?.scrollIntoView({ block: "nearest" });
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
      <DialogContent showCloseButton={false} className="top-[16%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <div className="flex items-center gap-3 border-b px-4">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") move(Math.min(active + 1, items.length - 1));
              else if (e.key === "ArrowUp") move(Math.max(active - 1, 0));
              else if (e.key === "Enter") go(items[active]);
              else return;
              e.preventDefault();
            }}
            role="combobox"
            aria-expanded
            aria-controls="cmd-list"
            aria-activedescendant={items[active] ? `cmd-${active}` : undefined}
            placeholder="Find a page, job or candidate"
            aria-label="Find a page, job or candidate"
            className="h-13 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul id="cmd-list" className="max-h-96 overflow-y-auto p-2" role="listbox" aria-label="Results">
          {items.length === 0 && (
            <li className="px-3 py-10 text-center text-sm text-muted-foreground">No page, job or candidate matches “{query}”.</li>
          )}
          {items.map((item, i) => (
            <li key={`${item.group}-${item.id}`} role="presentation">
              {(i === 0 || items[i - 1].group !== item.group) && <p className="overline-label px-3 pt-2 pb-1">{item.group}</p>}
              <button
                type="button"
                id={`cmd-${i}`}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                onClick={() => go(item)}
                onMouseMove={() => i !== active && setActive(i)}
                className="relative flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm"
              >
                {i === active && (
                  <motion.span
                    layoutId="cmd-active"
                    className="absolute inset-0 rounded-md bg-accent"
                    transition={{ type: "spring", stiffness: 700, damping: 45 }}
                  />
                )}
                <item.icon className="relative size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="relative min-w-0 flex-1 truncate">{item.label}</span>
                {item.hint && <span className="relative max-w-56 truncate text-xs text-muted-foreground tabular-nums">{item.hint}</span>}
                <CornerDownLeft className={cn("relative size-3.5 text-muted-foreground", i !== active && "invisible")} aria-hidden />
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
