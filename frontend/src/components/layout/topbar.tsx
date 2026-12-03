"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, LogOut, Moon, Search, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api/client";
import { useJob } from "@/lib/api/hooks";
import { clearToken } from "@/lib/auth";
import { useBlind } from "@/lib/blind";
import { cn } from "@/lib/utils";

import { CommandMenu, useCommandShortcut } from "./command-menu";
import { Logo } from "./logo";

function ApiStatus() {
  const { data, isError } = useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    refetchInterval: 15000,
    retry: false,
  });
  const ok = data?.status === "ok" && data.database === "ok";
  const label = ok ? "API connected" : isError ? "API unreachable" : "Checking API";
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className="flex items-center gap-1.5 text-xs text-muted-foreground" />}
      >
        <span
          className={cn("size-1.5 rounded-full", ok ? "bg-success" : isError ? "bg-destructive" : "bg-muted-foreground")}
          aria-hidden
        />
        <span className="hidden sm:inline">{ok ? "Connected" : isError ? "Offline" : "…"}</span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function BlindToggle() {
  const [blind, setBlind] = useBlind();
  return (
    <Tooltip>
      <TooltipTrigger render={<label className="flex cursor-pointer items-center gap-2 text-sm" />}>
        {blind ? (
          <EyeOff className="size-4 text-primary" aria-hidden />
        ) : (
          <Eye className="size-4 text-muted-foreground" aria-hidden />
        )}
        <span className="hidden font-medium sm:inline">Hide names</span>
        <Switch checked={blind} onCheckedChange={setBlind} aria-label="Hide candidate names" />
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        {blind
          ? "Names are hidden: candidates show as Candidate 01, 02… the way the AI sees them. Turn off to see names."
          : "Turn on to show candidates as Candidate 01, 02… and judge on the work alone. The AI never sees names either way."}
      </TooltipContent>
    </Tooltip>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="size-4 dark:hidden" aria-hidden />
      <Moon className="hidden size-4 dark:block" aria-hidden />
    </Button>
  );
}

function SignOut({ email }: { email: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Sign out ${email}`}
            onClick={() => {
              clearToken();
              qc.clear();
              router.replace("/login");
            }}
          />
        }
      >
        <LogOut className="size-4" aria-hidden />
      </TooltipTrigger>
      <TooltipContent>Sign out ({email})</TooltipContent>
    </Tooltip>
  );
}

function JobName({ id }: { id: string }) {
  const { data } = useJob(id);
  return <span className="max-w-56 truncate">{data?.title ?? "Job"}</span>;
}

/** Where you are, with the real job name. Earlier parts are links, so going back is one click. */
function Crumbs() {
  const path = usePathname();
  const crumbs: { label: React.ReactNode; href?: string }[] = [];
  if (path === "/" || path.startsWith("/approvals")) crumbs.push({ label: "Inbox" });
  else if (path.startsWith("/analytics")) crumbs.push({ label: "Insights" });
  else if (path.startsWith("/jobs")) {
    const id = path.split("/")[2];
    crumbs.push({ label: "Jobs", href: path === "/jobs" ? undefined : "/jobs" });
    if (id === "new") crumbs.push({ label: "New job" });
    else if (id) crumbs.push({ label: <JobName id={id} /> });
  }
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
      {crumbs.map((c, i) => (
        <span key={i} className={cn("flex min-w-0 items-center gap-1.5", i === crumbs.length - 1 ? "font-medium" : "text-muted-foreground")}>
          {i > 0 && <span aria-hidden className="text-muted-foreground/50">/</span>}
          {c.href ? (
            <Link href={c.href} className="hover:text-foreground hover:underline">
              {c.label}
            </Link>
          ) : (
            c.label
          )}
        </span>
      ))}
    </nav>
  );
}

function SearchButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Search"
      className="flex h-8 items-center gap-2 rounded-lg border bg-card px-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <Search className="size-3.5" aria-hidden />
      <span className="hidden lg:inline">Search</span>
      <kbd className="num hidden rounded border px-1 text-2xs lg:inline">Ctrl K</kbd>
    </button>
  );
}

export function Topbar({ email, canSignOut }: { email: string; canSignOut: boolean }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const toggle = useCallback(() => setSearchOpen((o) => !o), []);
  useCommandShortcut(toggle);
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b bg-background/70 px-4 backdrop-blur-md md:px-6">
      <div className="md:hidden">
        <Logo />
      </div>
      <Crumbs />
      <CommandMenu open={searchOpen} onOpenChange={setSearchOpen} />
      <div className="flex items-center gap-4">
        <SearchButton onClick={toggle} />
        <ApiStatus />
        <BlindToggle />
        <ThemeToggle />
        {canSignOut && <SignOut email={email} />}
      </div>
    </header>
  );
}
