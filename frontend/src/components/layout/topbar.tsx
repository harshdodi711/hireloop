"use client";

import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api/client";
import { useBlind } from "@/lib/blind";
import { cn } from "@/lib/utils";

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

export function Topbar() {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b bg-background px-4">
      <div className="md:hidden">
        <Logo />
      </div>
      <div className="hidden md:block" />
      <div className="flex items-center gap-4">
        <ApiStatus />
        <BlindToggle />
        <ThemeToggle />
      </div>
    </header>
  );
}
