// ============================================================================
// CareerPilot AI — /api/progress (Phase 7: Progress metric history)
// ============================================================================
// GET Metric snapshots for the trend charts (AVG_INTERVIEW_SCORE, RESUME_ATS,
//     SPEECH_CLARITY, TASKS_COMPLETED). Optional metric filter + limit.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseQuery } from "@/lib/api/validate";
import { ProgressQuerySchema } from "@/lib/services/career";
import { getProgressHistory } from "@/lib/services/career-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const query = parseQuery(request, ProgressQuerySchema);
    const data = await getProgressHistory(auth.sub, query);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
