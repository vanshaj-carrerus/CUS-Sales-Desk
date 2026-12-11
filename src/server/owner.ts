import { createHash } from "node:crypto";
import { initialsFor } from "@/lib/employees";
import { safeEqual } from "./crypto";
import { BLANK_USER, OWNER_ID, type UserDoc } from "./models";

/**
 * The owner: one superior admin for whoever runs the deployment. The account is defined by the server environment
 * alone (OWNER_EMAIL, OWNER_PASSWORD, optional OWNER_NAME) and is never written to the database, so:
 *   - it can't appear in the Users list, and no admin can edit, disable or delete it;
 *   - nobody can take its email for another account (see `isOwnerEmail`);
 *   - changing the password means changing the environment, which also signs the owner out everywhere.
 * It signs in like anyone else and is an ordinary admin once in, but it isn't a reporter: it has no sheets to file.
 */

interface OwnerConfig {
  email: string;
  password: string;
  name: string;
}

function ownerConfig(): OwnerConfig | null {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.OWNER_PASSWORD;
  if (!email || !password || password.length < 8) return null;
  return { email, password, name: process.env.OWNER_NAME?.trim() || "Admin" };
}

export const ownerConfigured = (): boolean => ownerConfig() !== null;

/** True for the owner's address, so it can't be invited or given to someone else. */
export function isOwnerEmail(email: string): boolean {
  const owner = ownerConfig();
  return !!owner && owner.email === email.trim().toLowerCase();
}

/** Stands in for the `sessionVersion` of a stored user: it changes whenever the owner's email or password does. */
function ownerVersion(owner: OwnerConfig): number {
  return parseInt(createHash("sha256").update(`${owner.email}\n${owner.password}`).digest("hex").slice(0, 8), 16);
}

/** The owner as a user document (never stored), or null when no owner is configured. */
export function ownerDoc(): UserDoc | null {
  const owner = ownerConfig();
  if (!owner) return null;
  const now = new Date();
  return {
    ...BLANK_USER,
    _id: OWNER_ID,
    email: owner.email,
    name: owner.name,
    initials: initialsFor(owner.name),
    color: "#6366f1",
    role: "admin",
    // The owner sees every floor, including ones added later.
    allFloors: true,
    floorIds: [],
    focus: null,
    status: "active",
    emailVerifiedAt: now,
    sessionVersion: ownerVersion(owner),
    lastLoginAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

/** The owner if these are the owner's credentials; null for anyone else, who goes on to the normal check. */
export function matchOwnerLogin(email: string, password: string): UserDoc | null {
  const owner = ownerConfig();
  if (!owner || owner.email !== email.trim().toLowerCase()) return null;
  return safeEqual(password, owner.password) ? ownerDoc() : null;
}
