// ============================================================================
// CareerPilot AI — GET /api/interviews/:id/speech (Phase 6: Voice Interview)
// ============================================================================
// Delivery analytics for a voice session: per-answer speech metrics (WPM,
// fillers, pauses, clarity / confidence / pacing / vocabulary) plus session
// averages. Powers the "Delivery metrics" panel in the voice interview room.
// Auth: requireAuth + ownership check.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { getInterviewSpeech } from "@/lib/services/interview-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const data = await getInterviewSpeech(auth.sub, id);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
