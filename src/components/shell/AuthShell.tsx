"use client";

import { useRef, useState, type CSSProperties, type InputHTMLAttributes, type PointerEvent, type ReactNode } from "react";
import { ArrowRight, ChartNoAxesColumn, Eye, EyeOff, FileCheck, LoaderCircle, PhoneCall, Target, UserPlus, type LucideIcon } from "lucide-react";
import { Button, INPUT_CLASS, stagger } from "@/components/ui/primitives";
import { ThemeToggle } from "./ThemeToggle";
import { Logo } from "./AppShell";

/**
 * The frame shared by every signed-out page (sign in, accept invite): an animated brand stage on the left from `lg`
 * up, and the page's own content on the right under the logo and theme toggle.
 */
export function AuthShell({
  children,
  stageTitle,
  stageText,
}: {
  children: ReactNode;
  /** Replaces the stage headline. Defaults to the sign-in copy. */
  stageTitle?: ReactNode;
  stageText?: string;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <BrandStage title={stageTitle} text={stageText} />

      <main className="login-form-side ambient relative flex min-h-screen flex-col overflow-hidden px-6 py-8 sm:px-10">
        {/* Glow for narrow screens, where the brand stage is hidden. */}
        <div aria-hidden className="login-aurora lg:hidden">
          <span className="login-orb login-orb-a" />
          <span className="login-orb login-orb-b" />
        </div>

        <div className="relative z-10 flex items-center justify-between">
          <div className="login-reveal" style={stagger(0)}>
            <Logo />
          </div>
          <div className="login-reveal" style={stagger(0)}>
            <ThemeToggle />
          </div>
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[25rem] flex-1 flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  );
}

/** A labelled input with a leading icon and a focus bar. `reveal` adds a show/hide button for password fields. */
export function AuthField({
  label,
  icon: Icon,
  reveal,
  className,
  ...input
}: { label: string; icon: LucideIcon; reveal?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & { className?: string }) {
  const [shown, setShown] = useState(false);
  const type = reveal && shown ? "text" : input.type;
  return (
    <label className="login-field block">
      <span className="login-field-label mb-1.5 block text-xs font-medium text-ink-muted">{label}</span>
      <span className="relative block">
        <Icon className="login-field-icon pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-faint" />
        <input {...input} type={type} className={`${INPUT_CLASS} h-12 rounded-xl py-0 pl-10 hover:border-line-strong ${reveal ? "pr-11" : ""} ${className ?? ""}`} />
        {reveal ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label={shown ? "Hide password" : "Show password"}
            aria-pressed={shown}
            onClick={() => setShown((v) => !v)}
            className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-faint transition hover:bg-hover hover:text-ink active:scale-90"
          >
            {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        ) : null}
        <span aria-hidden className="login-field-bar" />
      </span>
    </label>
  );
}

export function AuthError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rise-in rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
      {children}
    </p>
  );
}

/** The full-width gradient submit button; shows a spinner and `busyLabel` while `busy`. */
export function AuthSubmit({ children, busy, busyLabel, disabled }: { children: ReactNode; busy: boolean; busyLabel: string; disabled?: boolean }) {
  return (
    <Button type="submit" variant="primary" className="login-submit h-12 w-full rounded-xl text-[15px] shadow-lg shadow-indigo-500/25" disabled={disabled || busy}>
      <span className="login-sheen" aria-hidden />
      {busy ? busyLabel : children}
      {busy ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowRight className="login-arrow size-4" />}
    </Button>
  );
}

/** A small pill above a page title. */
export function AuthBadge({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span
      className="login-reveal mb-5 inline-flex w-fit items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-medium text-accent"
      style={stagger(1)}
    >
      <Icon className="size-3.5" /> {children}
    </span>
  );
}

/* ---------------------------------------------------------------------------------------------------------------
   The brand stage: a dark, animated scene beside the form. Purely decorative (aria-hidden), shown from `lg` up.
   The pointer nudges each layer by a different amount, so the scene has depth.
--------------------------------------------------------------------------------------------------------------- */

