// ============================================================================
// CareerPilot AI — POST /api/auth/logout
// ============================================================================
// Clears the session cookie. With stateless JWTs, invalidation happens
// client-side by dropping the cookie; the server keeps no session table.
// ============================================================================

import { ok } from "@/lib/api/response";
import { clearAuthCookie } from "@/lib/auth/session";

export async function POST() {
  const response = ok({ signedOut: true });
  clearAuthCookie(response);
  return response;
}
