"use client";

import { Moon, Sun } from "lucide-react";
import { useAppearance } from "@/hooks/useAppearance";
import { useTheme } from "@/hooks/useTheme";

export function ThemeToggle() {
  const { theme } = useTheme();
  const { setMode } = useAppearance();
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      onClick={() => setMode(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className="inline-flex size-9 items-center justify-center rounded-lg border border-line text-ink-muted transition hover:bg-hover hover:text-ink"
    >
      {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}