const BARS = [
  { lo: 0.25, hi: 0.7, d: "3.4s", del: "0s" },
  { lo: 0.4, hi: 0.95, d: "2.9s", del: "-0.6s" },
  { lo: 0.3, hi: 0.6, d: "3.8s", del: "-1.2s" },
  { lo: 0.5, hi: 1, d: "3.1s", del: "-0.3s" },
  { lo: 0.35, hi: 0.8, d: "3.6s", del: "-1.8s" },
  { lo: 0.45, hi: 0.9, d: "2.7s", del: "-0.9s" },
  { lo: 0.3, hi: 0.75, d: "3.3s", del: "-2.1s" },
  { lo: 0.55, hi: 1, d: "3s", del: "-1.5s" },
  { lo: 0.4, hi: 0.85, d: "3.7s", del: "-0.4s" },
];

const FEATURES: Array<{ icon: LucideIcon; label: string }> = [
  { icon: PhoneCall, label: "Log calls & leads" },
  { icon: ChartNoAxesColumn, label: "Track the team" },
  { icon: FileCheck, label: "Daily reports" },
];

function BrandStage({ title, text }: { title?: ReactNode; text?: string }) {
  const stageRef = useRef<HTMLDivElement>(null);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--px", String((x - 0.5) * 2));
    el.style.setProperty("--py", String((y - 0.5) * 2));
    el.style.setProperty("--mx", `${x * 100}%`);
    el.style.setProperty("--my", `${y * 100}%`);
  };
  const onLeave = () => {
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty("--px", "0");
    el.style.setProperty("--py", "0");
  };

  return (
    <div className="hidden p-3 lg:block">
      <div
        ref={stageRef}
        aria-hidden
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        className="login-stage flex h-full min-h-[40rem] flex-col rounded-[1.75rem] p-10 xl:p-12"
      >
        <div className="login-aurora">
          <span className="login-orb login-orb-a" style={{ opacity: 0.5 }} />
          <span className="login-orb login-orb-b" style={{ opacity: 0.45 }} />
          <span className="login-orb login-orb-c" style={{ opacity: 0.4 }} />
        </div>
        <div className="login-grid" />
        <div className="login-spot" />

        <div className="login-reveal relative z-10 inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white/80 backdrop-blur" style={stagger(1)}>
          <span className="login-ping size-1.5 rounded-full bg-emerald-400" />
          Sales performance, in one place
        </div>

        {/* The scene */}
        <div className="relative z-10 flex flex-1 items-center justify-center py-6">
          <span className="login-ring size-[19rem]" style={{ "--dur": "50s", "--dot": "#a5b4fc" } as CSSProperties} />
          <span className="login-ring size-[27rem]" style={{ "--dur": "80s", "--dot": "#67e8f9", animationDirection: "reverse" } as CSSProperties} />
          <span className="login-ring size-[36rem]" style={{ "--dur": "120s", "--dot": "#c4b5fd" } as CSSProperties} />

          <Parallax depth={5}>
            <div className="login-pop w-[17.5rem]" style={stagger(0)}>
              <div className="login-glass rounded-2xl p-4">
                <div className="flex items-center justify-between">
                  <div className="flex gap-1.5">
                    <span className="size-2 rounded-full bg-white/25" />
                    <span className="size-2 rounded-full bg-white/25" />
                    <span className="size-2 rounded-full bg-white/25" />
                  </div>
                  <span className="h-1.5 w-12 rounded-full bg-white/20" />
                </div>

                <div className="mt-4 flex items-center gap-3.5">
                  <svg viewBox="0 0 64 64" className="size-16 shrink-0 -rotate-90">
                    <circle cx="32" cy="32" r="26" fill="none" stroke="rgb(255 255 255 / 0.12)" strokeWidth="6" />
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke="url(#login-gauge-grad)"
                      strokeWidth="6"
                      strokeLinecap="round"
                      pathLength={100}
                      className="login-gauge"
                    />
                    <defs>
                      <linearGradient id="login-gauge-grad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#818cf8" />
                        <stop offset="1" stopColor="#22d3ee" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div className="flex-1 space-y-2">
                    <span className="block h-2.5 w-3/4 rounded-full bg-white/70" />
                    <span className="block h-2 w-full rounded-full bg-white/20" />
                    <span className="block h-2 w-1/2 rounded-full bg-white/20" />
                  </div>
                </div>

                <svg viewBox="0 0 240 64" className="mt-4 h-16 w-full overflow-visible" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="login-area-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#818cf8" stopOpacity="0.45" />
                      <stop offset="1" stopColor="#818cf8" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d="M0 52 C30 48 40 30 70 34 S115 54 145 28 S200 14 240 6 V64 H0 Z" fill="url(#login-area-grad)" className="login-area" />
                  <path
                    d="M0 52 C30 48 40 30 70 34 S115 54 145 28 S200 14 240 6"
                    fill="none"
                    stroke="#a5b4fc"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    pathLength={1}
                    className="login-line"
                  />
                </svg>

                <div className="mt-3 flex h-12 items-end gap-1.5">
                  {BARS.map((b, i) => (
                    <span
                      key={i}
                      className="login-bar h-full flex-1 rounded-t-[3px] bg-gradient-to-t from-indigo-500/60 to-cyan-300/80"
                      style={{ "--lo": b.lo, "--hi": b.hi, "--bd": b.d, "--bdel": b.del } as CSSProperties}
                    />
                  ))}
                </div>
              </div>
            </div>
          </Parallax>

          <Chip icon={PhoneCall} tone="emerald" label="Call logged" className="top-[8%] left-[2%]" depth={16} i={1} fd="6s" fdel="0s" />
          <Chip icon={UserPlus} tone="cyan" label="New lead" className="top-[20%] right-[0%]" depth={22} i={2} fd="7s" fdel="-2s" />
          <Chip icon={FileCheck} tone="indigo" label="Report submitted" className="bottom-[14%] left-[0%]" depth={20} i={3} fd="6.5s" fdel="-1s" />
          <Chip icon={Target} tone="amber" label="Target on track" className="right-[3%] bottom-[6%]" depth={14} i={4} fd="7.5s" fdel="-3.5s" />
        </div>

        <div className="relative z-10">
          <h2 className="login-reveal !text-white text-4xl leading-[1.1] font-semibold tracking-tight xl:text-5xl" style={stagger(3)}>
            {title ?? (
              <>
                Every call. Every lead.
                <br />
                <span className="login-shine-text">One desk.</span>
              </>
            )}
          </h2>
          <p className="login-reveal mt-4 max-w-md text-sm leading-relaxed text-white/65" style={stagger(4)}>
            {text ?? "Log your day in minutes and watch the whole team's momentum build."}
          </p>
          <ul className="login-reveal mt-6 flex flex-wrap gap-2.5" style={stagger(5)}>
            {FEATURES.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-2 rounded-full border border-white/12 bg-white/6 px-3 py-1.5 text-xs text-white/80">
                <Icon className="size-3.5 text-indigo-300" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function Parallax({ depth, className, children }: { depth: number; className?: string; children: ReactNode }) {
  return (
    <div className={`login-par ${className ?? ""}`} style={{ "--d": depth } as CSSProperties}>
      {children}
    </div>
  );
}

const TONES = {
  emerald: "bg-emerald-400/20 text-emerald-300",
  cyan: "bg-cyan-400/20 text-cyan-300",
  indigo: "bg-indigo-400/25 text-indigo-200",
  amber: "bg-amber-400/20 text-amber-300",
} as const;

function Chip({
  icon: Icon,
  label,
  tone,
  className,
  depth,
  i,
  fd,
  fdel,
}: {
  icon: LucideIcon;
  label: string;
  tone: keyof typeof TONES;
  className: string;
  depth: number;
  i: number;
  fd: string;
  fdel: string;
}) {
  return (
    <Parallax depth={depth} className={`absolute ${className}`}>
      <div className="login-pop" style={stagger(i)}>
        <div className="login-glass login-chip-float flex items-center gap-2.5 rounded-xl py-2 pr-3.5 pl-2" style={{ "--fd": fd, "--fdel": fdel } as CSSProperties}>
          <span className={`flex size-7 items-center justify-center rounded-lg ${TONES[tone]}`}>
            <Icon className="size-4" />
          </span>
          <span className="text-xs font-medium whitespace-nowrap text-white/90">{label}</span>
        </div>
      </div>
    </Parallax>
  );
}
