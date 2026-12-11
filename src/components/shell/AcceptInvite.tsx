"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, CircleAlert, KeyRound, Lock, MailCheck, PartyPopper, ShieldCheck } from "lucide-react";
import { Button, stagger } from "@/components/ui/primitives";
import { useSession } from "@/hooks/useSession";
import { homeFor } from "@/lib/access";
import { inviteApi, type InvitePreview } from "@/lib/reportsRepository";
import { AuthBadge, AuthError, AuthField, AuthShell, AuthSubmit } from "./AuthShell";

const RESEND_SECONDS = 60;
const CODE_LENGTH = 6;

type Phase =
  | { kind: "loading" }
  | { kind: "invalid"; message: string }
  | { kind: "password"; invite: InvitePreview }
  | { kind: "verify"; invite: InvitePreview; notice: string | null };

/** 0 (nothing typed) to 4. Only a hint for the person; the server enforces the real rules. */
function passwordStrength(pw: string): { score: number; label: string } {
  if (!pw) return { score: 0, label: "" };
  if (pw.length < 8) return { score: 1, label: "Too short" };
  let score = 1;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw) && /\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return { score, label: ["", "Weak", "Okay", "Good", "Strong"][score] };
}

const METER_COLOR = ["", "bg-danger", "bg-warn", "bg-info", "bg-positive"] as const;

