"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LogOut, Settings } from "lucide-react";
import { Avatar, cn } from "@/components/ui/primitives";
import { useReports } from "@/hooks/useReports";
import { useSession } from "@/hooks/useSession";
import { NAV_BY_ROLE, canAccess, homeFor } from "@/lib/access";
import { initialsFor } from "@/lib/employees";
import { ThemeToggle } from "./ThemeToggle";

/** Shows /public/assets/logo.png; until that file exists the lettered badge stands in. */
export function Logo({ href = "/" }: { href?: string }) {
  const [hasImage, setHasImage] = useState(true);
  return (
    <Link href={href} className="flex items-center gap-2.5">
      {hasImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- a static brand asset of unknown size; next/image needs fixed dimensions
        <img
          src="/assets/logo.png"
          alt=""
          ref={(img) => {
            // The error can fire before React attaches onError during hydration, so check the finished load too.
            if (img?.complete && img.naturalWidth === 0) setHasImage(false);
          }}
          onError={() => setHasImage(false)}
          className="h-8 w-auto max-w-[140px] object-contain"
        />
      ) : (
        <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-bold text-white shadow-lg shadow-indigo-500/30">
          C
        </span>
      )}
      <span className="text-[15px] font-semibold tracking-tight text-ink">
        CUS <span className="text-ink-muted">Sales Desk</span>
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, signOut } = useSession();
  const { getEmployee } = useReports();

  const allowed = session ? canAccess(session, pathname) : false;

  useEffect(() => {
    if (session === null) router.replace("/");
    else if (session && !canAccess(session, pathname)) router.replace(homeFor(session));
  }, [session, pathname, router]);

  if (!session || !allowed) {
    return <div className="min-h-screen" aria-busy />;
  }

  const nav = NAV_BY_ROLE[session.role];
  const employee = getEmployee(session.userId);
  const displayName = session.name;
  const subtitle = session.role === "admin" ? "Admin" : "Employee";

  const handleSignOut = () => {
    void signOut().then(() => router.replace("/"));
  };

  return (
    <div className="ambient min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-[var(--sidebar-bg,color-mix(in_srgb,var(--surface)_80%,transparent))] [backdrop-filter:blur(var(--sidebar-blur,8px))] p-4 lg:flex">
        <div className="px-2 pt-1 pb-6">
          <Logo href={homeFor(session)} />
        </div>
        <nav aria-label="Primary" className="flex flex-col gap-1">
          {nav.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex items-center gap-3 rounded-xl px-3 py-2.5 transition",
                  active ? "bg-accent/12 text-ink" : "text-ink-muted hover:bg-hover hover:text-ink",
                )}
              >
                <Icon className={cn("size-[18px]", active ? "text-accent" : "text-ink-faint group-hover:text-ink-muted")} />
                <span className="flex-1">
                  <span className="block text-sm font-medium leading-tight">{item.label}</span>
                  <span className="block text-xs text-ink-faint">{item.hint}</span>
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2">
          <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas/50 p-3">
            {employee ? (
              <Avatar rep={employee} />
            ) : (
              <span className="flex size-9 items-center justify-center rounded-full bg-accent-strong text-xs font-semibold text-white">
                {initialsFor(session.name)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{displayName}</p>
              <p className="truncate text-xs text-ink-faint">{subtitle}</p>
            </div>
            <ThemeToggle />
          </div>
          <Link
            href="/settings"
            aria-current={pathname === "/settings" ? "page" : undefined}
            className={cn(
              "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition hover:bg-hover hover:text-ink",
              pathname === "/settings" ? "text-ink" : "text-ink-muted",
            )}
          >
            <Settings className="size-4" /> Settings
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink-muted transition hover:bg-hover hover:text-ink"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-[var(--sidebar-bg,color-mix(in_srgb,var(--surface)_80%,transparent))] [backdrop-filter:blur(var(--sidebar-blur,8px))] px-4 py-3 lg:hidden">
        <Logo href={homeFor(session)} />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/settings"
            aria-label="Settings"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-line text-ink-muted transition hover:bg-hover hover:text-ink"
          >
            <Settings className="size-4" />
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-line text-ink-muted transition hover:bg-hover hover:text-ink"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </header>

      <main className="px-4 py-6 pb-28 sm:px-6 lg:ml-64 lg:px-10 lg:py-9 lg:pb-12">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Primary"
        style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-[var(--sidebar-bg,color-mix(in_srgb,var(--surface)_80%,transparent))] [backdrop-filter:blur(var(--sidebar-blur,8px))] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        {nav.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium transition",
                active ? "text-accent" : "text-ink-faint hover:text-ink",
              )}
            >
              <Icon className="size-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
