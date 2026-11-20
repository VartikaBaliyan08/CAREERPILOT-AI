// ============================================================================
// CareerPilot AI — POST /api/auth/login
// ============================================================================
// Verifies credentials (constant error message, no account enumeration),
// issues a JWT and sets the HttpOnly session cookie. Returns { token, user }.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { setAuthCookie } from "@/lib/auth/session";
import { LoginSchema } from "@/lib/services/auth";
import { loginUser } from "@/lib/services/auth-service";
import { parseJsonBody } from "@/lib/api/validate";

export async function POST(request: Request) {
  try {
    const input = await parseJsonBody(request, LoginSchema);
    const result = await loginUser(input);
    const response = ok(result);
    setAuthCookie(response, result.token);
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
