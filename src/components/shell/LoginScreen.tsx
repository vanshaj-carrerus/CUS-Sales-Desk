"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Mail } from "lucide-react";
import { Button, Card, INPUT_CLASS } from "@/components/ui/primitives";
import { useSession } from "@/hooks/useSession";
import { homeFor } from "@/lib/access";
import { ThemeToggle } from "./ThemeToggle";
import { Logo } from "./AppShell";

export function LoginScreen() {
  const router = useRouter();
  const { session, signIn } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) router.replace(homeFor(session));
  }, [session, router]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const next = await signIn({ email, password });
      router.push(homeFor(next));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't sign in.");
      setBusy(false);
    }
  };

  return (
    <div className="ambient flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="mb-8">
        <Logo />
      </div>
      <h1 className="fade-in text-center text-2xl font-semibold tracking-tight text-ink">Sign in to the Sales Desk</h1>
      <p className="mt-2 max-w-md text-center text-sm text-ink-muted">Use the email and password for your account.</p>

      <Card className="rise-in mt-8 w-full max-w-sm p-6">
        <form className="space-y-4" onSubmit={submit}>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink-muted">Email</span>
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              disabled={busy}
              onChange={(e) => setEmail(e.target.value)}
              className={`${INPUT_CLASS} h-10 py-0`}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink-muted">Password</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              disabled={busy}
              onChange={(e) => setPassword(e.target.value)}
              className={`${INPUT_CLASS} h-10 py-0`}
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" className="h-10 w-full" disabled={!email || !password || busy}>
            {busy ? "Signing in…" : "Sign in"} <ArrowRight className="size-4" />
          </Button>
        </form>
      </Card>

      <p className="mt-6 flex max-w-sm items-start gap-2 text-center text-xs text-ink-faint">
        <Mail className="mt-0.5 size-3.5 shrink-0" />
        <span>Accounts are created by an admin. If you were invited, use the link in your invitation email to set up your account.</span>
      </p>
    </div>
  );
}
