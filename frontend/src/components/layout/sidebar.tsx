"use client";

import { BarChart3, Briefcase, Inbox, LayoutDashboard, Plus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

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

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, match: (p) => p === "/" },
  { href: "/jobs", label: "Jobs", icon: Briefcase, match: (p) => p.startsWith("/jobs") },
  { href: "/approvals", label: "Approvals", icon: Inbox, match: (p) => p.startsWith("/approvals"), badge: true },
  { href: "/analytics", label: "Analytics", icon: BarChart3, match: (p) => p.startsWith("/analytics") },
];

export function Sidebar() {
  const pathname = usePathname();
  const waiting = useOverview().data?.waiting_on_you.length ?? 0;
  return (
    <aside className="hidden w-56 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
      <div className="flex h-14 items-center px-4">
        <Link href="/" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo />
        </Link>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 px-2 py-2" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon, match, badge }) => {
          const active = match(pathname);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              <span className="flex-1">{label}</span>
              {badge && waiting > 0 && (
                <span
                  className="num flex h-5 min-w-5 items-center justify-center rounded-full bg-warning px-1.5 text-2xs font-semibold text-background"
                  aria-label={`${waiting} waiting on you`}
                >
                  {waiting}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="border-t p-2">
        <Link
          href="/jobs/new"
          className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-primary transition-colors hover:bg-sidebar-accent"
        >
          <Plus className="size-4" aria-hidden />
          New job
        </Link>
      </div>
    </aside>
  );
}
