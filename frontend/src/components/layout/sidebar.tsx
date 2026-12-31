"use client";

import { ChevronDown, Ellipsis, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { JobStatus } from "@/lib/api/client";
import { useEvalBoard, useJobs, useOverview } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

import { Logo } from "./logo";
import { isActive, NAV, REPORTS, type NavItem } from "./nav";
import { UserMenu } from "./user-menu";

interface Badge {
  text: string;
  count?: number;
}

/** What needs attention, per page: a count, or a dot when there is nothing to count. */
function useBadges(): Record<string, Badge> {
  const waiting = useOverview().data?.waiting_on_you.length ?? 0;
  const evals = useEvalBoard().data?.status;
  return {
    ...(waiting > 0 && { "/": { text: `${waiting} waiting for you`, count: waiting } }),
    ...((evals === "missing" || evals === "outdated") && { "/evaluations": { text: "the current models need an evaluation" } }),
  };
}

const COLLAPSE_KEY = "hireloop.sidebar.collapsed";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const readCollapsed = () => localStorage.getItem(COLLAPSE_KEY) === "1";

const DOT: Record<JobStatus, string> = {
  draft: "bg-muted-foreground/50",
  running: "bg-ai animate-pulse",
  waiting_approval: "bg-warning",
  done: "bg-success",
  failed: "bg-destructive",
};
const DOT_WORD: Record<JobStatus, string> = {
  draft: "not started",
  running: "AI working",
  waiting_approval: "needs you",
  done: "done",
  failed: "failed",
};

export function Sidebar({ email, canSignOut }: { email: string; canSignOut: boolean }) {
  const path = usePathname();
  const badges = useBadges();
  const jobs = useJobs().data ?? [];
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const showReports = collapsed || reportsOpen || REPORTS.some((i) => isActive(i.href, path));
  const toggle = () => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "0" : "1");
    listeners.forEach((l) => l());
  };

  return (
    <aside
      data-print="hide"
      style={{ viewTransitionName: "app-sidebar" }}
      className={cn(
        "hidden shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground transition-[width] duration-300 ease-(--ease-out-quint) md:flex",
        collapsed ? "w-16" : "w-60",
      )}
    >
      <div className={cn("flex h-14 shrink-0 items-center", collapsed ? "justify-center" : "justify-between pr-2 pl-5")}>
        <Link href="/" aria-label="HireLoop home" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo markOnly={collapsed} />
        </Link>
        {!collapsed && <CollapseButton collapsed={collapsed} onClick={toggle} />}
      </div>

      <nav className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-3" aria-label="Main">
        <Link href="/jobs/new" title="New job" aria-label="New job" className={cn(buttonVariants(), "mt-1 mb-4 w-full")}>
          <Plus data-icon={collapsed ? undefined : "inline-start"} />
          {!collapsed && "New job"}
        </Link>

        <ul className="mb-5 space-y-0.5">
          {NAV.map((item) => (
            <NavLink key={item.href} item={item} path={path} badge={badges[item.href]} collapsed={collapsed} />
          ))}
        </ul>

        {!collapsed && jobs.length > 0 && (
          <div>
            <p className="overline-label mb-1 px-2.5">Recent jobs</p>
            <ul className="space-y-0.5">
              {jobs.slice(0, 5).map((job) => {
                const active = path.startsWith(`/jobs/${job.id}`);
                return (
                  <li key={job.id}>
                    <Link
                      href={`/jobs/${job.id}`}
                      aria-label={`${job.title}, ${DOT_WORD[job.status]}`}
                      className={cn(
                        "flex h-7 items-center gap-2.5 rounded-md px-2.5 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span className="flex w-4 shrink-0 justify-center">
                        <span className={cn("size-1.5 rounded-full", DOT[job.status])} title={DOT_WORD[job.status]} />
                      </span>
                      <span className="truncate">{job.title}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className={cn(!collapsed && jobs.length > 0 && "mt-5")}>
          {collapsed ? (
            <div className="mx-2 mb-2 border-t" />
          ) : (
            <button
              type="button"
              onClick={() => setReportsOpen((o) => !o)}
              aria-expanded={showReports}
              className="overline-label mb-1 flex w-full items-center gap-1.5 rounded-sm px-2.5 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              AI reports
              <ChevronDown className={cn("size-3 transition-transform duration-200", !showReports && "-rotate-90")} aria-hidden />
            </button>
          )}
          {showReports && (
            <ul className="space-y-0.5">
              {REPORTS.map((item) => (
                <NavLink key={item.href} item={item} path={path} badge={badges[item.href]} collapsed={collapsed} />
              ))}
            </ul>
          )}
        </div>
      </nav>

      <div className={cn("shrink-0 border-t p-3", collapsed && "flex flex-col items-center gap-2")}>
        {collapsed && <CollapseButton collapsed={collapsed} onClick={toggle} />}
        <UserMenu email={email} canSignOut={canSignOut} collapsed={collapsed} side={collapsed ? "right" : "top"} />
      </div>
    </aside>
  );
}

function NavLink({ item, path, badge, collapsed }: { item: NavItem; path: string; badge?: Badge; collapsed: boolean }) {
  const { href, label, icon: Icon } = item;
  const active = isActive(href, path);
  return (
    <li className="relative">
      {active && (
        <motion.span
          layoutId="nav-active"
          className="absolute inset-0 rounded-md bg-sidebar-accent"
          transition={{ type: "spring", stiffness: 500, damping: 38 }}
        />
      )}
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        aria-label={badge ? `${label}, ${badge.text}` : label}
        title={collapsed ? label : undefined}
        className={cn(
          "relative flex h-8 items-center gap-2.5 rounded-md text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
          collapsed ? "justify-center" : "px-2.5",
          active ? "font-medium text-sidebar-accent-foreground" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        {!collapsed && <span className="flex-1 truncate">{label}</span>}
        {badge &&
          (badge.count && !collapsed ? (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-warning px-1.5 text-2xs font-semibold text-background tabular-nums">
              {badge.count}
            </span>
          ) : (
            <span className={cn("size-1.5 rounded-full bg-warning", collapsed && "absolute top-1.5 right-2")} title={badge.text} />
          ))}
      </Link>
    </li>
  );
}

function CollapseButton({ collapsed, onClick }: { collapsed: boolean; onClick: () => void }) {
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-expanded={!collapsed}
      title={label}
      className="flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

/** The four most used places as a tab bar on phones; the rest are one tap away under More. */
export function MobileNav() {
  const path = usePathname();
  const badges = useBadges();
  const [open, setOpen] = useState(false);
  const inRest = REPORTS.some((i) => isActive(i.href, path));
  const tab = (active: boolean) =>
    cn("relative flex flex-col items-center gap-0.5 py-2 text-2xs font-medium", active ? "text-primary" : "text-muted-foreground");

  return (
    <nav
      aria-label="Main"
      data-print="hide"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={isActive(href, path) ? "page" : undefined} className={tab(isActive(href, path))}>
          <span className="relative">
            <Icon className="size-5" aria-hidden />
            {badges[href]?.count && (
              <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-2xs font-semibold text-background tabular-nums">
                {badges[href].count}
              </span>
            )}
          </span>
          {label}
        </Link>
      ))}
      <button type="button" onClick={() => setOpen(true)} className={tab(inRest)}>
        <Ellipsis className="size-5" aria-hidden />
        More
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="rounded-t-xl pb-6">
          <div className="px-5 pt-5">
            <SheetTitle>More</SheetTitle>
            <SheetDescription className="sr-only">Other pages</SheetDescription>
          </div>
          <ul className="px-3">
            {REPORTS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} onClick={() => setOpen(false)} className="flex h-12 items-center gap-3 rounded-md px-3 text-base hover:bg-muted">
                  <Icon className="size-5 text-muted-foreground" aria-hidden />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
