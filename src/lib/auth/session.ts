// ============================================================================
// CareerPilot AI — Session Extraction
// ============================================================================
// Reads the JWT from either the Authorization header (Bearer) or the auth
// cookie. Endpoints use requireAuth() for protected resources.
// ============================================================================

import { AppError } from "@/lib/api/errors";
import { verifyAuthToken, type JwtPayload } from "@/lib/auth/jwt";

export const AUTH_COOKIE = "cp_token";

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
