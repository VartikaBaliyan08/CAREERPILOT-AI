// ============================================================================
// CareerPilot AI — /api/evaluations (Phase 6)
// ============================================================================
// POST  Evaluate an answer against its question rubric via the AI service and
//       persist the practice evaluation (Evaluation Lab).
// GET   List the user's practice evaluations, newest first.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, parseQuery } from "@/lib/api/validate";
import {
  CreateEvaluationSchema,
  EvaluationListQuerySchema,
} from "@/lib/services/evaluations";
import {
  createEvaluation,
  listEvaluations,
} from "@/lib/services/evaluation-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const input = await parseJsonBody(request, CreateEvaluationSchema);
    const data = await createEvaluation(auth.sub, input);
    return ok(data, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const query = parseQuery(request, EvaluationListQuerySchema);
    const data = await listEvaluations(auth.sub, query.limit);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
