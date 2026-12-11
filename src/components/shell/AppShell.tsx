"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LogOut, Settings } from "lucide-react";
import { Avatar, cn } from "@/components/ui/primitives";
import { useReports } from "@/hooks/useReports";
import { useSession } from "@/hooks/useSession";
import { canAccess, homeFor, navFor, type NavItem } from "@/lib/access";
import { initialsFor } from "@/lib/employees";
import { ROLE_LABEL } from "@/lib/permissions";
import { TourProvider } from "@/components/tour/TourProvider";
import { AppLoader } from "./AppLoader";
import { ThemeToggle } from "./ThemeToggle";
import Image from "next/image";

/** Single-word names for the phone-sized bottom bar, where five full labels won't fit on one line. */
const MOBILE_NAV_LABEL: Record<string, string> = {
  "/reports": "Reports",
  "/calling": "Calling",
  "/lead-generation": "Leads",
};

/** Shows /public/assets/logo.png; until that file exists the lettered badge stands in. */
export function Logo({ href = "/" }: { href?: string }) {
  const [hasImage, setHasImage] = useState(true);
  return (
    <Link href={href} className="flex min-w-0 items-center gap-2.5">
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
          className="h-8 w-auto max-w-[140px] shrink-0 object-contain"
        />
      ) : (
        <Image height={40} width={40} alt="cus-logo" src={"/assets/favicon.png"} />
      )}
      <span className="truncate text-[15px] font-semibold tracking-tight text-ink">
        CUS Sales Desk
      </span>
    </Link>
  );
}

/**
 * The sidebar links, with one highlight that slides from the previous page's link to the new one when you navigate,
 * rather than each link lighting up on its own. It's a single element placed by measuring the current link.
 */
function SidebarNav({ items, pathname }: { items: readonly NavItem[]; pathname: string }) {
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const placedOnce = useRef(false);

  useLayoutEffect(() => {
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!nav || !pill) return;

    const place = () => {
      const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) {
        pill.style.opacity = "0"; // e.g. on Settings, which isn't one of these links
        return;
      }
      pill.style.opacity = "1";
      pill.style.height = `${active.offsetHeight}px`;
      pill.style.transform = `translateY(${active.offsetTop}px)`;
    };
    place();

    // The first placement appears in position; only later moves slide.
    if (!placedOnce.current) {
      placedOnce.current = true;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() => {
        pill.style.transition = reduce
          ? "none"
          : "transform 420ms cubic-bezier(0.22, 1, 0.36, 1), height 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease";
      });
    }

    // Keep it lined up if the sidebar is resized or its text reflows.
    const observer = new ResizeObserver(place);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [pathname, items]);

  return (
    <nav ref={navRef} aria-label="Primary" className="relative flex flex-col gap-1">
      <span
        ref={pillRef}
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 rounded-xl bg-accent/12 before:absolute before:top-2.5 before:bottom-2.5 before:left-0 before:w-[3px] before:rounded-full before:bg-accent"
        style={{ opacity: 0, transition: "none" }}
      />
      {items.map((item) => {
        const active = pathname === item.href;
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            data-tour={`nav-${item.href.slice(1)}`}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 transition",
              active ? "text-ink" : "text-ink-muted hover:bg-hover hover:text-ink",
            )}
          >
            <Icon className={cn("size-[18px] transition-transform group-hover:translate-x-0.5", active ? "text-accent" : "text-ink-faint group-hover:text-ink-muted")} />
            <span className="flex-1">
              <span className="block text-sm font-medium leading-tight">{item.label}</span>
              <span className="block text-xs text-ink-faint">{item.hint}</span>
            </span>
          </Link>
        );
      })}
    </nav>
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
    // Not known yet, on the way to the sign-in page, or on the way to a page this role may open: never an empty frame.
    return <AppLoader label={session === undefined ? "Checking your session…" : session === null ? "Taking you to sign in…" : "Opening your workspace…"} />;
  }

  const nav = navFor(session);
  const employee = getEmployee(session.userId);
  const displayName = session.name;
  const subtitle = ROLE_LABEL[session.role];

  const handleSignOut = () => {
    void signOut().then(() => router.replace("/"));
  };

  return (
    <TourProvider>
      <div className="ambient fade-in min-h-screen">
        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-[var(--sidebar-bg,color-mix(in_srgb,var(--surface)_80%,transparent))] [backdrop-filter:blur(var(--sidebar-blur,8px))] p-4 lg:flex">
          <div className="px-2 pt-1 pb-6">
            <Logo href={homeFor(session)} />
          </div>
          <SidebarNav items={nav} pathname={pathname} />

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
              data-tour="settings"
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
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-[var(--sidebar-bg,color-mix(in_srgb,var(--surface)_80%,transparent))] [backdrop-filter:blur(var(--sidebar-blur,8px))] px-3 py-2.5 sm:px-4 sm:py-3 lg:hidden">
          <Logo href={homeFor(session)} />
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <Link
              href="/settings"
              data-tour="settings"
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

        <main className="min-w-0 px-4 py-5 pb-28 sm:px-6 sm:py-6 lg:ml-64 lg:px-10 lg:py-9 lg:pb-12">
          {/* Keyed by route so each page eases in when you navigate. */}
          <div key={pathname} className="page-in mx-auto max-w-7xl min-w-0">
            {children}
          </div>
        </main>

        {/* Mobile bottom navigation */}
        <nav
          aria-label="Primary"
          style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
          className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-[var(--sidebar-bg,color-mix(in_srgb,var(--surface)_80%,transparent))] [backdrop-filter:blur(var(--sidebar-blur,8px))] px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-2 lg:hidden"
        >
          {nav.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            const shortLabel = MOBILE_NAV_LABEL[item.href];
            return (
              <Link
                key={item.href}
                data-tour={`nav-${item.href.slice(1)}`}
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-label={shortLabel ? item.label : undefined}
                className={cn(
                  "group flex min-w-0 flex-col items-center gap-1 rounded-lg px-0.5 py-1 text-[11px] leading-none font-medium transition",
                  active ? "text-accent" : "text-ink-faint hover:text-ink",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                    active ? "bg-accent/15" : "group-hover:bg-hover",
                  )}
                >
                  <Icon className="size-5" />
                </span>
                <span className="max-w-full truncate">
                  {shortLabel ? (
                    <>
                      <span className="sm:hidden">{shortLabel}</span>
                      <span className="max-sm:hidden">{item.label}</span>
                    </>
                  ) : (
                    item.label
                  )}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </TourProvider>
  );
}
