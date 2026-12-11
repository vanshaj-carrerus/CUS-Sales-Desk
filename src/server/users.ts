import { randomUUID } from "node:crypto";
import type { Filter } from "mongodb";
import { EMPLOYEE_COLORS, initialsFor } from "@/lib/employees";
import { ROLE_RANK, assignableRoles, canGrantAllFloors, canManagePerson, personOf, type Person } from "@/lib/permissions";
import type { ReportKind, Session, UserRole, UserStatus } from "@/types/sales";
import { generateOtp, hashOtp, hashPassword, hashesEqual, randomToken, sha256, verifyPassword } from "./crypto";
import { reportsCollection, usersCollection } from "./db";
import { assertFloorsExist } from "./floors";
import { deleteAllForUser } from "./settings";
import { requireEnv } from "./env";
import { ApiError, isDuplicateKey } from "./http";
import { toAccount, toEmployee, type UserDoc } from "./models";
import { isOwnerEmail, matchOwnerLogin, ownerConfigured } from "./owner";

export const INVITE_DAYS = 7;
export const OTP_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SECONDS = 60;

const DAY_MS = 24 * 60 * 60 * 1000;
const otpKey = () => requireEnv("SESSION_SECRET");

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const DUPLICATE_EMAIL = "A user with this email already exists.";

// --------------------------------------------------------------------------
// Reading
// --------------------------------------------------------------------------

export async function getUserById(id: string): Promise<UserDoc | null> {
  return (await usersCollection()).findOne({ _id: id });
}

export const personOfDoc = (doc: UserDoc): Person => ({ id: doc._id, role: doc.role, allFloors: doc.allFloors, floorIds: doc.floorIds });

/** Mongo version of `canViewPerson` (lib/permissions.ts): whose reports `actor` may see. Keep the two in step. */
export function viewableFilter(actor: Session): Filter<UserDoc> {
  if (actor.role === "employee") return { _id: actor.userId };
  if (actor.role === "admin" && actor.allFloors) return {};
  const onMyFloors: Filter<UserDoc> = { allFloors: false, floorIds: { $in: actor.floorIds }, ...(actor.role === "team-leader" ? { role: { $ne: "admin" } } : {}) };
  return { $or: [{ _id: actor.userId }, onMyFloors] };
}

/** Mongo version of `canManagePerson`, plus the person themselves (so they can find their own row). */
function manageableFilter(actor: Session): Filter<UserDoc> {
  if (actor.role === "admin" && actor.allFloors) return {};
  const onMyFloors: Filter<UserDoc> = { allFloors: false, floorIds: { $in: actor.floorIds }, ...(actor.role === "team-leader" ? { role: "employee" } : {}) };
  return { $or: [{ _id: actor.userId }, onMyFloors] };
}

/** The accounts the Users screen lists for this admin or team leader: everyone they can manage, and themselves. */
export async function listAccounts(actor: Session) {
  const docs = await (await usersCollection()).find(manageableFilter(actor)).toArray();
  docs.sort((a, b) => ROLE_RANK[a.role] - ROLE_RANK[b.role] || a.name.localeCompare(b.name));
  return docs.map(toAccount);
}

/** Everyone reports (admins and team leaders included). You see the people on your floors, an employee only themselves. */
export async function listEmployeesFor(session: Session) {
  const docs = await (await usersCollection()).find(viewableFilter(session)).sort({ name: 1 }).toArray();
  return docs.map(toEmployee);
}

/** The account to act on, or a 403 when `actor` has no say over it. */
async function loadManageable(actor: Session, id: string): Promise<UserDoc> {
  const target = await getUserById(id);
  if (!target) throw new ApiError(404, "User not found.");
  if (!canManagePerson(personOf(actor), personOfDoc(target))) throw new ApiError(403, "You don't manage this person.");
  return target;
}

