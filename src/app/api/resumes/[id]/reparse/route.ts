// ============================================================================
// CareerPilot AI — POST /api/resumes/:id/reparse (Phase 3)
// ============================================================================
// Re-runs the NLP pipeline (structure parse + skill extraction) on the
// stored raw text — recovery path when the NLP engine was unavailable at
// upload time. Ownership enforced.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { reparseResume } from "@/lib/services/resume-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const resume = await reparseResume(auth.sub, id);
    return ok({ resume });
  } catch (error) {
    return handleRouteError(error);
  }
}
