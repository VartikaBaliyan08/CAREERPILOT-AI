// ============================================================================
// CareerPilot AI — GET /api/speech/overview (Phase 6: Speech Analytics)
// ============================================================================
// Cross-session delivery analytics for voice interviews: KPI totals, the
// chronological per-answer trend, merged filler-word histogram and per-session
// summaries. Auth: requireAuth; every query is scoped to the owning user.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { getSpeechOverview } from "@/lib/services/speech";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const data = await getSpeechOverview(auth.sub);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
