"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { Drawer } from "@/components/ui/Drawer";
import { Select } from "@/components/ui/Select";
import { Button, INPUT_CLASS } from "@/components/ui/primitives";
import { useFloors } from "@/hooks/useFloors";
import { useSession } from "@/hooks/useSession";
import { assignableRoles, canGrantAllFloors } from "@/lib/permissions";
import { KIND_META } from "@/lib/reportConfig";
import { usersApi, type UserMutation } from "@/lib/reportsRepository";
import type { ReportKind, UserAccount, UserRole } from "@/types/sales";

const ROLE_DESCRIPTION: Record<UserRole, string> = {
  employee: "Employee: files their own reports",
  "team-leader": "Team Leader: files reports, sees and manages their floors' employees",
  admin: "Admin: files reports, sees and manages everyone on their floors",
};

/** The roles the signed-in person may hand out (an admin: all three, a team leader: employees). */
function useRoleOptions(): Array<{ value: UserRole; label: string }> {
  const { session } = useSession();
  return useMemo(
    () => (session ? assignableRoles(session).map((role) => ({ value: role, label: ROLE_DESCRIPTION[role] })) : []),
    [session],
  );
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * Which floors someone is on. Offers the floors the signed-in person can assign (their own, or every floor for an
 * admin with all of them), plus "every floor" for admins when the signed-in person may grant it.
 */
function FloorPicker({
  selected,
  onChange,
  allFloors,
  onAllFloorsChange,
  offerAll,
  disabled,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
  allFloors: boolean;
  onAllFloorsChange: (all: boolean) => void;
  /** Show the "every floor" choice (only for admins, and only if the signed-in person has every floor). */
  offerAll: boolean;
  disabled: boolean;
}) {
  const { floors, loadStatus } = useFloors();
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-1.5 text-xs font-medium text-ink-muted">Floors</legend>
      <div className="space-y-1 rounded-lg border border-line bg-canvas/60 p-2">
        {offerAll ? (
          <label className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink hover:bg-hover">
            <input type="checkbox" checked={allFloors} onChange={(e) => onAllFloorsChange(e.target.checked)} className="size-4 accent-accent" />
            <span className="font-medium">All floors</span>
            <span className="text-xs text-ink-faint">including ones added later</span>
          </label>
        ) : null}
        {allFloors ? null : loadStatus === "loading" ? (
          <div className="h-8 skeleton rounded-md" aria-busy />
        ) : floors.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-ink-muted">
            There are no floors yet. <Link href="/floors" className="text-accent underline underline-offset-2">Add one first</Link>.
          </p>
        ) : (
          floors.map((f) => (
            <label key={f.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink hover:bg-hover">
              <input type="checkbox" checked={selected.includes(f.id)} onChange={() => toggle(f.id)} className="size-4 accent-accent" />
              <span className="min-w-0 truncate">{f.name}</span>
            </label>
          ))
        )}
      </div>
      <p className="mt-1 text-xs text-ink-faint">
        {allFloors ? "They can see and manage every floor." : "Everyone is on at least one floor. Pick more than one if they work across floors."}
      </p>
    </fieldset>
  );
}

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
  const { session } = useSession();
  const { floors } = useFloors();
  const roleOptions = useRoleOptions();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("employee");
  const [focus, setFocus] = useState<ReportKind | "">("");
  // With a single floor to choose from there is nothing to decide, so it starts ticked.
  const [floorIds, setFloorIds] = useState<string[]>(() => (floors.length === 1 ? [floors[0].id] : []));
  const [allFloors, setAllFloors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const offerAll = role === "admin" && !!session && canGrantAllFloors(session);
  const everyFloor = offerAll && allFloors;
  const hasFloors = everyFloor || floorIds.length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await usersApi.create({
        name,
        email,
        role,
        ...(focus ? { focus } : {}),
        ...(everyFloor ? { allFloors: true } : { floorIds }),
      });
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
      <Select label="Role" value={role} disabled={busy || roleOptions.length < 2} onChange={(e) => setRole(e.target.value as UserRole)} options={roleOptions} />
      <FloorPicker selected={floorIds} onChange={setFloorIds} allFloors={everyFloor} onAllFloorsChange={setAllFloors} offerAll={offerAll} disabled={busy} />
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
        <Button type="submit" variant="primary" disabled={busy || !name.trim() || !email.trim() || !hasFloors}>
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
  const { session } = useSession();
  const { floors } = useFloors();
  const roleOptions = useRoleOptions();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState<UserRole>(user.role);
  const [focus, setFocus] = useState<ReportKind | "">(user.focus ?? "");
  // Only the floors the signed-in person can assign are editable; the person's other floors are left alone by the server.
  const assignable = useMemo(() => new Set(floors.map((f) => f.id)), [floors]);
  const startingFloors = useMemo(() => user.floorIds.filter((id) => assignable.has(id)), [user.floorIds, assignable]);
  const [floorIds, setFloorIds] = useState<string[]>(startingFloors);
  const [allFloors, setAllFloors] = useState(user.allFloors);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailLocked = user.status !== "invited";
  // Only admins can have every floor: moving someone off the admin role takes it away.
  const offerAll = role === "admin" && !!session && canGrantAllFloors(session);
  const everyFloor = role === "admin" && allFloors && (offerAll || user.allFloors);
  const floorsChanged = everyFloor !== user.allFloors || (!everyFloor && !sameSet(floorIds, startingFloors));
  // A floor the signed-in person can't assign (one of the person's other floors) keeps them on at least one floor.
  const hasFloors = everyFloor || floorIds.length > 0 || user.floorIds.some((id) => !assignable.has(id));
  const options = roleOptions.some((o) => o.value === user.role) ? roleOptions : [{ value: user.role, label: ROLE_DESCRIPTION[user.role] }, ...roleOptions];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const patch = {
      ...(name.trim() !== user.name ? { name } : {}),
      ...(!emailLocked && email.trim().toLowerCase() !== user.email ? { email } : {}),
      ...(role !== user.role ? { role } : {}),
      ...((focus || null) !== user.focus ? { focus: focus || null } : {}),
      // Changing the role away from admin also needs the floors spelled out, since "all floors" ends with it.
      ...(floorsChanged || (role !== user.role && user.allFloors && !everyFloor) ? (everyFloor ? { allFloors: true } : { allFloors: false, floorIds }) : {}),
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
      <Select label="Role" value={role} disabled={busy || isSelf || options.length < 2} onChange={(e) => setRole(e.target.value as UserRole)} options={options} />
      {isSelf ? <p className="-mt-2 text-xs text-ink-faint">You can&apos;t change your own role.</p> : null}
      <FloorPicker selected={floorIds} onChange={setFloorIds} allFloors={everyFloor} onAllFloorsChange={setAllFloors} offerAll={offerAll} disabled={busy} />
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
        <Button type="submit" variant="primary" disabled={busy || !name.trim() || !email.trim() || !hasFloors}>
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
        This permanently removes the account and signs them out everywhere. It can&apos;t be undone. Any reports they filed stay, shown under their name.
        To keep the account but stop them signing in, disable it instead.
      </p>
      {user.role !== "admin" ? (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" checked={withReports} disabled={busy} onChange={(e) => setWithReports(e.target.checked)} className="mt-0.5 size-4 accent-accent" />
          <span>Also delete all of their reports.</span>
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
