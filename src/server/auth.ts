import "server-only";
import { cookies } from "next/headers";
import { isManager } from "@/lib/permissions";
import type { Session } from "@/types/sales";
import { signToken, verifyToken } from "./crypto";
import { ApiError } from "./http";
import { OWNER_ID, toSession, type UserDoc } from "./models";
import { ownerDoc } from "./owner";
import { getUserById } from "./users";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, sessionSecret, type TokenPayload } from "./sessionToken";

export async function startSession(user: UserDoc): Promise<void> {
  const payload: TokenPayload = {
    sub: user._id,
    role: user.role,
    ver: user.sessionVersion,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  (await cookies()).set(SESSION_COOKIE, signToken(payload, sessionSecret()), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/**
 * The signed-in user, or null. The signature only proves we issued the cookie, so the account is
 * re-checked in the database on every request: disabling someone, demoting them, or changing
 * their password takes effect immediately instead of when the cookie would have expired.
 */
export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = verifyToken(token, sessionSecret());
  if (!isPayload(payload) || payload.exp * 1000 < Date.now()) return null;

  // The owner isn't in the database: it is checked against the environment (and a password change there ends the session).
  if (payload.sub === OWNER_ID) {
    const owner = ownerDoc();
    return owner && owner.sessionVersion === payload.ver && payload.role === "admin" ? toSession(owner) : null;
  }

  const user = await getUserById(payload.sub);
  if (!user || user.status !== "active" || user.sessionVersion !== payload.ver || user.role !== payload.role) return null;
  return toSession(user);
}

function isPayload(value: unknown): value is TokenPayload {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.sub === "string" &&
    typeof v.ver === "number" &&
    typeof v.exp === "number" &&
    (v.role === "admin" || v.role === "team-leader" || v.role === "employee")
  );
}

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Please sign in.");
  return session;
}

export async function requireAdmin(): Promise<Session> {
  const session = await requireSession();
  if (session.role !== "admin") throw new ApiError(403, "Only admins can do this.");
  return session;
}

/** Admins and team leaders: the people who look after others. What they may do to whom is checked per person. */
export async function requireManager(): Promise<Session> {
  const session = await requireSession();
  if (!isManager(session.role)) throw new ApiError(403, "Only admins and team leaders can do this.");
  return session;
}


