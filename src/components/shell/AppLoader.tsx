"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, RotateCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/primitives";

/** How long the loader may run before it offers a way out. */
const SLOW_AFTER_MS = 5000;

/** Drops anything the browser cached for this site (Cache Storage), then loads the page again from the server. */
async function hardReload() {
  try {
    if ("caches" in window) await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
  } catch {
    // Not available (private mode, blocked): a plain reload is still fine.
  }
  window.location.reload();
}

/**
 * Full-screen loader for the moments before we know who is looking: the app asks the server for the session, and
 * only then shows the sign-in page or the signed-in screens. Fades in after a short delay (see globals.css), so a
 * quick answer never flickers.
 */
export function AppLoader({ label = "Getting things ready…" }: { label?: string }) {
  const [hasImage, setHasImage] = useState(true);
  const [slow, setSlow] = useState(false);
  const [reloading, setReloading] = useState(false);

  // Counts from when the loader appears, however its label changes while it is up.
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="app-loader" role="status" aria-live="polite" aria-label={label}>
      <div aria-hidden className="app-loader-grid" />
      <div className="app-loader-stage">
        <div aria-hidden className="app-loader-mark">
          <span className="app-loader-halo" />
          <span className="app-loader-orbit" />
          <span className="app-loader-arc" />
          <span className="app-loader-badge">
            {hasImage ? (
              // eslint-disable-next-line @next/next/no-img-element -- a small static brand asset
              <img
                src="/assets/favicon.png"
                alt=""
                ref={(img) => {
                  // The error can fire before React attaches onError during hydration, so check the finished load too.
                  if (img?.complete && img.naturalWidth === 0) setHasImage(false);
                }}
                onError={() => setHasImage(false)}
                className="size-10 object-contain"
              />
            ) : (
              <Sparkles className="size-7 text-accent" />
            )}
          </span>
        </div>
        <p className="app-loader-title">CUS Sales Desk</p>
        <p className="app-loader-caption">{label}</p>
        <span aria-hidden className="app-loader-bar" />

        {/* Out of the flow, so the loader above doesn't shift when it appears. */}
        {slow ? (
          <div className="rise-in absolute top-full mt-6 flex w-72 max-w-[85vw] flex-col items-center gap-3">
            <p className="text-sm text-ink-muted">This is taking longer than usual. You can try loading it again.</p>
            <Button
              variant="primary"
              disabled={reloading}
              onClick={() => {
                setReloading(true);
                void hardReload();
              }}
            >
              {reloading ? <LoaderCircle className="size-4 animate-spin" /> : <RotateCw className="size-4" />}
              {reloading ? "Reloading…" : "Reload"}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
