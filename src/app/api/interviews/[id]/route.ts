// ============================================================================
// CareerPilot AI — /api/interviews/:id (Phase 4)
// ============================================================================
// GET     Session detail incl. the full generated question set with rubrics.
// DELETE  Remove the session (ownership enforced; questions cascade).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { deleteInterview, getInterviewDetail } from "@/lib/services/interview-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await getInterviewDetail(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await deleteInterview(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
