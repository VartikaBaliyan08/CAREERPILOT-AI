// ============================================================================
// CareerPilot AI — /api/jobs (Phase 3)
// ============================================================================
// POST   Create a job description (title, meta, full post text). Demand-side
//        skill extraction runs synchronously and is best-effort.
// GET    List the authenticated user's job descriptions (newest first).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, parseQuery } from "@/lib/api/validate";
import { CreateJobSchema, JobListQuerySchema } from "@/lib/services/jobs";
import { createJob, listJobs } from "@/lib/services/job-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const input = await parseJsonBody(request, CreateJobSchema);
    const data = await createJob(auth.sub, input);
    return ok(data, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const query = parseQuery(request, JobListQuerySchema);
    const data = await listJobs(auth.sub, query.limit);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
