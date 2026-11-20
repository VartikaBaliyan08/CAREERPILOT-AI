// ============================================================================
// CareerPilot AI — GET/PATCH /api/users/me
// ============================================================================
// GET  → account bundle: { user, profile }
// PATCH → account field updates (currently display name)
// Ownership by construction: both handlers scope to the JWT subject.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { UpdateUserSchema } from "@/lib/services/profiles";
import { getUserBundle, updateUser } from "@/lib/services/users-service";
import { parseJsonBody } from "@/lib/api/validate";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const bundle = await getUserBundle(auth.sub);
    return ok(bundle);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    const input = await parseJsonBody(request, UpdateUserSchema);
    const user = await updateUser(auth.sub, input);
    return ok({ user });
  } catch (error) {
    return handleRouteError(error);
  }
}
