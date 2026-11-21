// ============================================================================
// CareerPilot AI — /api/evaluations/summary (Phase 6)
// ============================================================================
// GET  Cross-session evaluation summary: blends practice evaluations with the
//      Interview Room's per-answer evaluations into one set of averages plus
//      best/latest overall scores, for the Evaluation Lab stat cards.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { getEvaluationSummary } from "@/lib/services/evaluation-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const data = await getEvaluationSummary(auth.sub);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
