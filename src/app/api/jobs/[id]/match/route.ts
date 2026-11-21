// ============================================================================
// CareerPilot AI — /api/jobs/:id/match (Phase 3)
// ============================================================================
// POST  Match one of the user's resumes against this job via the AI service's
//       lexical matching engine. Body: { resumeId }. The report upserts into
//       resume_matches (one row per resume/job pair) and returns the match
//       plus demand-side signals and derived improvement suggestions.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody } from "@/lib/api/validate";
import { MatchRequestSchema } from "@/lib/services/jobs";
import { buildSuggestions, matchResumeToJob } from "@/lib/services/job-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id: jobId } = await context.params;
    const { resumeId } = await parseJsonBody(request, MatchRequestSchema);
    const run = await matchResumeToJob(auth.sub, jobId, resumeId);
    const suggestions = buildSuggestions(run.match.missingSkills, run.jobSkills);
    return ok({ ...run, suggestions });
  } catch (error) {
    return handleRouteError(error);
  }
}
