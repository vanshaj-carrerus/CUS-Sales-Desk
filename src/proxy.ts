import { NextResponse, type NextRequest } from "next/server";
import { verifyToken } from "@/server/crypto";
import { SESSION_COOKIE, sessionSecret } from "@/server/sessionToken";
import type { UserRole } from "@/types/sales";

/**
 * Page guard: nobody without a valid session cookie gets the app screens, and nobody opens screens meant for a
 * higher role. It only checks the cookie's signature, expiry and role (no database call), so it is a
 * convenience layer. The real enforcement is in the API: every route handler re-checks the account.
 */
const HOME: Record<UserRole, string> = { admin: "/dashboard", "team-leader": "/dashboard", employee: "/calling" };
// Everyone can file reports (/calling, /lead-generation). Admins and team leaders also get these three...
const MANAGER_PAGES = new Set(["/dashboard", "/reports", "/users"]);
// ...and only admins manage the floors themselves and move data in and out.
const ADMIN_PAGES = new Set(["/floors", "/data"]);

const isRole = (role: unknown): role is UserRole => role === "admin" || role === "team-leader" || role === "employee";

export function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const payload = token ? (verifyToken(token, sessionSecret()) as { role?: unknown; exp?: number } | null) : null;
  if (!payload || typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now() || !isRole(payload.role)) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const role = payload.role;
  const path = request.nextUrl.pathname;
  if ((ADMIN_PAGES.has(path) && role !== "admin") || (MANAGER_PAGES.has(path) && role === "employee")) {
    return NextResponse.redirect(new URL(HOME[role], request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard", "/reports", "/users", "/floors", "/data", "/calling", "/lead-generation", "/settings"],
};
