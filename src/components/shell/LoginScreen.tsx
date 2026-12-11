"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Lock, Mail, Sparkles } from "lucide-react";
import { stagger } from "@/components/ui/primitives";
import { useSession } from "@/hooks/useSession";
import { homeFor } from "@/lib/access";
import { AppLoader } from "./AppLoader";
import { AuthBadge, AuthError, AuthField, AuthShell, AuthSubmit } from "./AuthShell";

export function LoginScreen() {
  const router = useRouter();
  const { session } = useSession();

  useEffect(() => {
    if (session) router.replace(homeFor(session));
  }, [session, router]);

  // Next keeps a page it has navigated away from (state included) so coming back is instant. After a sign-in that means
  // this form would still say "Signing in…" with the old email and password when the person signs out again. So the
  // form starts over every time the session goes from signed in to signed out.
  const [lastSession, setLastSession] = useState(session);
  const [formKey, setFormKey] = useState(0);
  if (session !== lastSession) {
    setLastSession(session);
    if (session === null && lastSession) setFormKey((k) => k + 1);
  }

  // Until the server has said who is signed in (undefined), and while a signed-in person is sent on to their home screen,
  // the form must not show: it would flash up and then vanish. Only a confirmed "nobody" gets the sign-in page.
  if (session !== null) return <AppLoader label={session ? "Opening your workspace…" : "Checking your session…"} />;

  return (
    <AuthShell>
      <AuthBadge icon={Sparkles}>Welcome back</AuthBadge>
      <h1 className="login-reveal login-title text-[1.85rem] leading-tight font-semibold tracking-tight" style={stagger(2)}>
        Sign in to the Sales Desk
      </h1>
      <p className="login-reveal mt-2 text-sm text-ink-muted" style={stagger(3)}>
        Use the email and password for your account.
      </p>

      <SignInForm key={formKey} />

      <p className="login-reveal mt-8 flex items-start gap-2.5 rounded-xl border border-line bg-hover/60 px-3.5 py-3 text-xs leading-relaxed text-ink-muted" style={stagger(5)}>
        <Mail className="mt-0.5 size-3.5 shrink-0 text-ink-faint" />
        <span>Accounts are created by an admin. If you were invited, use the link in your invitation email to set up your account.</span>
      </p>
    </AuthShell>
  );
}

/** The form and everything the person typed or is waiting on. Remounted (see above) to reset all of it at once. */
function SignInForm() {
  const router = useRouter();
  const { signIn } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // True from pressing Sign in until the answer arrives. After a successful answer it stays true: the person is signed in
  // and the page is on its way to their home screen, so "Signing in…" is accurate right up until it unmounts.
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <div className="login-shake login-reveal mt-8" style={stagger(4)}>
      <form className="space-y-5" onSubmit={submit}>
        <AuthField label="Email" icon={Mail} type="email" autoComplete="username" required value={email} disabled={busy} onChange={(e) => setEmail(e.target.value)} />
        <AuthField
          label="Password"
          icon={Lock}
          reveal
          type="password"
          autoComplete="current-password"
          required
          value={password}
          disabled={busy}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error ? <AuthError>{error}</AuthError> : null}
        <AuthSubmit busy={busy} busyLabel="Signing in…" disabled={!email || !password}>
          Sign in
        </AuthSubmit>
      </form>
    </div>
  );
}