export function AcceptInvite() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const { adopt } = useSession();

  const [phase, setPhase] = useState<Phase>(token ? { kind: "loading" } : { kind: "invalid", message: "This invitation link isn't valid. Ask your admin for a new one." });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    inviteApi
      .preview(token)
      .then((invite) => {
        if (!cancelled) setPhase(invite.step === "verify" ? { kind: "verify", invite, notice: "Enter the code we emailed you, or request a new one." } : { kind: "password", invite });
      })
      .catch((err: unknown) => {
        if (!cancelled) setPhase({ kind: "invalid", message: err instanceof Error ? err.message : "This invitation link isn't valid." });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const strength = passwordStrength(password);
  const passwordError =
    password.length > 0 && password.length < 8 ? "Use at least 8 characters." : confirm.length > 0 && confirm !== password ? "The passwords don't match." : null;
  const passwordsMatch = confirm.length > 0 && confirm === password;

  const submitPassword = (event: FormEvent) => {
    event.preventDefault();
    if (phase.kind !== "password" || passwordError || !password || confirm !== password) return;
    const { invite } = phase;
    void run(async () => {
      const result = await inviteApi.accept(token, password);
      setPassword("");
      setConfirm("");
      setCooldown(RESEND_SECONDS);
      setPhase({
        kind: "verify",
        invite,
        notice: result.emailSent ? `We sent a 6-digit code to ${result.email}.` : "We couldn't send the code just now. Use “Send a new code” in a moment.",
      });
    });
  };

  const submitCode = (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== CODE_LENGTH) return;
    void run(async () => {
      const session = await inviteApi.verify(token, code);
      adopt(session);
      router.replace(homeFor(session));
    });
  };

  const resend = () =>
    void run(async () => {
      await inviteApi.resendCode(token);
      setCode("");
      setCooldown(RESEND_SECONDS);
      setPhase((p) => (p.kind === "verify" ? { ...p, notice: "A new code is on its way." } : p));
    });

  const step = phase.kind === "verify" ? 2 : 1;

  return (
    <AuthShell
      stageTitle={
        <>
          Your desk is ready.
          <br />
          <span className="login-shine-text">Let&apos;s get you in.</span>
        </>
      }
      stageText="Set a password, confirm your email with a quick code, and you're straight into the team's numbers."
    >
      {phase.kind === "loading" ? (
        <div className="space-y-4" aria-busy aria-label="Loading your invitation">
          <div className="h-7 w-28 skeleton rounded-full" />
          <div className="h-9 w-3/4 skeleton rounded-lg" />
          <div className="h-4 w-full skeleton rounded" />
          <div className="mt-8 h-12 skeleton rounded-xl" />
          <div className="h-12 skeleton rounded-xl" />
          <div className="h-12 skeleton rounded-xl" />
        </div>
      ) : null}

      {phase.kind === "invalid" ? (
        <div className="fade-in">
          <span className="login-reveal flex size-14 items-center justify-center rounded-2xl border border-danger/30 bg-danger/10 text-danger" style={stagger(1)}>
            <CircleAlert className="size-7" />
          </span>
          <h1 className="login-reveal mt-6 text-[1.65rem] leading-tight font-semibold tracking-tight text-ink" style={stagger(2)}>
            Can&apos;t open this invitation
          </h1>
          <p role="alert" className="login-reveal mt-2 text-sm leading-relaxed text-ink-muted" style={stagger(3)}>
            {phase.message}
          </p>
          <div className="login-reveal mt-8" style={stagger(4)}>
            <Button variant="primary" className="login-submit h-12 w-full rounded-xl text-[15px]" onClick={() => router.push("/")}>
              <span className="login-sheen" aria-hidden />
              Go to sign in
            </Button>
          </div>
        </div>
      ) : null}

      {phase.kind === "password" || phase.kind === "verify" ? <Steps current={step} /> : null}

      {phase.kind === "password" ? (
        <div className="fade-in" key="password">
          <AuthBadge icon={PartyPopper}>You&apos;re invited</AuthBadge>
          <h1 className="login-reveal login-title text-[1.85rem] leading-tight font-semibold tracking-tight" style={stagger(2)}>
            Welcome, {phase.invite.name}
          </h1>
          <p className="login-reveal mt-2 text-sm leading-relaxed text-ink-muted" style={stagger(3)}>
            Choose a password for <span className="font-medium text-ink">{phase.invite.email}</span>. We&apos;ll then email a code to confirm it&apos;s you.
          </p>

          <div className={`login-reveal mt-8 ${error ? "login-shake" : ""}`} style={stagger(4)}>
            <form className="space-y-5" onSubmit={submitPassword}>
              <div>
                <AuthField
                  label="New password"
                  icon={Lock}
                  reveal
                  type="password"
                  autoComplete="new-password"
                  required
                  value={password}
                  disabled={busy}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <div className="mt-2.5 flex items-center gap-3" aria-live="polite">
                  <div className="flex flex-1 gap-1.5" aria-hidden>
                    {[1, 2, 3, 4].map((n) => (
                      <span key={n} className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                        <span
                          className={`block h-full origin-left rounded-full transition-transform duration-300 ${METER_COLOR[Math.max(strength.score, 1)]} ${strength.score >= n ? "scale-x-100" : "scale-x-0"}`}
                        />
                      </span>
                    ))}
                  </div>
                  <span className="w-16 text-right text-xs font-medium text-ink-muted">{strength.label || "8+ characters"}</span>
                </div>
              </div>

              <div>
                <AuthField
                  label="Confirm password"
                  icon={ShieldCheck}
                  reveal
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirm}
                  disabled={busy}
                  onChange={(e) => setConfirm(e.target.value)}
                />
                {passwordsMatch ? (
                  <p className="rise-in mt-2 flex items-center gap-1.5 text-xs font-medium text-positive">
                    <Check className="size-3.5" /> Passwords match
                  </p>
                ) : null}
              </div>

              {passwordError || error ? <AuthError>{passwordError ?? error}</AuthError> : null}
              <AuthSubmit busy={busy} busyLabel="Saving…" disabled={!password || confirm !== password || password.length < 8}>
                Continue
              </AuthSubmit>
            </form>
          </div>
        </div>
      ) : null}

      {phase.kind === "verify" ? (
        <div className="fade-in" key="verify">
          <span className="login-reveal mb-5 flex size-14 items-center justify-center rounded-2xl border border-accent/30 bg-accent/10 text-accent" style={stagger(1)}>
            <MailCheck className="size-7" />
          </span>
          <h1 className="login-reveal login-title text-[1.85rem] leading-tight font-semibold tracking-tight" style={stagger(2)}>
            Verify your email
          </h1>
          {phase.notice ? (
            <p className="login-reveal mt-2 text-sm leading-relaxed text-ink-muted" style={stagger(3)}>
              {phase.notice}
            </p>
          ) : null}

          <div className={`login-reveal mt-8 ${error ? "login-shake" : ""}`} style={stagger(4)}>
            <form className="space-y-5" onSubmit={submitCode}>
              <CodeInput value={code} onChange={setCode} disabled={busy} invalid={!!error} />
              {error ? <AuthError>{error}</AuthError> : null}
              <AuthSubmit busy={busy} busyLabel="Verifying…" disabled={code.length !== CODE_LENGTH}>
                Verify and sign in
              </AuthSubmit>
              <Button className="h-10 w-full rounded-xl" variant="ghost" disabled={busy || cooldown > 0} onClick={resend}>
                {cooldown > 0 ? `Send a new code in ${cooldown}s` : "Send a new code"}
              </Button>
            </form>
          </div>
        </div>
      ) : null}
    </AuthShell>
  );
}

