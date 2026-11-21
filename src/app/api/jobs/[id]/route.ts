// ============================================================================
// CareerPilot AI — /api/jobs/:id (Phase 3)
// ============================================================================
// GET     Job description detail incl. demand-side extracted skills.
// DELETE  Remove the job description (ownership enforced; matches cascade).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { deleteJob, getJobDetail } from "@/lib/services/job-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await getJobDetail(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await deleteJob(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
