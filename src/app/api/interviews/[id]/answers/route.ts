// ============================================================================
// CareerPilot AI — /api/interviews/:id/answers (Phase 5)
// ============================================================================
// POST  Submit the answer for the current question. The AI service evaluates
//       it against the question rubric, the evaluation is persisted with the
//       answer, and the adaptive engine selects the next question (possibly
//       a targeted replacement — an adaptation reason is returned).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody } from "@/lib/api/validate";
import { SubmitAnswerSchema } from "@/lib/services/interviews";
import { submitAnswer } from "@/lib/services/interview-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const input = await parseJsonBody(request, SubmitAnswerSchema);
    const data = await submitAnswer(auth.sub, id, input);
    return ok(data, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
