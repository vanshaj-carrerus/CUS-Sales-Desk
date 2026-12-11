import type { UserRole } from "@/types/sales";
import { requireEnv } from "./env";

/** Shared by `auth.ts` (route handlers) and `proxy.ts` (page guard); free of Next and database imports. */
export const SESSION_COOKIE = "cus_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface TokenPayload {
  /** User id. */
  sub: string;
  role: UserRole;
  /** The user's `sessionVersion` when the cookie was issued. */
  ver: number;
  /** Expiry, seconds since epoch. */
  exp: number;
}

export function sessionSecret(): string {
  const value = requireEnv("SESSION_SECRET");
  if (value.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters.");
  return value;
}
