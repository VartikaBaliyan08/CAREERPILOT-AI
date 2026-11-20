// ============================================================================
// CareerPilot AI — /api/skills (Phase 3)
// ============================================================================
// GET  Search the skill taxonomy built from the user's parsed resumes.
//      Query: ?q=<substring>&limit=<1..200> (default 50).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseQuery } from "@/lib/api/validate";
import { SkillSearchQuerySchema } from "@/lib/services/resumes";
import { searchTaxonomy } from "@/lib/services/resume-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await requireAuth(request);
    const query = parseQuery(request, SkillSearchQuerySchema);
    const data = await searchTaxonomy(query.q, query.limit);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
