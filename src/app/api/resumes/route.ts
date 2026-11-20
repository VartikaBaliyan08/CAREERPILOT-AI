// ============================================================================
// CareerPilot AI — /api/resumes (Phase 3)
// ============================================================================
// POST   Upload a resume as multipart/form-data (`file` or `text` field).
//        Text extraction, NLP parsing and skill extraction run synchronously.
// GET    List the authenticated user's resumes (newest first).
// ============================================================================

import { Errors, handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseQuery } from "@/lib/api/validate";
import { ResumeListQuerySchema } from "@/lib/services/resumes";
import { listResumes, uploadResume } from "@/lib/services/resume-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      throw Errors.badRequest(
        "Upload must be multipart/form-data with a `file` or `text` field."
      );
    }
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw Errors.badRequest("Malformed multipart payload.");
    }
    const fileEntry = formData.get("file");
    const textEntry = formData.get("text");
    const resume = await uploadResume(auth.sub, {
      file: fileEntry instanceof File ? fileEntry : null,
      text: typeof textEntry === "string" && textEntry.trim().length > 0 ? textEntry : null,
    });
    return ok({ resume });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const query = parseQuery(request, ResumeListQuerySchema);
    const data = await listResumes(auth.sub, query.limit);
    return ok(data);
  } catch (error) {
    return handleRouteError(error);
  }
}
