// ============================================================================
// CareerPilot AI — /api/interviews/:id/questions/generate (Phase 4)
// ============================================================================
// POST  Generate (or regenerate) the personalized question set for this
//       session via the AI service. Uses the session's stored config
//       (role, seniority, difficulty, count) and its snapshotted
//       personalization sources (resume text, job text).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { generateQuestions } from "@/lib/services/interview-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await generateQuestions(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
