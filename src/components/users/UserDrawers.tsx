"use client";

import { useState, type FormEvent } from "react";
import { Drawer } from "@/components/ui/Drawer";
import { Select } from "@/components/ui/Select";
import { Button, INPUT_CLASS } from "@/components/ui/primitives";
import { KIND_META } from "@/lib/reportConfig";
import { usersApi, type UserMutation } from "@/lib/reportsRepository";
import type { ReportKind, UserAccount, UserRole } from "@/types/sales";

const ROLE_OPTIONS = [
  { value: "employee", label: "Employee: files their own reports" },
  { value: "admin", label: "Admin: files reports, sees everyone's, manages users" },
];

/** "" means no usual sheet. It only decides whose report is chased on the dashboard; everyone can file both. */
const FOCUS_OPTIONS = [
  { value: "", label: "None" },
  ...(Object.keys(KIND_META) as ReportKind[]).map((k) => ({ value: k, label: KIND_META[k].label })),
];
const FOCUS_LABEL = "Usually files (optional)";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-ink-faint">{hint}</span> : null}
    </label>
  );
}

interface FormProps {
  onClose: () => void;
  /** Called with the server's answer so the page can update its list and tell the admin whether the email went out. */
  onSaved: (result: UserMutation, message: string) => void;
}

// --------------------------------------------------------------------------
// Invite
// --------------------------------------------------------------------------

export function InviteDrawer({ open, onClose, onSaved }: FormProps & { open: boolean }) {
  return (
    <Drawer open={open} onClose={onClose} title="Invite a user" subtitle="They'll get an email to set a password and verify their address.">
      {open ? <InviteForm onClose={onClose} onSaved={onSaved} /> : null}
    </Drawer>
  );
}

function InviteForm({ onClose, onSaved }: FormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("employee");
  const [focus, setFocus] = useState<ReportKind | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await usersApi.create({ name, email, role, ...(focus ? { focus } : {}) });
      onSaved(result, `Invitation sent to ${result.user.email}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the user.");
      setBusy(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={submit}>
      <Field label="Full name">
        <input required value={name} disabled={busy} onChange={(e) => setName(e.target.value)} className={`${INPUT_CLASS} h-10 py-0`} />
      </Field>
      <Field label="Work email" hint="The invitation and their sign-in use this address.">
        <input type="email" required value={email} disabled={busy} onChange={(e) => setEmail(e.target.value)} className={`${INPUT_CLASS} h-10 py-0`} />
      </Field>
      <Select label="Role" value={role} disabled={busy} onChange={(e) => setRole(e.target.value as UserRole)} options={ROLE_OPTIONS} />
      <Select label={FOCUS_LABEL} value={focus} disabled={busy} onChange={(e) => setFocus(e.target.value as ReportKind | "")} options={FOCUS_OPTIONS} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-2">
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={busy || !name.trim() || !email.trim()}>
          {busy ? "Sending…" : "Send invitation"}
        </Button>
      </div>
    </form>
  );
}

// --------------------------------------------------------------------------
// Edit
// --------------------------------------------------------------------------

export function EditUserDrawer({ user, isSelf, onClose, onSaved }: FormProps & { user: UserAccount | null; isSelf: boolean }) {
  return (
    <Drawer open={user !== null} onClose={onClose} title="Edit user" subtitle={user?.email}>
      {user ? <EditForm key={user.id} user={user} isSelf={isSelf} onClose={onClose} onSaved={onSaved} /> : null}
    </Drawer>
  );
}

function EditForm({ user, isSelf, onClose, onSaved }: FormProps & { user: UserAccount; isSelf: boolean }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState<UserRole>(user.role);
  const [focus, setFocus] = useState<ReportKind | "">(user.focus ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailLocked = user.status !== "invited";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const patch = {
      ...(name.trim() !== user.name ? { name } : {}),
      ...(!emailLocked && email.trim().toLowerCase() !== user.email ? { email } : {}),
      ...(role !== user.role ? { role } : {}),
      ...((focus || null) !== user.focus ? { focus: focus || null } : {}),
    };
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    try {
      const result = await usersApi.update(user.id, patch);
      onSaved(result, "Changes saved");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the changes.");
      setBusy(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={submit}>
      <Field label="Full name">
        <input required value={name} disabled={busy} onChange={(e) => setName(e.target.value)} className={`${INPUT_CLASS} h-10 py-0`} />
      </Field>
      <Field
        label="Email"
        hint={emailLocked ? "The email can only be changed before the person accepts their invitation." : "Changing it sends a fresh invitation to the new address."}
      >
        <input
          type="email"
          required
          value={email}
          disabled={busy || emailLocked}
          onChange={(e) => setEmail(e.target.value)}
          className={`${INPUT_CLASS} h-10 py-0`}
        />
      </Field>
      <Select label="Role" value={role} disabled={busy || isSelf} onChange={(e) => setRole(e.target.value as UserRole)} options={ROLE_OPTIONS} />
      {isSelf ? <p className="-mt-2 text-xs text-ink-faint">You can&apos;t change your own role.</p> : null}
      <Select label={FOCUS_LABEL} value={focus} disabled={busy} onChange={(e) => setFocus(e.target.value as ReportKind | "")} options={FOCUS_OPTIONS} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-2">
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={busy || !name.trim() || !email.trim()}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

// --------------------------------------------------------------------------
// Delete
// --------------------------------------------------------------------------

export function DeleteUserDrawer({ user, onClose, onDeleted }: { user: UserAccount | null; onClose: () => void; onDeleted: (user: UserAccount) => void }) {
  return (
    <Drawer open={user !== null} onClose={onClose} title="Delete user" subtitle={user ? `${user.name} · ${user.email}` : undefined}>
      {user ? <DeleteForm key={user.id} user={user} onClose={onClose} onDeleted={onDeleted} /> : null}
    </Drawer>
  );
}

function DeleteForm({ user, onClose, onDeleted }: { user: UserAccount; onClose: () => void; onDeleted: (user: UserAccount) => void }) {
  const [withReports, setWithReports] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await usersApi.remove(user.id, withReports);
      onDeleted(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete the user.");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">
        This permanently removes the account and signs them out everywhere. It can&apos;t be undone. To keep their history but stop them signing in, disable
        the account instead.
      </p>
      {user.role === "employee" ? (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" checked={withReports} disabled={busy} onChange={(e) => setWithReports(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
          <span>Also delete all of their reports. If you leave this off and they have reports, the delete is refused.</span>
        </label>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-2">
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="danger" className="border border-danger/40" onClick={confirm} disabled={busy}>
          {busy ? "Deleting…" : "Delete user"}
        </Button>
      </div>
    </div>
  );
}
