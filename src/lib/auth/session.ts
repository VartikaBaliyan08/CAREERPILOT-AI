// ============================================================================
// CareerPilot AI — Session Extraction
// ============================================================================
// Reads the JWT from either the Authorization header (Bearer) or the auth
// cookie. Endpoints use requireAuth() for protected resources.
// ============================================================================

import { AppError } from "@/lib/api/errors";
import { verifyAuthToken, type JwtPayload } from "@/lib/auth/jwt";
import type { NextResponse } from "next/server";

export const AUTH_COOKIE = "cp_token";

/** Cookie lifetime in seconds (7 days — keep in sync with JWT_EXPIRES_IN default). */
const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function extractToken(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim() || null;
  }
  return readCookie(request.headers.get("cookie"), AUTH_COOKIE);
}

export async function getAuthUser(request: Request): Promise<JwtPayload | null> {
  const token = extractToken(request);
  if (!token) return null;
  return verifyAuthToken(token);
}

/** Ownership-checked auth guard for protected endpoints. */
export async function requireAuth(request: Request): Promise<JwtPayload> {
  const user = await getAuthUser(request);
  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }
  return user;
}

/** Attaches the HttpOnly session cookie to a JSON response. */
export function setAuthCookie(response: NextResponse, token: string): void {
  response.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: AUTH_COOKIE_MAX_AGE,
  });
}

/** Clears the session cookie (logout). */
export function clearAuthCookie(response: NextResponse): void {
  response.cookies.set(AUTH_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
