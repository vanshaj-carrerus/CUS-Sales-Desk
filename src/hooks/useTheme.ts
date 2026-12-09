"use client";

import { useCallback, useSyncExternalStore } from "react";

export type Theme = "dark" | "light";

const STORAGE_KEY = "cus-sales-desk:theme";
/** Last applied per-user look (mode, CSS variables, background kind), so the page paints correctly before any request. */
export const APPEARANCE_KEY = "cus-sales-desk:appearance";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** The pre-hydration script in the root layout stamps `data-theme` on <html>. */
function getSnapshot(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function getServerSnapshot(): Theme {
  return "dark";
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setTheme = useCallback((next: Theme) => {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable (private mode); the theme still applies for this session.
    }
    listeners.forEach((cb) => cb());
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(getSnapshot() === "dark" ? "light" : "dark");
  }, [setTheme]);

  return { theme, setTheme, toggleTheme };
}

/** Inline script (run before first paint) that restores the saved theme. */
export const THEME_INIT_SCRIPT = `try{var r=document.documentElement,c=JSON.parse(localStorage.getItem("${APPEARANCE_KEY}")||"null"),t=c&&c.mode||localStorage.getItem("${STORAGE_KEY}");r.dataset.theme=t==="light"?"light":"dark";if(c){r.dataset.bg=c.bg==="custom"?"custom":"default";for(var k in c.vars)if(k.indexOf("--")===0)r.style.setProperty(k,String(c.vars[k]))}}catch(e){document.documentElement.dataset.theme="dark"}`;
