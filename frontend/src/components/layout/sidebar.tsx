"use client";

import { BarChart3, Briefcase, Inbox, Plus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Avatar } from "@/components/hl/avatar";
import { useOverview } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

import { Logo } from "./logo";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  match: (path: string) => boolean;
  badge?: boolean;
}

// Four places, named for what the recruiter does there.
const NAV: NavItem[] = [
  { href: "/", label: "Inbox", icon: Inbox, match: (p) => p === "/" || p.startsWith("/approvals"), badge: true },
  { href: "/jobs", label: "Jobs", icon: Briefcase, match: (p) => p.startsWith("/jobs") },
  { href: "/analytics", label: "Insights", icon: BarChart3, match: (p) => p.startsWith("/analytics") },
];

/** The same places as the sidebar, as a tab bar fixed to the bottom of the screen on phones. */
export function MobileNav() {
  const pathname = usePathname();
  const waiting = useOverview().data?.waiting_on_you.length ?? 0;
  const items = [...NAV, { href: "/jobs/new", label: "New job", icon: Plus, match: (p: string) => p === "/jobs/new" }];
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {items.map(({ href, label, icon: Icon, match }) => {
        const active = match(pathname) && !(href === "/jobs" && pathname === "/jobs/new");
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
            <Icon className="size-5" aria-hidden />
            {label}
            {href === "/" && waiting > 0 && (
              <span className="num absolute top-1 left-1/2 ml-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-2xs font-semibold text-background">
                {waiting}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function Sidebar({ email }: { email: string }) {
  const pathname = usePathname();
  const waiting = useOverview().data?.waiting_on_you.length ?? 0;
  return (
    <aside className="relative hidden w-60 shrink-0 flex-col overflow-hidden border-r bg-sidebar text-sidebar-foreground md:flex">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-48"
        style={{ backgroundImage: "radial-gradient(18rem 10rem at 0% 0%, var(--aurora-1), transparent 70%)" }}
      />
      <div className="relative flex h-16 items-center px-5">
        <Link href="/" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo />
        </Link>
      </div>

      <div className="relative px-3 pb-2">
        <Link
          href="/jobs/new"
          className="flex h-9 items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-primary to-primary/80 text-sm font-medium text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.25),0_1px_2px_oklch(0.3_0.1_285/0.3)] transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Plus className="size-4" aria-hidden />
          New job
        </Link>
      </div>

      <nav className="relative flex flex-1 flex-col gap-0.5 px-3 py-2" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon, match, badge }) => {
          const active = match(pathname);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
              )}
            >
              <Icon className="size-[1.1rem]" aria-hidden />
              <span className="flex-1">{label}</span>
              {badge && waiting > 0 && (
                <span
                  className="num flex h-5 min-w-5 items-center justify-center rounded-full bg-warning-soft px-1.5 text-2xs font-semibold text-warning"
                  aria-label={`${waiting} waiting on you`}
                >
                  {waiting}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="relative m-3 flex items-center gap-2.5 rounded-lg border bg-card p-2.5">
        <Avatar label={email || "You"} className="size-8" />
        <div className="min-w-0">
          <p className="truncate text-xs font-medium">{email || "Recruiter"}</p>
          <p className="text-2xs text-muted-foreground">Names hidden from the AI</p>
        </div>
      </div>
    </aside>
  );
}
