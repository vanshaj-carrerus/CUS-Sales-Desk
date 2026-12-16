"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FilterX, MailPlus, Pencil, Power, RotateCw, Trash2, UserPlus } from "lucide-react";
import { Avatar, Button, Card, CardHeader, EmptyState, IconButton, PageHeader, STACK_LABEL, cn, stagger } from "@/components/ui/primitives";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { useFloors } from "@/hooks/useFloors";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/hooks/useToast";
import { matchesSearch, useUrlState, useUrlText } from "@/hooks/useUrlState";
import { formatDateTime } from "@/lib/dates";
import { ROLES, ROLE_LABEL, canManagePerson, personOf } from "@/lib/permissions";
import { KIND_META } from "@/lib/reportConfig";
import { usersApi, type UserMutation } from "@/lib/reportsRepository";
import type { UserAccount, UserStatus } from "@/types/sales";
import { DeleteUserDrawer, EditUserDrawer, InviteDrawer } from "./UserDrawers";

const STATUS_STYLE: Record<UserStatus, { label: string; className: string }> = {
  active: { label: "Active", className: "bg-positive/15 text-positive" },
  invited: { label: "Invited", className: "bg-warn/15 text-warn" },
  disabled: { label: "Disabled", className: "bg-hover text-ink-faint" },
};