/**
 * The floors a new or edited account ends up on. `request` is what the caller asked for (either part may be absent
 * on an edit, meaning "leave it"); `current` is the account before the edit (null for a new one).
 *   - Only an admin who has every floor can give anyone every floor, and only to an admin.
 *   - Anyone else can only hand out floors they are on. On an edit, floors of the person that the actor isn't on are
 *     left exactly as they were, so a floor manager can't strip someone from a floor they can't even see.
 *   - Everyone ends up on at least one floor (or on all of them).
 */
async function resolveFloors(
  actor: Session,
  role: UserRole,
  request: { allFloors?: boolean; floorIds?: string[] },
  current: Pick<UserDoc, "allFloors" | "floorIds"> | null,
): Promise<{ allFloors: boolean; floorIds: string[] }> {
  if (request.allFloors && role !== "admin") throw new ApiError(400, "Only admins can have access to every floor.");
  // Staying admin keeps what they had; an ex-admin falls back to choosing floors.
  const wantsAll = (request.allFloors ?? current?.allFloors ?? false) && role === "admin";
  if (wantsAll) {
    if (!current?.allFloors && !canGrantAllFloors(actor)) throw new ApiError(403, "Only an admin with access to every floor can give access to every floor.");
    return { allFloors: true, floorIds: [] };
  }

  const kept = current && !current.allFloors ? current.floorIds : [];
  let floorIds: string[];
  if (request.floorIds === undefined) {
    floorIds = kept;
  } else {
    const requested = await assertFloorsExist(request.floorIds);
    if (!actor.allFloors && !requested.every((id) => actor.floorIds.includes(id))) {
      throw new ApiError(403, "You can only put people on floors you are on yourself.");
    }
    floorIds = actor.allFloors ? requested : [...kept.filter((id) => !actor.floorIds.includes(id)), ...requested];
  }
  if (floorIds.length === 0) throw new ApiError(400, "Choose at least one floor.");
  return { allFloors: false, floorIds };
}

/** Admins who could still sign in without this one. The owner always counts: it can't be disabled or deleted. */
async function countOtherActiveAdmins(excludeId: string): Promise<number> {
  const others = await (await usersCollection()).countDocuments({ role: "admin", status: "active", _id: { $ne: excludeId } });
  return others + (ownerConfigured() ? 1 : 0);
}

// --------------------------------------------------------------------------
// Admin: create, edit, delete
// --------------------------------------------------------------------------

function inviteFields() {
  const token = randomToken();
  return {
    token,
    fields: {
      inviteTokenHash: sha256(token),
      inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * DAY_MS),
      // A fresh link starts onboarding over; any half-finished attempt from an older link is discarded.
      pendingPasswordHash: null,
      otpHash: null,
      otpExpiresAt: null,
      otpAttempts: 0,
      otpSentAt: null,
    },
  };
}

export async function createUser(
  actor: Session,
  input: {
    email: string;
    name: string;
    role: UserRole;
    focus: ReportKind | null;
    allFloors?: boolean;
    floorIds?: string[];
  },
): Promise<{ user: UserDoc; inviteToken: string }> {
  if (!assignableRoles(actor).includes(input.role)) throw new ApiError(403, "You can't create an account with this role.");
  // The owner's address belongs to the owner alone (same message as any taken address, so it isn't revealed).
  if (isOwnerEmail(input.email)) throw new ApiError(409, DUPLICATE_EMAIL);
  const floors = await resolveFloors(actor, input.role, input, null);
  const users = await usersCollection();
  const now = new Date();
  const invite = inviteFields();
  const user: UserDoc = {
    _id: randomUUID(),
    email: normalizeEmail(input.email),
    name: input.name,
    initials: initialsFor(input.name),
    color: EMPLOYEE_COLORS[(await users.countDocuments()) % EMPLOYEE_COLORS.length],
    role: input.role,
    ...floors,
    focus: input.focus,
    status: "invited",
    passwordHash: null,
    emailVerifiedAt: null,
    sessionVersion: 0,
    invitedBy: actor.name,
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
    ...invite.fields,
  };
  try {
    await users.insertOne(user);
  } catch (err) {
    if (isDuplicateKey(err)) throw new ApiError(409, DUPLICATE_EMAIL);
    throw err;
  }
  return { user, inviteToken: invite.token };
}

