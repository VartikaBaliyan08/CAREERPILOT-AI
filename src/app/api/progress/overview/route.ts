// ============================================================================
// CareerPilot AI — GET /api/progress/overview (Phase 7: Performance Dashboard)
// ============================================================================
// One call behind the Progress History view: metric snapshot series
// (interview score, resume readiness, speech clarity, tasks completed),
// per-module stats, the recent-activity feed and the roadmap milestone
// summary. Auth: requireAuth; every query is scoped to the owning user.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { getPerformanceOverview } from "@/lib/services/progress-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const data = await getPerformanceOverview(auth.sub);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
