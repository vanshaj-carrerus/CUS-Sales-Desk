"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, MailCheck } from "lucide-react";
import { Button, Card, INPUT_CLASS } from "@/components/ui/primitives";
import { useSession } from "@/hooks/useSession";
import { homeFor } from "@/lib/access";
import { inviteApi, type InvitePreview } from "@/lib/reportsRepository";
import { ThemeToggle } from "./ThemeToggle";
import { Logo } from "./AppShell";

const RESEND_SECONDS = 60;

type Phase =
  | { kind: "loading" }
  | { kind: "invalid"; message: string }
  | { kind: "password"; invite: InvitePreview }
  | { kind: "verify"; invite: InvitePreview; notice: string | null };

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

  const passwordError =
    password.length > 0 && password.length < 8 ? "Use at least 8 characters." : confirm.length > 0 && confirm !== password ? "The passwords don't match." : null;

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
    if (code.length !== 6) return;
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

  return (
    <div className="ambient flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="mb-8">
        <Logo />
      </div>

      <Card className="w-full max-w-sm p-6">
        {phase.kind === "loading" ? (
          <div className="space-y-3" aria-busy>
            <div className="h-6 w-2/3 animate-pulse rounded bg-hover" />
            <div className="h-10 animate-pulse rounded-lg bg-hover" />
            <div className="h-10 animate-pulse rounded-lg bg-hover" />
          </div>
        ) : null}

        {phase.kind === "invalid" ? (
          <div className="text-center">
            <h1 className="text-lg font-semibold text-ink">Can&apos;t open this invitation</h1>
            <p role="alert" className="mt-2 text-sm text-ink-muted">
              {phase.message}
            </p>
            <Button className="mt-5" onClick={() => router.push("/")}>
              Go to sign in
            </Button>
          </div>
        ) : null}

        {phase.kind === "password" ? (
          <form className="space-y-4" onSubmit={submitPassword}>
            <div>
              <h1 className="text-lg font-semibold text-ink">Welcome, {phase.invite.name}</h1>
              <p className="mt-1 text-sm text-ink-muted">
                Choose a password for <span className="font-medium text-ink">{phase.invite.email}</span>. We&apos;ll then email a code to confirm it&apos;s you.
              </p>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">New password</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                value={password}
                disabled={busy}
                onChange={(e) => setPassword(e.target.value)}
                className={`${INPUT_CLASS} h-10 py-0`}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">Confirm password</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                disabled={busy}
                onChange={(e) => setConfirm(e.target.value)}
                className={`${INPUT_CLASS} h-10 py-0`}
              />
            </label>
            {passwordError || error ? (
              <p role="alert" className="text-sm text-danger">
                {passwordError ?? error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" className="h-10 w-full" disabled={busy || !password || confirm !== password || password.length < 8}>
              {busy ? "Saving…" : "Continue"} <ArrowRight className="size-4" />
            </Button>
          </form>
        ) : null}

        {phase.kind === "verify" ? (
          <form className="space-y-4" onSubmit={submitCode}>
            <div>
              <span className="flex size-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
                <MailCheck className="size-5" />
              </span>
              <h1 className="mt-3 text-lg font-semibold text-ink">Verify your email</h1>
              {phase.notice ? <p className="mt-1 text-sm text-ink-muted">{phase.notice}</p> : null}
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">6-digit code</span>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                value={code}
                disabled={busy}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className={`${INPUT_CLASS} h-12 text-center font-mono text-xl tracking-[0.5em]`}
              />
            </label>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" className="h-10 w-full" disabled={busy || code.length !== 6}>
              {busy ? "Verifying…" : "Verify and sign in"} <ArrowRight className="size-4" />
            </Button>
            <Button className="h-9 w-full" variant="ghost" disabled={busy || cooldown > 0} onClick={resend}>
              {cooldown > 0 ? `Send a new code in ${cooldown}s` : "Send a new code"}
            </Button>
          </form>
        ) : null}
      </Card>
    </div>
  );
}
