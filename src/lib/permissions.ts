import type { Session, UserRole } from "@/types/sales";

/**
 * Who may see and manage whom. Pure functions, shared by the server (which enforces them) and the screens (which
 * only use them to hide buttons that would be refused anyway).
 *
 *   employee     files their own reports; sees nobody else.
 *   team-leader  sees and files for the employees and team leaders on their floors; manages the employees on them.
 *   admin        sees, files for and manages everybody on their floors (every floor with `allFloors`), admins included,
 *                and edits or deletes their reports. Only an admin with `allFloors` can reach someone else who has it.
 */

/** What these rules need to know about someone: the signed-in person (a `Session`) or the person acted on. */
export interface Person {
  /** The account id (`userId` on a session). */
  id: string;
  role: UserRole;
  allFloors: boolean;
  floorIds: readonly string[];
}

export const personOf = (session: Session): Person => ({ id: session.userId, role: session.role, allFloors: session.allFloors, floorIds: session.floorIds });

export const ROLE_LABEL: Record<UserRole, string> = {
  admin: "Admin",
  "team-leader": "Team Leader",
  employee: "Employee",
};

/** Highest first: the order people are listed in. */
export const ROLE_RANK: Record<UserRole, number> = { admin: 0, "team-leader": 1, employee: 2 };

export const ROLES = Object.keys(ROLE_LABEL) as UserRole[];

/** Admins and team leaders look after other people; employees only file their own reports. */
export const isManager = (role: UserRole): boolean => role !== "employee";

export const sharesFloor = (a: readonly string[], b: readonly string[]): boolean => a.some((id) => b.includes(id));

/** Can `actor` see this person's reports, and file reports for them? (Always true for themselves.) */
export function canViewPerson(actor: Person, target: Person): boolean {
  if (actor.id === target.id) return true;
  if (actor.role === "employee") return false;
  if (actor.role === "admin" && actor.allFloors) return true;
  // Someone with every floor is beyond a floor-limited person, whatever floors they happen to share.
  if (target.allFloors) return false;
  if (actor.role === "team-leader" && target.role === "admin") return false;
  return sharesFloor(actor.floorIds, target.floorIds);
}

/** Can `actor` edit, disable, re-invite or delete this account? (The server adds the "not yourself" rules.) */
export function canManagePerson(actor: Person, target: Person): boolean {
  if (actor.role === "employee") return false;
  if (actor.role === "admin") return actor.allFloors || (!target.allFloors && sharesFloor(actor.floorIds, target.floorIds));
  return target.role === "employee" && !target.allFloors && sharesFloor(actor.floorIds, target.floorIds);
}

/** The roles `actor` may give to the accounts they create or edit. */
export function assignableRoles(actor: Pick<Person, "role">): UserRole[] {
  if (actor.role === "admin") return ["admin", "team-leader", "employee"];
  if (actor.role === "team-leader") return ["employee"];
  return [];
}

/** Can `actor` hand out access to every floor? Only an admin who has it. */
export const canGrantAllFloors = (actor: Pick<Person, "role" | "allFloors">): boolean => actor.role === "admin" && actor.allFloors;
