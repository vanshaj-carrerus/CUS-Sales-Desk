import { NextResponse, type NextRequest } from "next/server";
import { verifyToken } from "@/server/crypto";
import { SESSION_COOKIE, sessionSecret } from "@/server/sessionToken";

/**
 * Page guard: nobody without a valid session cookie gets the app screens, and nobody opens the other
 * role's screens. It only checks the cookie's signature, expiry and role (no database call), so it is a
 * convenience layer. The real enforcement is in the API: every route handler re-checks the account.
 */
const HOME = { admin: "/dashboard", employee: "/calling" } as const;
// Everyone can file reports (/calling, /lead-generation); only admins get the rest.
const ADMIN_ONLY_PAGES = new Set(["/dashboard", "/reports", "/users"]);

export function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const payload = token ? (verifyToken(token, sessionSecret()) as { role?: string; exp?: number } | null) : null;
  const valid = payload && typeof payload.exp === "number" && payload.exp * 1000 > Date.now() && (payload.role === "admin" || payload.role === "employee");

  if (!valid) return NextResponse.redirect(new URL("/", request.url));

  if (ADMIN_ONLY_PAGES.has(request.nextUrl.pathname) && payload.role !== "admin") return NextResponse.redirect(new URL(HOME[payload.role as "admin" | "employee"], request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard", "/reports", "/users", "/calling", "/lead-generation", "/settings"],
};
