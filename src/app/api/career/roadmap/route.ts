// ============================================================================
// CareerPilot AI — /api/career/roadmap (Phase 7: Career Coach & Roadmap)
// ============================================================================
// POST  Generate a personalized roadmap — AI planner grounded with explicit
//       focus areas (or the user's latest match-report skill gaps). Replaces
//       the current roadmap in one transaction.
// GET   Fetch the current roadmap with milestones, tasks, resources and stats.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody } from "@/lib/api/validate";
import { GenerateRoadmapSchema } from "@/lib/services/career";
import { generateRoadmap, getRoadmap } from "@/lib/services/career-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const input = await parseJsonBody(request, GenerateRoadmapSchema);
    const data = await generateRoadmap(auth.sub, input);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const data = await getRoadmap(auth.sub);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
