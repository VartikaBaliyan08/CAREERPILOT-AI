// ============================================================================
// CareerPilot AI — /api/interviews (Phase 4)
// ============================================================================
// POST   Create an interview session (role, mode, difficulty, question count
//        and personalization sources). References are validated up front.
// GET    List the authenticated user's sessions (newest first).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, parseQuery } from "@/lib/api/validate";
import { CreateInterviewSchema, InterviewListQuerySchema } from "@/lib/services/interviews";
import { createInterview, listInterviews } from "@/lib/services/interview-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const input = await parseJsonBody(request, CreateInterviewSchema);
    const data = await createInterview(auth.sub, input);
    return ok(data, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const query = parseQuery(request, InterviewListQuerySchema);
    const data = await listInterviews(auth.sub, query.limit);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
