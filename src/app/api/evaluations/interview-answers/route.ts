// ============================================================================
// CareerPilot AI — /api/evaluations/interview-answers (Phase 6)
// ============================================================================
// GET  Recent Interview Room answer evaluations across the user's sessions,
//      newest first — the "Interview answers" tab of the Evaluation Lab.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseQuery } from "@/lib/api/validate";
import { InterviewAnswersQuerySchema } from "@/lib/services/evaluations";
import { listInterviewAnswerEvaluations } from "@/lib/services/evaluation-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const query = parseQuery(request, InterviewAnswersQuerySchema);
    const data = await listInterviewAnswerEvaluations(auth.sub, query.limit);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
