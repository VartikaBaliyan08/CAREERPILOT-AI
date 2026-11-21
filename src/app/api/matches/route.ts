// ============================================================================
// CareerPilot AI — /api/matches (Phase 3)
// ============================================================================
// GET  List the user's resume-job match reports (newest first), optionally
//      filtered by ?resumeId= or ?jobId=.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseQuery } from "@/lib/api/validate";
import { MatchListQuerySchema } from "@/lib/services/jobs";
import { listMatches } from "@/lib/services/job-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const query = parseQuery(request, MatchListQuerySchema);
    const data = await listMatches(auth.sub, query);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