/** New invitation link for someone who hasn't finished setting up (or who needs a password reset). */
export async function reissueInvite(actor: Session, id: string): Promise<{ user: UserDoc; inviteToken: string }> {
  const invitedBy = actor.name;
  const users = await usersCollection();
  const existing = await loadManageable(actor, id);
  if (existing.status === "disabled") throw new ApiError(409, "Enable this account before sending an invitation.");
  const invite = inviteFields();
  const user = await users.findOneAndUpdate(
    { _id: id },
    { $set: { ...invite.fields, invitedBy, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!user) throw new ApiError(404, "User not found.");
  return { user, inviteToken: invite.token };
}

export interface UserPatch {
  name?: string;
  email?: string;
  role?: UserRole;
  /** null clears it. */
  focus?: ReportKind | null;
  status?: Exclude<UserStatus, "invited">;
  allFloors?: boolean;
  floorIds?: string[];
}

export async function updateUser(actor: Session, id: string, patch: UserPatch): Promise<{ user: UserDoc; inviteToken: string | null }> {
  const users = await usersCollection();
  const target = await loadManageable(actor, id);
  const isSelf = actor.userId === id;

  if (isSelf && patch.role && patch.role !== target.role) throw new ApiError(400, "You can't change your own role.");
  if (isSelf && patch.status && patch.status !== target.status) throw new ApiError(400, "You can't disable your own account.");
  if (patch.role && patch.role !== target.role && !assignableRoles(actor).includes(patch.role)) {
    throw new ApiError(403, "You can't give someone this role.");
  }

  const role = patch.role ?? target.role;
  const focus = patch.focus !== undefined ? patch.focus : target.focus;
  const touchesFloors = patch.floorIds !== undefined || patch.allFloors !== undefined || role !== target.role;
  const floors = touchesFloors ? await resolveFloors(actor, role, patch, target) : { allFloors: target.allFloors, floorIds: target.floorIds };

  let status: UserStatus = target.status;
  if (patch.status === "disabled") status = "disabled";
  if (patch.status === "active" && target.status !== "active") {
    if (!target.emailVerifiedAt || !target.passwordHash) {
      throw new ApiError(400, "They haven't finished setting up yet. Send an invitation instead.");
    }
    status = "active";
  }

  // The workspace must always keep at least one admin who can sign in.
  const losesAdmin = target.role === "admin" && target.status === "active" && (role !== "admin" || status !== "active");
  if (losesAdmin && (await countOtherActiveAdmins(id)) === 0) {
    throw new ApiError(409, "This is the only active admin. Make someone else an admin first.");
  }

  const set: Partial<UserDoc> = { role, ...floors, focus, status, updatedAt: new Date() };
  if (patch.name !== undefined) {
    set.name = patch.name;
    set.initials = initialsFor(patch.name);
  }

  let inviteToken: string | null = null;
  if (patch.email !== undefined && normalizeEmail(patch.email) !== target.email) {
    if (isOwnerEmail(patch.email)) throw new ApiError(409, DUPLICATE_EMAIL);
    if (target.status !== "invited") {
      throw new ApiError(400, "An email address can only be changed before the person accepts their invitation.");
    }
    set.email = normalizeEmail(patch.email);
    // The old link went to the old address, so it must stop working.
    const invite = inviteFields();
    Object.assign(set, invite.fields);
    inviteToken = invite.token;
  }

  const update: { $set: Partial<UserDoc>; $inc?: { sessionVersion: number } } = { $set: set };
  if (status === "disabled" && target.status !== "disabled") {
    // Signs them out everywhere at once and kills any pending invitation or code.
    Object.assign(set, { inviteTokenHash: null, inviteExpiresAt: null, pendingPasswordHash: null, otpHash: null, otpExpiresAt: null });
    inviteToken = null;
    update.$inc = { sessionVersion: 1 };
  } else if (role !== target.role) {
    update.$inc = { sessionVersion: 1 };
  }

  try {
    const user = await users.findOneAndUpdate({ _id: id }, update, { returnDocument: "after" });
    if (!user) throw new ApiError(404, "User not found.");
    return { user, inviteToken };
  } catch (err) {
    if (isDuplicateKey(err)) throw new ApiError(409, DUPLICATE_EMAIL);
    throw err;
  }
}

export async function deleteUser(actor: Session, id: string, withReports: boolean): Promise<void> {
  if (actor.userId === id) throw new ApiError(400, "You can't delete your own account.");
  const users = await usersCollection();
  const target = await loadManageable(actor, id);

  if (target.role === "admin" && target.status === "active" && (await countOtherActiveAdmins(id)) === 0) {
    throw new ApiError(409, "This is the only active admin. Make someone else an admin first.");
  }

  const reports = await reportsCollection();
  if (withReports) {
    await reports.deleteMany({ employeeId: id });
  } else {
    // The reports outlive the account, so remember which floors they belong to: that's how the floors' admins and
    // team leaders keep seeing them. Someone with every floor leaves none, so only admins with every floor see theirs.
    await reports.updateMany({ employeeId: id }, { $set: { orphanFloorIds: target.floorIds } });
    // The reports stay. Ones filed before names were recorded on reports get this person's name now, so they
    // can still be labelled once the account is gone.
    await reports.updateMany({ employeeId: id, employeeName: { $exists: false } }, { $set: { employeeName: target.name } });
  }
  await users.deleteOne({ _id: id });
  await deleteAllForUser(id);
}

// --------------------------------------------------------------------------
// Invitation: choose a password, then confirm the emailed code
// --------------------------------------------------------------------------

async function loadByToken(token: string): Promise<UserDoc> {
  const user = await (await usersCollection()).findOne({ inviteTokenHash: sha256(token) });
  if (!user) throw new ApiError(404, "This invitation link isn't valid. Ask your admin for a new one.");
  if (user.status === "disabled") throw new ApiError(403, "This account has been disabled. Contact your admin.");
  if (!user.inviteExpiresAt || user.inviteExpiresAt < new Date()) {
    throw new ApiError(410, "This invitation has expired. Ask your admin to send a new one.");
  }
  return user;
}

export async function previewInvite(token: string) {
  const user = await loadByToken(token);
  return { name: user.name, email: user.email, step: user.pendingPasswordHash ? ("verify" as const) : ("password" as const) };
}

/** Stores the chosen password as pending and returns the code to email. Nothing takes effect until the code is confirmed. */
export async function acceptInvite(token: string, password: string): Promise<{ user: UserDoc; code: string }> {
  const user = await loadByToken(token);
  const code = generateOtp();
  const now = new Date();
  await (await usersCollection()).updateOne(
    { _id: user._id },
    {
      $set: {
        pendingPasswordHash: await hashPassword(password),
        otpHash: hashOtp(code, user._id, otpKey()),
        otpExpiresAt: new Date(now.getTime() + OTP_MINUTES * 60_000),
        otpAttempts: 0,
        otpSentAt: now,
        updatedAt: now,
      },
    },
  );
  return { user, code };
}

export async function issueNewCode(token: string): Promise<{ user: UserDoc; code: string }> {
  const user = await loadByToken(token);
  if (!user.pendingPasswordHash) throw new ApiError(400, "Choose a password first.");
  const now = new Date();
  if (user.otpSentAt) {
    const wait = Math.ceil((user.otpSentAt.getTime() + OTP_RESEND_SECONDS * 1000 - now.getTime()) / 1000);
    if (wait > 0) throw new ApiError(429, `Please wait ${wait} second${wait === 1 ? "" : "s"} before requesting another code.`);
  }
  const code = generateOtp();
  await (await usersCollection()).updateOne(
    { _id: user._id },
    {
      $set: {
        otpHash: hashOtp(code, user._id, otpKey()),
        otpExpiresAt: new Date(now.getTime() + OTP_MINUTES * 60_000),
        otpAttempts: 0,
        otpSentAt: now,
      },
    },
  );
  return { user, code };
}

/** Checks the code; on success activates the account, applies the new password and returns the user (to sign them in). */
export async function confirmCode(token: string, code: string): Promise<UserDoc> {
  const user = await loadByToken(token);
  if (!user.pendingPasswordHash || !user.otpHash || !user.otpExpiresAt) throw new ApiError(400, "Choose a password first.");
  if (user.otpExpiresAt < new Date()) throw new ApiError(410, "That code has expired. Request a new one.");

  const users = await usersCollection();
  // Count the attempt atomically *before* comparing, so parallel guesses can't exceed the limit.
  const claimed = await users.findOneAndUpdate(
    { _id: user._id, otpAttempts: { $lt: OTP_MAX_ATTEMPTS } },
    { $inc: { otpAttempts: 1 } },
    { returnDocument: "after" },
  );
  if (!claimed || !claimed.otpHash) throw new ApiError(429, "Too many incorrect codes. Request a new code.");

  if (!hashesEqual(hashOtp(code, user._id, otpKey()), claimed.otpHash)) {
    const left = OTP_MAX_ATTEMPTS - claimed.otpAttempts;
    throw new ApiError(400, left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.` : "Incorrect code. Request a new code.");
  }

  const now = new Date();
  const done = await users.findOneAndUpdate(
    { _id: user._id, otpHash: claimed.otpHash },
    {
      $set: {
        passwordHash: claimed.pendingPasswordHash,
        status: "active",
        emailVerifiedAt: claimed.emailVerifiedAt ?? now,
        lastLoginAt: now,
        updatedAt: now,
        pendingPasswordHash: null,
        inviteTokenHash: null,
        inviteExpiresAt: null,
        otpHash: null,
        otpExpiresAt: null,
        otpAttempts: 0,
        otpSentAt: null,
      },
      $inc: { sessionVersion: 1 },
    },
    { returnDocument: "after" },
  );
  if (!done) throw new ApiError(409, "This code has already been used.");
  return done;
}

// --------------------------------------------------------------------------
// Sign-in and password
// --------------------------------------------------------------------------

// Compared against when the email isn't registered, so response time doesn't reveal which addresses are.
let decoyHash: Promise<string> | undefined;

const BAD_LOGIN = "Incorrect email or password.";

export async function verifyLogin(email: string, password: string): Promise<UserDoc> {
  const owner = matchOwnerLogin(email, password);
  if (owner) return owner;

  const users = await usersCollection();
  const user = await users.findOne({ email: normalizeEmail(email) });
  if (!user || !user.passwordHash) {
    decoyHash ??= hashPassword("decoy-password");
    await verifyPassword(password, await decoyHash);
    throw new ApiError(401, BAD_LOGIN);
  }
  if (!(await verifyPassword(password, user.passwordHash))) throw new ApiError(401, BAD_LOGIN);

  // Only someone who knows the right password learns these.
  if (user.status === "invited") throw new ApiError(403, "Finish setting up your account using the link in your invitation email.");
  if (user.status === "disabled") throw new ApiError(403, "This account has been disabled. Contact your admin.");

  const now = new Date();
  await users.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
  return { ...user, lastLoginAt: now };
}

/** Changes the password and signs out every other session. Returns the updated user so the caller can refresh the cookie. */
export async function changePassword(userId: string, currentPassword: string, newPassword: string): Promise<UserDoc> {
  const users = await usersCollection();
  const user = await users.findOne({ _id: userId });
  if (!user?.passwordHash || !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new ApiError(403, "Your current password is incorrect.");
  }
  const updated = await users.findOneAndUpdate(
    { _id: userId },
    { $set: { passwordHash: await hashPassword(newPassword), updatedAt: new Date() }, $inc: { sessionVersion: 1 } },
    { returnDocument: "after" },
  );
  if (!updated) throw new ApiError(404, "User not found.");
  return updated;
}
