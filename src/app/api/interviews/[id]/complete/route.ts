// ============================================================================
// CareerPilot AI — /api/interviews/:id/complete (Phase 5)
// ============================================================================
// POST  Finish the session: aggregates per-answer evaluations into the
//       session report (overall score, verdict, strengths, improvements,
//       skill breakdown) and snapshots the score into progress_history.
//       Idempotent for completed sessions (replays the stored report).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { completeInterview } from "@/lib/services/interview-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await completeInterview(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
