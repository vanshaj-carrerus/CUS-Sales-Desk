"use client";

import { useEffect } from "react";
import { ScrollModel } from "@/lib/scrollModel";

/**
 * Smooth, inertial scrolling for the mouse wheel and touchpad: each scroll glides and eases out instead of
 * jumping. Mac and iPhone browsers already scroll this way natively, so it stays out of their way, and it also
 * stays out for touch screens and for people who prefer reduced motion.
 *
 * Only the page's own scrolling is handled. Anything inside that can scroll (a side panel, a long list) keeps its
 * native behaviour, and so do zoom (Ctrl + wheel), sideways scrolling, the keyboard and dragging the scrollbar.
 */
export function SmoothScroll() {
  useEffect(() => {
    const native = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
    if (native || window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const model = new ScrollModel();
    model.sync(window.scrollY);
    /** The position we last scrolled to ourselves, to tell our own scroll events from the user's (keyboard, scrollbar). */
    let applied = window.scrollY;
    let frame = 0;
    let last = 0;

    const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

    const tick = (now: number) => {
      const dt = Math.min(64, now - (last || now));
      last = now;
      const f = model.step(dt);
      if (f.top !== null) {
        applied = f.top;
        // "instant": the page has CSS smooth scrolling, which would otherwise try to animate every one of these steps.
        window.scrollTo({ top: f.top, behavior: "instant" });
      }
      if (f.active) frame = requestAnimationFrame(tick);
      else {
        frame = 0;
        last = 0;
      }
    };
    const start = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    /** Whether something under the pointer can use this wheel event itself (a scrollable panel that isn't at its end). */
    const innerScroller = (from: Element | null, dy: number): boolean => {
      for (let el = from; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (!/(auto|scroll)/.test(style.overflowY) || el.scrollHeight <= el.clientHeight + 1) continue;
        const canScroll = dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
        // At its end it would normally hand the scroll to the page, unless it asked to keep it (overscroll-behavior).
        if (canScroll || style.overscrollBehaviorY !== "auto") return true;
      }
      return false;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      // A modal or side panel locks the page; leave it alone.
      if (document.body.style.overflow === "hidden" || getComputedStyle(document.documentElement).overflowY === "hidden") return;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
      if (dy === 0 || innerScroller(e.target as Element | null, dy)) return;
      e.preventDefault();
      model.wheel(dy, maxScroll());
      start();
    };

    // Keyboard, scrollbar drag, anchors and route changes move the page without us: adopt where it ended up.
    const onScroll = () => {
      if (Math.abs(window.scrollY - applied) > 2) {
        applied = window.scrollY;
        model.sync(window.scrollY);
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
