// ============================================================================
// CareerPilot AI — POST /api/voice/speak (Phase 6: Voice Interview)
// ============================================================================
// Interviewer voice: converts question text into WAV audio via the TTS SDK
// (LRU-cached server-side so repeated read-alouds are instant). The audio is
// returned base64-encoded inside the standard envelope; clients fall back to
// the browser SpeechSynthesis reader when this endpoint returns 501/502.
// Auth: requireAuth (any authenticated candidate).
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody } from "@/lib/api/validate";
import { SpeakSchema, speakText } from "@/lib/services/voice";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireAuth(request);
    const input = await parseJsonBody(request, SpeakSchema);
    const result = await speakText(input.text, input.voice);
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
