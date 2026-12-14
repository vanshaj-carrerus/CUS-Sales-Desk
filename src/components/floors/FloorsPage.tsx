"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Building2, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Avatar, Button, Card, CardHeader, EmptyState, IconButton, INPUT_CLASS, PageHeader, stagger } from "@/components/ui/primitives";
import { useFloors } from "@/hooks/useFloors";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/hooks/useToast";
import { floorsApi, usersApi } from "@/lib/reportsRepository";
import { ROLE_LABEL } from "@/lib/permissions";
import type { Floor, UserAccount } from "@/types/sales";

export function FloorsPage() {
  const { session } = useSession();
  const { floors, loadStatus, refresh } = useFloors();
  const { notify } = useToast();
  const [users, setUsers] = useState<UserAccount[] | null>(null);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [expandedFloors, setExpandedFloors] = useState<Set<string>>(() => new Set());
  // `null`: closed · `"new"`: adding · a floor: renaming it.
  const [editing, setEditing] = useState<Floor | "new" | null>(null);
  const [deleting, setDeleting] = useState<Floor | null>(null);
  const usersByFloor = useMemo(
    () => new Map(floors.map((floor) => [floor.id, (users ?? []).filter((user) => !user.allFloors && user.floorIds.includes(floor.id))])),
    [floors, users],
  );

  useEffect(() => {
    let cancelled = false;
    usersApi
      .list()
      .then((list) => {
        if (!cancelled) setUsers(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setUsersError(err instanceof Error ? err.message : "Couldn't load users.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <PageHeader
        title="Floors"
        description="A floor is one of your offices (a state). Everyone is on at least one floor, and admins and team leaders only see the floors they are on."
        actions={
          <Button variant="primary" className="max-sm:w-full" onClick={() => setEditing("new")}>
            <Plus className="size-4" /> Add floor
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <CardHeader
          title="All floors"
          description={
            loadStatus === "ready"
              ? `${floors.length} ${floors.length === 1 ? "floor" : "floors"}${session?.allFloors ? "" : " you are on"}`
              : undefined
          }
        />
        <div className="mt-4">
          {loadStatus === "error" ? (
            <EmptyState title="Couldn't load floors" description="Check your connection and reload the page." />
          ) : loadStatus === "loading" ? (
            <div className="space-y-3 p-5" aria-busy>
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="h-12 skeleton rounded-lg" />
              ))}
            </div>
          ) : floors.length === 0 ? (
            <EmptyState title="No floors yet" description="Add your first floor, then put people on it from the Users page." />
          ) : (
            <ul>
              {floors.map((f, i) => {
                const expanded = expandedFloors.has(f.id);
                const floorUsers = usersByFloor.get(f.id) ?? [];
                const usersPanelId = `floor-users-${f.id}`;
                return (
                  <li key={f.id} className="row-in border-t border-line/60 first:border-t-0" style={stagger(i)}>
                    <div className="flex items-center gap-2 px-4 py-2 sm:gap-3 sm:px-5">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={usersPanelId}
                        onClick={() =>
                          setExpandedFloors((current) => {
                            const next = new Set(current);
                            if (next.has(f.id)) next.delete(f.id);
                            else next.add(f.id);
                            return next;
                          })
                        }
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 text-left transition hover:bg-hover/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                          <Building2 className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-ink">{f.name}</span>
                          <span className="block text-xs text-ink-faint">
                            {f.people === 0 ? "Nobody on this floor yet" : `${f.people} ${f.people === 1 ? "person" : "people"}`}
                          </span>
                        </span>
                        <ChevronDown className={`size-4 shrink-0 text-ink-faint transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden />
                      </button>
                      <div className="flex gap-1">
                        <IconButton label={`Rename ${f.name}`} title="Rename" onClick={() => setEditing(f)}>
                          <Pencil />
                        </IconButton>
                        <IconButton variant="danger" label={`Delete ${f.name}`} title="Delete" onClick={() => setDeleting(f)}>
                          <Trash2 />
                        </IconButton>
                      </div>
                    </div>
                    <div id={usersPanelId} hidden={!expanded} className="border-t border-line/40 bg-canvas/20 px-4 py-3 sm:pl-[4.25rem] sm:pr-5">
                      {usersError ? (
                        <p role="alert" className="text-sm text-danger">Couldn&apos;t load users: {usersError}</p>
                      ) : users === null ? (
                        <div className="space-y-2 py-1" aria-busy="true">
                          <div className="h-9 skeleton rounded-lg" />
                          <div className="h-9 skeleton rounded-lg" />
                        </div>
                      ) : floorUsers.length === 0 ? (
                        <p className="py-1 text-sm text-ink-muted">No users are assigned to this floor.</p>
                      ) : (
                        <ul className="divide-y divide-line/50">
                          {floorUsers.map((user) => (
                            <li key={user.id} className="flex min-w-0 items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                              <Avatar rep={user} size="sm" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-ink">{user.name}</p>
                                <p className="truncate text-xs text-ink-faint">{user.email}</p>
                              </div>
                              <span className="hidden rounded-full bg-hover px-2 py-1 text-[11px] font-medium text-ink-muted sm:inline-flex">
                                {ROLE_LABEL[user.role]}
                              </span>
                              {user.status !== "active" ? (
                                <span
                                  className={`rounded-full px-2 py-1 text-[11px] font-medium ${
                                    user.status === "invited" ? "bg-warn/15 text-warn" : "bg-hover text-ink-faint"
                                  }`}
                                >
                                  {user.status === "invited" ? "Invited" : "Disabled"}
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      <Drawer
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "Add a floor" : "Rename floor"}
        subtitle={editing === "new" || editing === null ? "For example the state an office works in." : editing.name}
      >
        {editing !== null ? (
          <NameForm
            key={editing === "new" ? "new" : editing.id}
            floor={editing === "new" ? null : editing}
            onClose={() => setEditing(null)}
            onDone={async (title, description) => {
              await refresh();
              notify({ tone: "success", title, description });
            }}
          />
        ) : null}
      </Drawer>

      <Drawer open={deleting !== null} onClose={() => setDeleting(null)} title="Delete floor" subtitle={deleting?.name}>
        {deleting ? (
          <DeleteForm
            key={deleting.id}
            floor={deleting}
            onClose={() => setDeleting(null)}
            onDeleted={async () => {
              await refresh();
              notify({ tone: "success", title: "Floor deleted", description: deleting.name });
            }}
          />
        ) : null}
      </Drawer>
    </>
  );
}

function NameForm({ floor, onClose, onDone }: { floor: Floor | null; onClose: () => void; onDone: (title: string, description: string) => Promise<void> }) {
  const [name, setName] = useState(floor?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (floor) await floorsApi.rename(floor.id, name);
      else await floorsApi.create(name);
      await onDone(floor ? "Floor renamed" : "Floor added", name.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the floor.");
      setBusy(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={submit}>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-ink-muted">Floor name</span>
        <input required autoFocus maxLength={60} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} className={`${INPUT_CLASS} h-10 py-0`} />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-2">
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={busy || !name.trim() || name.trim() === floor?.name}>
          {busy ? "Saving…" : floor ? "Save name" : "Add floor"}
        </Button>
      </div>
    </form>
  );
}

function DeleteForm({ floor, onClose, onDeleted }: { floor: Floor; onClose: () => void; onDeleted: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const occupied = floor.people > 0;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await floorsApi.remove(floor.id);
      await onDeleted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete the floor.");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {occupied ? (
        <p className="text-sm text-ink-muted">
          {floor.people} {floor.people === 1 ? "person is" : "people are"} still on this floor, so it can&apos;t be deleted yet. Move them to another floor from the
          Users page first (or delete their accounts), then come back.
        </p>
      ) : (
        <p className="text-sm text-ink-muted">Nobody is on this floor. Deleting it can&apos;t be undone.</p>
      )}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-2">
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="danger" className="border border-danger/40" onClick={confirm} disabled={busy || occupied}>
          {busy ? "Deleting…" : "Delete floor"}
        </Button>
      </div>
    </div>
  );
}
