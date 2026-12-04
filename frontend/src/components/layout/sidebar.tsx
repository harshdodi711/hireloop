"use client";

import {
  BarChart3,
  Briefcase,
  LayoutDashboard,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Plus,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

import { useOverview } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

import { Logo } from "./logo";
import { UserMenu } from "./user-menu";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  match: (path: string) => boolean;
}

// Four places, named for what the recruiter does there.
const NAV: NavItem[] = [
  {
    href: "/",
    label: "Dashboard",
    icon: LayoutDashboard,
    match: (p) => p === "/",
  },
  {
    href: "/jobs",
    label: "Jobs",
    icon: Briefcase,
    match: (p) => p.startsWith("/jobs"),
  },
  {
    href: "/approvals",
    label: "Approvals",
    icon: Inbox,
    match: (p) => p.startsWith("/approvals"),
  },
  {
    href: "/analytics",
    label: "Insights",
    icon: BarChart3,
    match: (p) => p.startsWith("/analytics"),
  },
];

/** The same places as the sidebar, as a tab bar fixed to the bottom of the screen on phones. */
export function MobileNav() {
  const pathname = usePathname();
  const waiting = useWaiting();
  const items = [
    ...NAV,
    {
      href: "/jobs/new",
      label: "New job",
      icon: Plus,
      match: (p: string) => p === "/jobs/new",
    },
  ];
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {items.map(({ href, label, icon: Icon, match }) => {
        const active =
          match(pathname) && !(href === "/jobs" && pathname === "/jobs/new");
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex flex-col items-center gap-0.5 py-2 text-2xs font-medium",
              active ? "text-primary" : "text-muted-foreground",
            )}
          >
            <span className="relative">
              <Icon className="size-5" aria-hidden />
              {href === "/approvals" && waiting > 0 && (
                <span className="num absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-2xs font-semibold text-background">
                  {waiting}
                </span>
              )}
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Rubrics, shortlists and email drafts across all jobs that wait for the recruiter's decision. */
function useWaiting() {
  return useOverview().data?.waiting_on_you.length ?? 0;
}

const COLLAPSE_KEY = "hireloop.sidebar.collapsed";
const collapsedListeners = new Set<() => void>();
const subscribeCollapsed = (l: () => void) => {
  collapsedListeners.add(l);
  return () => void collapsedListeners.delete(l);
};
const readCollapsed = () => localStorage.getItem(COLLAPSE_KEY) === "1";

export function Sidebar({
  email,
  canSignOut,
}: {
  email: string;
  canSignOut: boolean;
}) {
  const pathname = usePathname();
  const waiting = useWaiting();
  const collapsed = useSyncExternalStore(
    subscribeCollapsed,
    readCollapsed,
    () => false,
  );
  const toggle = () => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "0" : "1");
    collapsedListeners.forEach((l) => l());
  };

  return (
    <div
      className={cn(
        "relative hidden shrink-0 transition-[width] duration-200 md:block",
        collapsed ? "w-16" : "w-60",
      )}
    >
      <aside className="relative flex h-full w-full flex-col overflow-hidden border-r bg-sidebar text-sidebar-foreground">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-48"
          style={{
            backgroundImage:
              "radial-gradient(18rem 10rem at 0% 0%, var(--aurora-1), transparent 70%)",
          }}
        />
        <div
          className={cn(
            "relative flex h-16 items-center",
            collapsed ? "justify-center" : "px-5",
          )}
        >
          <Link
            href="/"
            aria-label="HireLoop home"
            className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo markOnly={collapsed} />
          </Link>
        </div>

        <div className="relative px-3 pb-2">
          <Link
            href="/jobs/new"
            aria-label="New job"
            title={collapsed ? "New job" : undefined}
            className="flex h-9 items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-primary to-primary/80 text-sm font-medium text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.25),0_1px_2px_oklch(0.3_0.1_285/0.3)] transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Plus className="size-4" aria-hidden />
            {!collapsed && "New job"}
          </Link>
        </div>

        <nav
          className="relative flex flex-1 flex-col gap-0.5 px-3 py-2"
          aria-label="Main"
        >
          {NAV.map(({ href, label, icon: Icon, match }) => {
            const active = match(pathname);
            const count = href === "/approvals" ? waiting : 0;
            const name = count ? `${label}, ${count} waiting on you` : label;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                aria-label={name}
                title={collapsed ? name : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg py-2 text-sm font-medium transition-colors",
                  collapsed ? "justify-center px-0" : "px-3",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                )}
              >
                <span className="relative">
                  <Icon className="size-[1.1rem]" aria-hidden />
                  {collapsed && count > 0 && (
                    <span className="absolute -top-1 -right-1 size-2 rounded-full bg-warning ring-2 ring-sidebar" aria-hidden />
                  )}
                </span>
                {!collapsed && <span className="flex-1">{label}</span>}
                {!collapsed && count > 0 && (
                  <span className="num flex h-5 min-w-5 items-center justify-center rounded-full bg-warning px-1.5 text-2xs font-semibold text-background">
                    {count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="relative p-3">
          <UserMenu
            email={email}
            canSignOut={canSignOut}
            collapsed={collapsed}
            side={collapsed ? "right" : "top"}
          />
        </div>
      </aside>
      <button
        type="button"
        onClick={toggle}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute top-1/2 -right-3 z-30 flex size-6 -translate-y-1/2 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {collapsed ? (
          <ChevronRight className="size-3.5" aria-hidden />
        ) : (
          <ChevronLeft className="size-3.5" aria-hidden />
        )}
      </button>
    </div>
  );
}
