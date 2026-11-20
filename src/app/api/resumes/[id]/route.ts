// ============================================================================
// CareerPilot AI — /api/resumes/:id (Phase 3)
// ============================================================================
// GET     Resume detail incl. parsed structure + raw extracted text.
// DELETE  Remove the resume (ownership enforced; skills cascade).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { deleteResume, getResumeDetail } from "@/lib/services/resume-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await getResumeDetail(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await deleteResume(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
