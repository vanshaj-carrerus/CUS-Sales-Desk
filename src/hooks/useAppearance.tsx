"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { APPEARANCE_VARS, DEFAULT_SETTINGS, appearanceVars, type BackgroundInfo, type ThemeMode, type UserSettings } from "@/lib/appearance";
import { settingsApi } from "@/lib/reportsRepository";
import { APPEARANCE_KEY, useTheme } from "@/hooks/useTheme";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/hooks/useToast";

type Status = "loading" | "ready" | "error";

interface AppearanceContextValue {
  /** What is on screen right now: the unsaved preview if there is one, else the saved settings. */
  settings: UserSettings;
  saved: UserSettings;
  backgrounds: BackgroundInfo[];
  status: Status;
  /** True while the preview differs from what's saved. */
  dirty: boolean;
  /** Try settings on screen without saving. `null` drops the preview. */
  preview: (next: UserSettings | null) => void;
  save: (next: UserSettings) => Promise<void>;
  /** Dark/light. Saved straight away, since it's a toggle rather than a form. */
  setMode: (mode: ThemeMode) => void;
  uploadBackground: (image: Blob, name: string) => Promise<BackgroundInfo>;
  deleteBackground: (id: string) => Promise<void>;
  /** Whether the first-login tour has been seen. True while loading or on error, so it never starts by mistake. */
  tourSeen: boolean;
  /** Records that the tour was finished or skipped. */
  completeTour: () => Promise<void>;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

type Loaded = { userId: string; failed: boolean; saved: UserSettings; backgrounds: BackgroundInfo[]; tourSeen: boolean };

const clearsImage = (s: UserSettings, id: string): UserSettings =>
  s.background.imageId === id ? { ...s, background: { ...s.background, type: "default", imageId: null } } : s;

function applyToDocument(vars: Record<string, string>, bg: "default" | "custom") {
  const root = document.documentElement;
  for (const name of APPEARANCE_VARS) {
    if (name in vars) root.style.setProperty(name, vars[name]);
    else root.style.removeProperty(name);
  }
  root.dataset.bg = bg;
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const { notify } = useToast();
  const { setTheme } = useTheme();
  const userId = session === undefined ? undefined : (session?.userId ?? null);

  const [state, setState] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<{ userId: string; settings: UserSettings } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    settingsApi
      .get()
      .then(({ settings, backgrounds, tourSeen }) => {
        if (!cancelled) setState({ userId, failed: false, saved: settings, backgrounds, tourSeen });
      })
      .catch(() => {
        if (!cancelled) setState({ userId, failed: true, saved: DEFAULT_SETTINGS, backgrounds: [], tourSeen: true });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Anything loaded or previewed for someone else doesn't count.
  const current = state && state.userId === userId ? state : null;
  const saved = current?.saved ?? DEFAULT_SETTINGS;
  const settings = draft && draft.userId === userId ? draft.settings : saved;
  const backgrounds = useMemo(() => current?.backgrounds ?? [], [current]);
  const status: Status = userId === undefined ? "loading" : userId === null ? "ready" : !current ? "loading" : current.failed ? "error" : "ready";
  const dirty = settings !== saved && JSON.stringify(settings) !== JSON.stringify(saved);

  // Put the look on the page. While the session is still unknown the pre-paint script has already applied
  // the cached look; when signed out everything returns to the built-in design.
  useEffect(() => {
    if (userId === undefined) return;
    if (userId === null) {
      applyToDocument({}, "default");
      try {
        localStorage.removeItem(APPEARANCE_KEY);
      } catch {
        // Storage unavailable: nothing to clear.
      }
      return;
    }
    if (!current || current.failed) return;
    const { vars, bg } = appearanceVars(settings);
    applyToDocument(vars, bg);
    setTheme(settings.mode);
    try {
      localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ mode: settings.mode, vars, bg }));
    } catch {
      // Private mode: the look still applies, it just isn't remembered for the next load.
    }
  }, [userId, current, settings, setTheme]);

  const preview = useCallback(
    (next: UserSettings | null) => setDraft(next && userId ? { userId, settings: next } : null),
    [userId],
  );

  const save = useCallback(
    async (next: UserSettings) => {
      const result = await settingsApi.save(next);
      setState((prev) => (prev && prev.userId === userId ? { ...prev, saved: result } : prev));
      setDraft(null);
    },
    [userId],
  );

  const setMode = useCallback(
    (mode: ThemeMode) => {
      setTheme(mode);
      if (!userId || !current || current.failed) return; // signed out: local only
      const next = { ...current.saved, mode };
      setState({ ...current, saved: next });
      setDraft((d) => (d ? { ...d, settings: { ...d.settings, mode } } : d));
      settingsApi.save(next).catch(() => notify({ tone: "error", title: "Couldn't save your theme", description: "It will apply until you reload." }));
    },
    [userId, current, setTheme, notify],
  );

  const uploadBackground = useCallback(
    async (image: Blob, name: string) => {
      const info = await settingsApi.upload(image, name);
      setState((prev) => (prev && prev.userId === userId ? { ...prev, backgrounds: [info, ...prev.backgrounds] } : prev));
      return info;
    },
    [userId],
  );

  const deleteBackground = useCallback(
    async (id: string) => {
      await settingsApi.remove(id);
      // The server already switched them to the default if it was in use; mirror that here.
      setState((prev) =>
        prev && prev.userId === userId ? { ...prev, backgrounds: prev.backgrounds.filter((b) => b.id !== id), saved: clearsImage(prev.saved, id) } : prev,
      );
      setDraft((d) => (d ? { ...d, settings: clearsImage(d.settings, id) } : d));
    },
    [userId],
  );

  const tourSeen = current && !current.failed ? current.tourSeen : true;
  const completeTour = useCallback(async () => {
    // Optimistic: the tour closes now; if the request fails it simply offers itself again next sign-in.
    setState((prev) => (prev && prev.userId === userId ? { ...prev, tourSeen: true } : prev));
    await settingsApi.markTourSeen().catch(() => undefined);
  }, [userId]);

  const value = useMemo<AppearanceContextValue>(
    () => ({ settings, saved, backgrounds, status, dirty, preview, save, setMode, uploadBackground, deleteBackground, tourSeen, completeTour }),
    [settings, saved, backgrounds, status, dirty, preview, save, setMode, uploadBackground, deleteBackground, tourSeen, completeTour],
  );
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance(): AppearanceContextValue {
  const ctx = useContext(AppearanceContext);
  if (!ctx) throw new Error("useAppearance must be used inside <AppearanceProvider>");
  return ctx;
}
