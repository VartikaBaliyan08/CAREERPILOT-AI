// ============================================================================
// CareerPilot AI — POST /api/voice/transcribe (Phase 6: Voice Interview)
// ============================================================================
// Transcribes a recorded answer (captured in the browser via the WebRTC
// getUserMedia + MediaRecorder pipeline) into text using the ASR SDK.
//
// Contract: multipart/form-data with a single `audio` file field. The
// recording is never persisted here — the client reviews the transcript and
// submits the answer through the existing room flow.
// Auth: requireAuth (any authenticated candidate).
// ============================================================================

import { Errors, handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { transcribeAudio } from "@/lib/services/voice";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireAuth(request);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw Errors.badRequest("Expected multipart/form-data with an `audio` file field.");
    }

    const file = form.get("audio");
    const result = await transcribeAudio(file as File);
    return ok(result, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
