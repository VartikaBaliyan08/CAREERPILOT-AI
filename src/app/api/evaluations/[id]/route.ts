// ============================================================================
// CareerPilot AI — /api/evaluations/:id (Phase 6)
// ============================================================================
// GET     Fetch one practice evaluation (ownership enforced).
// DELETE  Delete a practice evaluation (ownership enforced).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import {
  deleteEvaluation,
  getEvaluation,
} from "@/lib/services/evaluation-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await getEvaluation(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await deleteEvaluation(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
