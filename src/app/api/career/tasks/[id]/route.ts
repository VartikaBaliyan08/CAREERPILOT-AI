// ============================================================================
// CareerPilot AI — /api/career/tasks/:id (Phase 7: Career Coach & Roadmap)
// ============================================================================
// PATCH Update a learning task — status (PENDING | IN_PROGRESS | COMPLETED)
// and/or due date. Ownership is enforced through the parent roadmap.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody } from "@/lib/api/validate";
import { UpdateTaskSchema } from "@/lib/services/career";
import { updateTask } from "@/lib/services/career-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const input = await parseJsonBody(request, UpdateTaskSchema);
    const data = await updateTask(auth.sub, id, input);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
