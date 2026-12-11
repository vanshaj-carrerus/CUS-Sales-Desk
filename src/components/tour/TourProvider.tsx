"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Info, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { useAppearance } from "@/hooks/useAppearance";
import { useSession } from "@/hooks/useSession";
import { tourSteps, type TourStep } from "@/lib/tour";

interface TourContextValue {
  /** Starts the tour from the beginning (also used by the "Take the tour" button in Settings). */
  start: () => void;
}

const TourContext = createContext<TourContextValue | null>(null);

export function useTour(): TourContextValue {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error("useTour must be used inside <TourProvider>");
  return ctx;
}

interface Run {
  steps: TourStep[];
  /** Page to return to afterwards, so replaying from Settings brings you back to Settings. */
  returnTo: string;
}

/** The first element for this step that is actually on screen (the sidebar and the mobile bar both carry nav targets). */
function findTarget(name: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

const SPOT_PADDING = 8;
const POPOVER_GAP = 14;
const EDGE = 12;
const LOCATE_TIMEOUT_MS = 3000;
/** How long the spotlight and popover glide to a new target before they simply track it. */
const GLIDE_MS = 500;
const GLIDE_SPOT = "top .32s cubic-bezier(.22,1,.36,1), left .32s cubic-bezier(.22,1,.36,1), width .32s cubic-bezier(.22,1,.36,1), height .32s cubic-bezier(.22,1,.36,1)";
const GLIDE_POP = "top .32s cubic-bezier(.22,1,.36,1), left .32s cubic-bezier(.22,1,.36,1)";

export function TourProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const { status, tourSeen, completeTour } = useAppearance();
  const router = useRouter();
  const pathname = usePathname();
  const [run, setRun] = useState<Run | null>(null);
  const autoStarted = useRef(false);

  const start = useCallback(() => {
    if (!session) return;
    setRun({ steps: tourSteps(session.role, session.name, !!session.owner), returnTo: pathname });
  }, [session, pathname]);

  const finish = useCallback(() => {
    if (!run) return;
    void completeTour();
    setRun(null);
    if (pathname !== run.returnTo) router.push(run.returnTo);
  }, [run, completeTour, pathname, router]);

  // First sign-in: begin by itself once the page has settled. Skipping or finishing records it, so this happens once.
  useEffect(() => {
    if (autoStarted.current || !session || status !== "ready" || tourSeen) return;
    autoStarted.current = true;
    setTimeout(start, 800);
  }, [session, status, tourSeen, start]);

  const value = useMemo(() => ({ start }), [start]);

  return (
    <TourContext.Provider value={value}>
      {children}
      {run ? <TourOverlay steps={run.steps} onFinish={finish} /> : null}
    </TourContext.Provider>
  );
}

