// ============================================================================
// CareerPilot AI — /api/matches/:id (Phase 3)
// ============================================================================
// DELETE  Remove a match report (ownership enforced through the parent
//         resume; jobs/matched rows cascade per schema).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { deleteMatch } from "@/lib/services/job-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await deleteMatch(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
