"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authApi, type Credentials } from "@/lib/reportsRepository";
import { localToday } from "@/lib/dates";
import type { ISODate, Session } from "@/types/sales";

interface SessionContextValue {
  /** `undefined` until the server has been asked, `null` when signed out. */
  session: Session | null | undefined;
  /** The server's idea of today's date (its time zone, not this browser's). Null until first answered. */
  today: ISODate | null;
  /** Throws an error with a user-facing message when the credentials are wrong. */
  signIn: (credentials: Credentials) => Promise<Session>;
  signOut: () => Promise<void>;
  /** For flows where the server has already signed the person in (finishing an invitation). */
  adopt: (session: Session) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const sameSession = (a: Session | null | undefined, b: Session | null) =>
  a === b ||
  (!!a && !!b && a.userId === b.userId && a.role === b.role && a.name === b.name && a.email === b.email && a.allFloors === b.allFloors && a.floorIds.join() === b.floorIds.join());

/** The session lives in an httpOnly cookie the server checks; the client only mirrors who is signed in. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [today, setToday] = useState<ISODate | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = (initial: boolean) =>
      authApi
        .current()
        .then((current) => {
          if (cancelled) return;
          setToday(current.today);
          // Keep the same object when nothing changed so nothing downstream reloads.
          setSession((prev) => (sameSession(prev, current.session) ? prev : current.session));
        })
        .catch(() => {
          if (!cancelled && initial) setSession(null);
        });

    void load(true);
    // Coming back to the tab after a while: the day may have rolled over, or the account may have been disabled.
    const onVisible = () => {
      if (document.visibilityState === "visible") void load(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const signIn = useCallback(async (credentials: Credentials) => {
    const next = await authApi.signIn(credentials);
    setSession(next);
    return next;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await authApi.signOut();
    } finally {
      setSession(null);
    }
  }, []);

  const adopt = useCallback((next: Session) => setSession(next), []);

  const value = useMemo(() => ({ session, today, signIn, signOut, adopt }), [session, today, signIn, signOut, adopt]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}

/** Today's date as the server sees it. Falls back to this browser's date only for the instant before the first answer. */
export function useToday(): ISODate {
  return useSession().today ?? localToday();
}