function TourOverlay({ steps, onFinish }: { steps: TourStep[]; onFinish: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState(0);
  /** Id of the step whose target has been found, so the popover only appears once there's something to point at. */
  const [located, setLocated] = useState<string | null>(null);
  const direction = useRef<1 | -1>(1);
  const spotRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLSpanElement>(null);

  const step = steps[index];
  const ready = !step.target || located === step.id;
  const isFirst = index === 0;
  const isLast = index === steps.length - 1;
  const centred = !step.target;
  const Icon = step.icon;

  const go = useCallback(
    (delta: 1 | -1) => {
      direction.current = delta;
      const next = index + delta;
      if (next >= steps.length) onFinish();
      else if (next >= 0) setIndex(next);
    },
    [index, steps.length, onFinish],
  );

  // Take the person to the step's page, then wait for its target to appear (skipping the step if it never does).
  useEffect(() => {
    if (!step.target) return;
    if (step.path && pathname !== step.path) router.push(step.path);
    const started = Date.now();
    const timer = setInterval(() => {
      if (step.path && window.location.pathname !== step.path) return;
      const el = findTarget(step.target!);
      if (el) {
        clearInterval(timer);
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
        setLocated(step.id);
      } else if (Date.now() - started > LOCATE_TIMEOUT_MS) {
        clearInterval(timer);
        go(direction.current);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [step, pathname, router, go]);

  // Keep the spotlight, popover and arrow glued to the target while the page scrolls or resizes. The spotlight and
  // popover glide to each new target; once settled they follow with no easing so they never lag behind a scroll.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const settledAt = performance.now();
    let frame = 0;
    const tick = () => {
      const spot = spotRef.current;
      const pop = popRef.current;
      const arrow = arrowRef.current;
      if (spot && pop && arrow) {
        const glide = !reduce && performance.now() - settledAt < GLIDE_MS;
        spot.style.transition = glide ? GLIDE_SPOT : "none";
        pop.style.transition = glide ? GLIDE_POP : "none";

        const el = step.target && ready ? findTarget(step.target) : null;
        const rect = el?.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        if (rect) {
          spot.style.top = `${rect.top - SPOT_PADDING}px`;
          spot.style.left = `${rect.left - SPOT_PADDING}px`;
          spot.style.width = `${rect.width + SPOT_PADDING * 2}px`;
          spot.style.height = `${rect.height + SPOT_PADDING * 2}px`;
        } else {
          // No target: a zero-size spotlight in the middle still casts the dimming shadow over the whole page.
          spot.style.top = `${vh / 2}px`;
          spot.style.left = `${vw / 2}px`;
          spot.style.width = "0px";
          spot.style.height = "0px";
        }

        const w = pop.offsetWidth;
        const h = pop.offsetHeight;
        let top: number;
        let left: number;
        let side: "below" | "above" | "none" = "none";
        if (rect) {
          const below = rect.bottom + SPOT_PADDING + POPOVER_GAP;
          const above = rect.top - SPOT_PADDING - POPOVER_GAP - h;
          if (below + h + EDGE <= vh) {
            top = below;
            side = "below";
          } else if (above >= EDGE) {
            top = above;
            side = "above";
          } else {
            // A big card (the report form) may leave no room either side: tuck the popover inside its bottom edge.
            top = vh - h - EDGE;
          }
          left = rect.left + rect.width / 2 - w / 2;
        } else {
          top = (vh - h) / 2;
          left = (vw - w) / 2;
        }
        top = Math.max(EDGE, Math.min(top, vh - h - EDGE));
        left = Math.max(EDGE, Math.min(left, vw - w - EDGE));
        pop.style.top = `${top}px`;
        pop.style.left = `${left}px`;

        // The arrow points at the middle of the target, kept clear of the popover's rounded corners.
        arrow.dataset.side = side;
        if (rect) arrow.style.left = `${Math.max(24, Math.min(rect.left + rect.width / 2 - left, w - 24)) - 6}px`;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [step, ready]);

  useEffect(() => {
    if (ready) popRef.current?.focus({ preventScroll: true });
  }, [ready, step.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFinish();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go, onFinish]);

  const widthClass = step.fields
    ? "w-[min(28rem,calc(100vw-1.5rem))]"
    : centred
      ? "w-[min(24rem,calc(100vw-1.5rem))]"
      : "w-[min(23rem,calc(100vw-1.5rem))]";

  return (
    <div className="fixed inset-0 z-[100]" role="presentation">
      {/* Swallows clicks so nothing underneath is pressed while the tour is open. */}
      <div className="absolute inset-0" aria-hidden />
      <div
        ref={spotRef}
        aria-hidden
        className="pointer-events-none fixed rounded-xl"
        style={{
          opacity: step.target && !ready ? 0 : 1,
          boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.62), 0 0 0 2px var(--accent), 0 0 0 7px color-mix(in srgb, var(--accent) 28%, transparent)",
        }}
      />
      <div
        ref={popRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        className={`fixed outline-none ${widthClass}`}
        style={{ visibility: ready ? "visible" : "hidden" }}
      >
        {/* Re-keyed per step so each one eases in. */}
        <div
          key={`${step.id}:${ready}`}
          className="rise-in relative flex max-h-[calc(100vh-1.5rem)] flex-col overflow-hidden rounded-2xl border border-line-strong bg-elevated text-ink shadow-2xl"
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-4">
            <div className={centred ? "flex flex-col items-center text-center" : "flex items-start gap-3"}>
              <span className={`flex shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent ${centred ? "mb-3 size-12" : "size-10"}`}>
                <Icon className={centred ? "size-6" : "size-5"} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold tracking-wide text-ink-faint uppercase">
                  Step {index + 1} of {steps.length}
                </p>
                <h2 id="tour-title" className="text-lg leading-tight font-semibold tracking-tight">
                  {step.title}
                </h2>
              </div>
              {centred ? null : (
                <button
                  type="button"
                  onClick={onFinish}
                  aria-label="Skip tour"
                  title="Skip tour"
                  className="-mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-faint transition hover:bg-hover hover:text-ink"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>

            <p id="tour-body" className="mt-3 text-sm leading-relaxed text-ink-muted">
              {step.body}
            </p>

            {step.fields ? (
              <ul className="mt-3 space-y-2.5 rounded-xl border border-line bg-canvas/50 p-3.5 text-sm leading-snug">
                {step.fields.map((f) => (
                  <li key={f.name} className="flex gap-2.5">
                    <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                    <p>
                      <span className="font-semibold text-ink">{f.name}</span> <span className="text-ink-muted">{f.text}</span>
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}

            {step.note ? (
              <p className="mt-3 flex gap-2 rounded-xl border border-accent/25 bg-accent/10 px-3 py-2.5 text-sm leading-relaxed text-ink">
                <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                <span>{step.note}</span>
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-5 py-3.5">
            <div className="flex items-center gap-1.5 max-[420px]:hidden" aria-hidden>
              {steps.map((s, i) => (
                <span
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all ${i === index ? "w-5 bg-accent" : i < index ? "w-1.5 bg-accent/50" : "w-1.5 bg-line-strong"}`}
                />
              ))}
            </div>
            <div className="flex shrink-0 gap-2 max-[420px]:w-full max-[420px]:[&>*]:flex-1">
              {isFirst ? (
                <Button variant="ghost" onClick={onFinish}>
                  Skip
                </Button>
              ) : (
                <Button onClick={() => go(-1)}>
                  <ArrowLeft className="size-4" /> Back
                </Button>
              )}
              <Button variant="primary" onClick={() => go(1)}>
                {isLast ? (
                  <>
                    Finish <Check className="size-4" />
                  </>
                ) : (
                  <>
                    {isFirst ? "Start tour" : "Next"} <ArrowRight className="size-4" />
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Pointer towards the highlighted item; hidden when the popover isn't beside it. */}
        <span
          ref={arrowRef}
          data-side="none"
          aria-hidden
          className="absolute z-10 hidden size-3 rotate-45 border border-line-strong bg-elevated data-[side=above]:-bottom-1.5 data-[side=above]:block data-[side=above]:border-t-0 data-[side=above]:border-l-0 data-[side=below]:-top-1.5 data-[side=below]:block data-[side=below]:border-r-0 data-[side=below]:border-b-0"
        />
      </div>
    </div>
  );
}
