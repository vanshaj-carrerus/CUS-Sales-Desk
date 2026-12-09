import { randomUUID } from "node:crypto";
import { EMPLOYEE_COLORS, initialsFor } from "@/lib/employees";
import type { ReportKind, Session, UserRole, UserStatus } from "@/types/sales";
import { generateOtp, hashOtp, hashPassword, hashesEqual, randomToken, safeEqual, sha256, verifyPassword } from "./crypto";
import { reportsCollection, usersCollection } from "./db";
import { deleteAllForUser } from "./settings";
import { requireEnv } from "./env";
import { ApiError, isDuplicateKey } from "./http";
import { BLANK_USER, toAccount, toEmployee, type UserDoc } from "./models";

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

export async function listAccounts() {
  const docs = await (await usersCollection()).find().sort({ role: 1, name: 1 }).toArray();
  return docs.map(toAccount);
}

/** Everyone reports (admins included). Admins see all of them; anyone else only ever sees themselves. */
export async function listEmployeesFor(session: Session) {
  const users = await usersCollection();
  if (session.role === "admin") {
    return (await users.find().sort({ name: 1 }).toArray()).map(toEmployee);
  }
  const me = await users.findOne({ _id: session.userId });
  return me ? [toEmployee(me)] : [];
}

async function countOtherActiveAdmins(excludeId: string): Promise<number> {
  return (await usersCollection()).countDocuments({ role: "admin", status: "active", _id: { $ne: excludeId } });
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

export async function createUser(input: {
  email: string;
  name: string;
  role: UserRole;
  focus: ReportKind | null;
  invitedBy: string;
}): Promise<{ user: UserDoc; inviteToken: string }> {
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
    focus: input.focus,
    status: "invited",
    passwordHash: null,
    emailVerifiedAt: null,
    sessionVersion: 0,
    invitedBy: input.invitedBy,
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
export async function reissueInvite(id: string, invitedBy: string): Promise<{ user: UserDoc; inviteToken: string }> {
  const users = await usersCollection();
  const existing = await users.findOne({ _id: id });
  if (!existing) throw new ApiError(404, "User not found.");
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
}

export async function updateUser(actor: Session, id: string, patch: UserPatch): Promise<{ user: UserDoc; inviteToken: string | null }> {
  const users = await usersCollection();
  const target = await users.findOne({ _id: id });
  if (!target) throw new ApiError(404, "User not found.");
  const isSelf = actor.userId === id;

  if (isSelf && patch.role && patch.role !== target.role) throw new ApiError(400, "You can't change your own role.");
  if (isSelf && patch.status && patch.status !== target.status) throw new ApiError(400, "You can't disable your own account.");

  const role = patch.role ?? target.role;
  const focus = patch.focus !== undefined ? patch.focus : target.focus;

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

  const set: Partial<UserDoc> = { role, focus, status, updatedAt: new Date() };
  if (patch.name !== undefined) {
    set.name = patch.name;
    set.initials = initialsFor(patch.name);
  }

  let inviteToken: string | null = null;
  if (patch.email !== undefined && normalizeEmail(patch.email) !== target.email) {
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
  const target = await users.findOne({ _id: id });
  if (!target) throw new ApiError(404, "User not found.");

  if (target.role === "admin" && target.status === "active" && (await countOtherActiveAdmins(id)) === 0) {
    throw new ApiError(409, "This is the only active admin. Make someone else an admin first.");
  }

  const reports = await reportsCollection();
  const reportCount = await reports.countDocuments({ employeeId: id });
  if (reportCount > 0 && !withReports) {
    throw new ApiError(
      409,
      `${target.name} has ${reportCount} report${reportCount === 1 ? "" : "s"}. Disable the account to keep them, or delete the account together with its reports.`,
    );
  }
  if (reportCount > 0) await reports.deleteMany({ employeeId: id });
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
// First admin
// --------------------------------------------------------------------------

/**
 * Nobody exists yet to invite the very first admin, so ADMIN_EMAIL + ADMIN_PASSWORD from the environment
 * create that one account the first time they are used to sign in. It only ever happens while the
 * workspace has no admin at all; after that the environment values are ignored.
 */
export async function bootstrapAdminIfNeeded(email: string, password: string): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword || adminPassword.length < 8) return;
  if (normalizeEmail(email) !== adminEmail || !safeEqual(password, adminPassword)) return;

  const users = await usersCollection(); // opening the database also applies the schema (unique email index)
  if ((await users.countDocuments({ role: "admin" }, { limit: 1 })) > 0) return;

  const name = process.env.ADMIN_NAME?.trim() || "Admin";
  const now = new Date();
  try {
    await users.insertOne({
      ...BLANK_USER,
      _id: randomUUID(),
      email: adminEmail,
      name,
      initials: initialsFor(name),
      color: EMPLOYEE_COLORS[0],
      role: "admin",
      focus: null,
      status: "active",
      passwordHash: await hashPassword(adminPassword),
      emailVerifiedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    // A concurrent first sign-in already created it.
    if (!isDuplicateKey(err)) throw err;
  }
}

// --------------------------------------------------------------------------
// Sign-in and password
// --------------------------------------------------------------------------

// Compared against when the email isn't registered, so response time doesn't reveal which addresses are.
let decoyHash: Promise<string> | undefined;

const BAD_LOGIN = "Incorrect email or password.";

export async function verifyLogin(email: string, password: string): Promise<UserDoc> {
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
