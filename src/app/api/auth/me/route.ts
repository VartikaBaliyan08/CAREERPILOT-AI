// ============================================================================
// CareerPilot AI — GET /api/auth/me
// ============================================================================
// Resolves the current user from the JWT (cookie or Bearer header).
// Returns 401 with the standard envelope when unauthenticated.
// ============================================================================

import { db } from "@/lib/db";
import { Errors, handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { toAuthUserDto } from "@/lib/services/auth-service";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const user = await db.user.findUnique({ where: { id: auth.sub } });
    if (!user) throw Errors.notFound("User not found");
    return ok({ user: toAuthUserDto(user) });
  } catch (error) {
    return handleRouteError(error);
  }
}