export function UsersPage() {
  const { session } = useSession();
  const { floors } = useFloors();
  const { notify } = useToast();
  const isAdmin = session?.role === "admin";
  const floorName = useMemo(() => new Map(floors.map((f) => [f.id, f.name])), [floors]);
  /** "All floors", or the names of the floors this person is on (floors you can't see are only counted). */
  const floorsOf = (u: UserAccount) => {
    if (u.allFloors) return "All floors";
    const names = u.floorIds.map((id) => floorName.get(id)).filter((n): n is string => !!n);
    const hidden = u.floorIds.length - names.length;
    return [names.join(", "), hidden > 0 ? `${names.length ? "+" : ""}${hidden} other` : ""].filter(Boolean).join(" ") || "—";
  };
  const [users, setUsers] = useState<UserAccount[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<UserAccount | null>(null);
  const [deleting, setDeleting] = useState<UserAccount | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  // Search and filters live in the URL (?q=…&role=…&status=…&floor=…), like the filters on the report pages.
  const [search, setSearch] = useUrlText("q");
  const [roleFilter, setRoleFilter] = useUrlState<string>("role", "all");
  const [statusFilter, setStatusFilter] = useUrlState<string>("status", "all");
  const [floorFilter, setFloorFilter] = useUrlState<string>("floor", "all");
  const filtering = search.trim() !== "" || roleFilter !== "all" || statusFilter !== "all" || floorFilter !== "all";
  const shown = useMemo(
    () =>
      (users ?? []).filter(
        (u) =>
          matchesSearch(search, u.name, u.email) &&
          (roleFilter === "all" || u.role === roleFilter) &&
          (statusFilter === "all" || u.status === statusFilter) &&
          (floorFilter === "all" || u.allFloors || u.floorIds.includes(floorFilter)),
      ),
    [users, search, roleFilter, statusFilter, floorFilter],
  );
  const resetFilters = () => {
    setSearch("");
    setRoleFilter("all");
    setStatusFilter("all");
    setFloorFilter("all");
  };

  useEffect(() => {
    let cancelled = false;
    usersApi
      .list()
      .then((list) => {
        if (!cancelled) setUsers(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Couldn't load users.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const upsert = useCallback((user: UserAccount) => {
    setUsers((prev) => {
      const list = prev ?? [];
      return list.some((u) => u.id === user.id) ? list.map((u) => (u.id === user.id ? user : u)) : [...list, user];
    });
  }, []);

  /** Shows the right toast: success only if the email (when one was involved) really went out. */
  const finish = useCallback(
    (result: UserMutation, successTitle: string) => {
      upsert(result.user);
      if (result.emailSent === false) {
        notify({ tone: "error", title: "Saved, but the email didn't go out", description: `${result.emailError ?? ""} Use “Resend invitation” to try again.`.trim() });
      } else {
        notify({ tone: "success", title: successTitle, description: result.user.name });
      }
    },
    [notify, upsert],
  );

  const act = async (user: UserAccount, task: () => Promise<UserMutation>, successTitle: string, failTitle: string) => {
    setPending(user.id);
    try {
      finish(await task(), successTitle);
    } catch (err) {
      notify({ tone: "error", title: failTitle, description: err instanceof Error ? err.message : undefined });
    } finally {
      setPending(null);
    }
  };

  return (
    <>
      <PageHeader
        title={isAdmin ? "Users" : "Team"}
        description={
          isAdmin
            ? "Only people you invite can sign in. Everyone is on at least one floor: admins manage the people on their floors, team leaders look after their team, employees file reports."
            : "Only people you invite can sign in. You manage the employees on your floors."
        }
        actions={
          <Button variant="primary" className="max-sm:w-full" onClick={() => setInviting(true)}>
            <UserPlus className="size-4" /> Invite user
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <CardHeader title="Accounts" description={users ? (filtering ? `${shown.length} of ${users.length} shown` : `${users.length} in total`) : undefined} />
        {users && users.length > 0 ? (
          <div className="mt-4 grid grid-cols-1 gap-3 px-5 sm:grid-cols-2 lg:grid-cols-5">
            <SearchInput label="Search users by name or email" placeholder="Search name or email…" value={search} onChange={setSearch} className="sm:col-span-2" />
            <Select
              label="Role"
              hideLabel
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              options={[{ value: "all", label: "All roles" }, ...ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))]}
            />
            <Select
              label="Status"
              hideLabel
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[{ value: "all", label: "All statuses" }, ...(Object.keys(STATUS_STYLE) as UserStatus[]).map((s) => ({ value: s, label: STATUS_STYLE[s].label }))]}
            />
            {floors.length > 1 ? (
              <Select
                label="Floor"
                hideLabel
                value={floorFilter}
                onChange={(e) => setFloorFilter(e.target.value)}
                options={[{ value: "all", label: "All floors" }, ...floors.map((f) => ({ value: f.id, label: f.name }))]}
              />
            ) : null}
            {filtering ? (
              <Button onClick={resetFilters}>
                <FilterX className="size-4" /> Reset
              </Button>
            ) : null}
          </div>
        ) : null}
        <div className="mt-4">
          {loadError ? (
            <EmptyState title="Couldn't load users" description={loadError} />
          ) : users === null ? (
            <div className="space-y-3 p-5" aria-busy>
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-12 skeleton rounded-lg" />
              ))}
            </div>
          ) : users.length === 0 ? (
            <EmptyState title="No users yet" description="Invite your first teammate to get started." />
          ) : shown.length === 0 ? (
            <EmptyState title="No users match" description="Try a different search, or reset the filters to see everyone." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm max-md:block md:min-w-[900px]">
                <thead className="max-md:sr-only">
                  <tr className="border-y border-line text-xs text-ink-faint">
                    <th className="px-5 py-2.5 font-medium">User</th>
                    <th className="px-3 py-2.5 font-medium">Role</th>
                    <th className="px-3 py-2.5 font-medium">Floors</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Last sign-in</th>
                    <th className="px-5 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="max-md:block max-md:border-t max-md:border-line">
                  {shown.map((u, i) => {
                    const isSelf = u.id === session?.userId;
                    const status = STATUS_STYLE[u.status];
                    const busy = pending === u.id;
                    // You can see yourself, but a team leader can't edit their own account (an admin can, within the usual limits).
                    const manageable = !!session && canManagePerson(personOf(session), u);
                    return (
                      <tr
                        key={u.id}
                        className="row-in border-b border-line/60 last:border-0 max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-3 max-md:px-4 max-md:py-4"
                        style={stagger(i)}
                      >
                        <td className="px-5 py-3 max-md:col-span-2 max-md:min-w-0 max-md:p-0">
                          <div className="flex items-center gap-3">
                            <Avatar rep={u} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">
                                {u.name} {isSelf ? <span className="text-xs font-normal text-ink-faint">(you)</span> : null}
                              </p>
                              <p className="truncate text-xs text-ink-faint">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td data-label="Role" className={cn("px-3 py-3 text-ink max-md:p-0", STACK_LABEL)}>
                          {ROLE_LABEL[u.role]}
                          {u.focus ? <span className="block text-xs text-ink-faint">Usually {KIND_META[u.focus].label.toLowerCase()}</span> : null}
                        </td>
                        <td data-label="Floors" className={cn("px-3 py-3 text-ink-muted max-md:p-0", STACK_LABEL)}>{floorsOf(u)}</td>
                        <td data-label="Status" className={cn("px-3 py-3 max-md:p-0", STACK_LABEL)}>
                          <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", status.className)}>{status.label}</span>
                          {u.inviteExpiresAt ? (
                            <span className="mt-0.5 block text-xs text-ink-faint">Link expires {formatDateTime(u.inviteExpiresAt)}</span>
                          ) : null}
                        </td>
                        <td data-label="Last sign-in" className={cn("px-3 py-3 text-ink-muted max-md:col-span-2 max-md:p-0", STACK_LABEL)}>{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</td>
                        <td className="px-5 py-3 max-md:col-span-2 max-md:border-t max-md:border-line max-md:p-0 max-md:pt-3">
                          <div className="flex justify-end gap-1 max-md:gap-2">
                            {!manageable ? <span className="py-1.5 text-xs text-ink-faint">No actions</span> : null}
                            {manageable ? (
                              <IconButton label={`Edit ${u.name}`} title="Edit" onClick={() => setEditing(u)} disabled={busy}>
                                <Pencil />
                              </IconButton>
                            ) : null}
                            {manageable && u.status !== "disabled" ? (
                              <IconButton
                                label={u.status === "invited" ? `Resend invitation to ${u.name}` : `Send ${u.name} a password reset link`}
                                title={u.status === "invited" ? "Resend invitation" : "Send password reset link"}
                                disabled={busy}
                                onClick={() =>
                                  act(
                                    u,
                                    () => usersApi.resendInvite(u.id),
                                    u.status === "invited" ? "Invitation sent" : "Reset link sent",
                                    "Couldn't send the email",
                                  )
                                }
                              >
                                {u.status === "invited" ? <MailPlus /> : <RotateCw />}
                              </IconButton>
                            ) : null}
                            {manageable && !isSelf && u.status !== "invited" ? (
                              <IconButton
                                label={u.status === "active" ? `Disable ${u.name}` : `Enable ${u.name}`}
                                title={u.status === "active" ? "Disable account" : "Enable account"}
                                disabled={busy}
                                onClick={() =>
                                  act(
                                    u,
                                    () => usersApi.update(u.id, { status: u.status === "active" ? "disabled" : "active" }),
                                    u.status === "active" ? "Account disabled" : "Account enabled",
                                    "Couldn't update the account",
                                  )
                                }
                              >
                                <Power />
                              </IconButton>
                            ) : null}
                            {manageable && !isSelf ? (
                              <IconButton variant="danger" label={`Delete ${u.name}`} title="Delete" disabled={busy} onClick={() => setDeleting(u)}>
                                <Trash2 />
                              </IconButton>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      <InviteDrawer open={inviting} onClose={() => setInviting(false)} onSaved={finish} />
      <EditUserDrawer user={editing} isSelf={editing?.id === session?.userId} onClose={() => setEditing(null)} onSaved={finish} />
      <DeleteUserDrawer
        user={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(u) => {
          setUsers((prev) => (prev ?? []).filter((x) => x.id !== u.id));
          notify({ tone: "success", title: "User deleted", description: u.name });
        }}
      />
    </>
  );
}
