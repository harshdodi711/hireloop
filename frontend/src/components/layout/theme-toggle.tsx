"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import type { MouseEvent } from "react";

import { Button } from "@/components/ui/button";

/** Light or dark. Where the browser supports it, the new theme opens as a circle from the button. */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const next = resolvedTheme === "dark" ? "light" : "dark";

  const toggle = (e: MouseEvent<HTMLButtonElement>) => {
    const root = document.documentElement;
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTheme(next);
      return;
    }
    const box = e.currentTarget.getBoundingClientRect();
    root.style.setProperty("--switch-x", `${box.x + box.width / 2}px`);
    root.style.setProperty("--switch-y", `${box.y + box.height / 2}px`);
    root.dataset.themeSwitch = "";
    const run = document.startViewTransition(() => {
      root.classList.remove("light", "dark");
      root.classList.add(next);
      setTheme(next);
    });
    void run.finished.finally(() => delete root.dataset.themeSwitch);
  };

  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={`Switch to the ${next} theme`} title={`Switch to the ${next} theme`}>
      <Sun className="hidden dark:block" aria-hidden />
      <Moon className="dark:hidden" aria-hidden />
    </Button>
  );
}
