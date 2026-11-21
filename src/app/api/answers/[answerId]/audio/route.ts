// ============================================================================
// CareerPilot AI — GET /api/answers/:answerId/audio (Phase 6: Voice Interview)
// ============================================================================
// Streams a stored answer recording back to its owner (transcript replay in
// the interview room). Binary media response — intentionally outside the JSON
// envelope; media players cannot parse envelopes.
// Auth: requireAuth + ownership (answer → interview → user).
// ============================================================================

import { Errors, handleRouteError } from "@/lib/api/errors";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { isSafeRecordingFileName, normalizeAudioMime } from "@/lib/services/voice";
import { readFile, stat } from "fs/promises";
import path from "path";

export const runtime = "nodejs";

const RECORDINGS_DIR = path.join(process.cwd(), "db", "recordings");

const EXT_MIME: Record<string, string> = {
  webm: "audio/webm",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
};

interface RouteContext {
  params: Promise<{ answerId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { answerId } = await context.params;

    // Ownership: answer → interview → user.
    const answer = await db.interviewAnswer.findFirst({
      where: { id: answerId },
      select: { interview: { select: { userId: true } } },
    });
    if (!answer || answer.interview.userId !== auth.sub) {
      throw Errors.notFound("Recording not found.");
    }

    // The storage file name rides in `?f=` and is strictly validated to
    // "<answerId>.<ext>" — no path traversal is possible.
    const url = new URL(request.url);
    const fileName = url.searchParams.get("f") ?? "";
    if (!isSafeRecordingFileName(answerId, fileName)) {
      throw Errors.badRequest("Invalid recording reference.");
    }

    const filePath = path.join(RECORDINGS_DIR, fileName);
    try {
      await stat(filePath);
    } catch {
      throw Errors.notFound("Recording not found.");
    }
    const audio = await readFile(filePath);

    const extension = fileName.split(".").pop() ?? "webm";
    const mimeType = normalizeAudioMime(EXT_MIME[extension] ?? "audio/webm") ?? "audio/webm";

    return new Response(new Uint8Array(audio), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(audio.length),
        "Cache-Control": "private, no-store",
        "Accept-Ranges": "none",
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