/** "1 Password — 2 Verify": where the person is in setting up the account. */
function Steps({ current }: { current: 1 | 2 }) {
  const items = ["Password", "Verify"];
  return (
    <ol className="login-reveal mb-6 flex items-center gap-3" style={stagger(0)} aria-label="Account setup progress">
      {items.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={label} className="flex flex-1 items-center gap-3 last:flex-none" aria-current={active ? "step" : undefined}>
            <span
              className={`flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors duration-300 ${
                done ? "border-accent bg-accent text-accent-ink" : active ? "border-accent bg-accent/15 text-accent" : "border-line text-ink-faint"
              }`}
            >
              {done ? <Check className="size-3.5" /> : n}
            </span>
            <span className={`text-xs font-medium ${active || done ? "text-ink" : "text-ink-faint"}`}>{label}</span>
            {n < items.length ? (
              <span className="h-px flex-1 overflow-hidden rounded bg-line" aria-hidden>
                <span className={`block h-full origin-left bg-accent transition-transform duration-500 ${done ? "scale-x-100" : "scale-x-0"}`} />
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Six digit boxes over one real input, so typing, pasting, autofill (one-time-code) and screen readers all behave as
 * they would for a plain field. The boxes only mirror its value.
 */
function CodeInput({ value, onChange, disabled, invalid }: { value: string; onChange: (code: string) => void; disabled: boolean; invalid: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <label className="login-field block">
      <span className="login-field-label mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
        <KeyRound className="size-3.5" /> {CODE_LENGTH}-digit code
      </span>
      <span className="relative block">
        <span className="grid grid-cols-6 gap-2 sm:gap-2.5" aria-hidden>
          {Array.from({ length: CODE_LENGTH }, (_, i) => {
            const char = value[i];
            const active = focused && !disabled && i === Math.min(value.length, CODE_LENGTH - 1);
            return (
              <span
                key={i}
                className={`flex h-14 items-center justify-center rounded-xl border bg-canvas/60 font-mono text-2xl font-semibold text-ink transition duration-200 ${
                  invalid ? "border-danger/60" : active ? "border-accent ring-2 ring-accent/25" : char ? "border-line-strong" : "border-line"
                } ${char ? "scale-100" : "scale-[0.98]"} ${disabled ? "opacity-50" : ""}`}
              >
                {char ?? (active ? <span className="h-6 w-px animate-pulse bg-accent" /> : null)}
              </span>
            );
          })}
        </span>
        <input
          ref={ref}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={CODE_LENGTH}
          required
          value={value}
          disabled={disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
          aria-label={`${CODE_LENGTH}-digit code`}
          className="absolute inset-0 size-full cursor-text opacity-0"
        />
      </span>
    </label>
  );
}
