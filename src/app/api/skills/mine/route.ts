// ============================================================================
// CareerPilot AI — /api/skills/mine (Phase 3)
// ============================================================================
// GET  The authenticated candidate's skill graph: one entry per skill with
//      the highest-confidence observation across resumes (source RESUME).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { getMySkills } from "@/lib/services/resume-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const data = await getMySkills(auth.sub);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
