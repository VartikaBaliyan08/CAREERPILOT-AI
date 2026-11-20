// ============================================================================
// CareerPilot AI — POST /api/auth/register
// ============================================================================
// Creates an account (bcrypt-hashed password), issues a JWT and sets the
// HttpOnly session cookie. Returns { token, user }.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { setAuthCookie } from "@/lib/auth/session";
import { RegisterSchema } from "@/lib/services/auth";
import { registerUser } from "@/lib/services/auth-service";
import { parseJsonBody } from "@/lib/api/validate";

export async function POST(request: Request) {
  try {
    const input = await parseJsonBody(request, RegisterSchema);
    const result = await registerUser(input);
    const response = ok(result);
    setAuthCookie(response, result.token);
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
