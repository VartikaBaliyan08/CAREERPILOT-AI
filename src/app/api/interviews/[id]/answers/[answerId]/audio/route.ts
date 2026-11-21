// ============================================================================
// CareerPilot AI — POST /api/interviews/:id/answers/:answerId/audio
// (Phase 6: Voice Interview)
// ============================================================================
// Attaches the raw WebRTC/MediaRecorder recording to a submitted voice answer
// so it can be replayed from the transcript. Call after the answer exists
// (the room submits the transcript first, then uploads the audio).
//
// Contract: multipart/form-data — `audio` file, optional `durationSec` field.
// The file is stored under db/recordings/<answerId>.<ext>; the answer's
// audioUrl points at the authenticated playback route.
// Auth: requireAuth + session ownership (interview must belong to the caller).
// ============================================================================

import { Errors, handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { readRecordingUpload } from "@/lib/services/voice";
import { mkdir, writeFile } from "fs/promises";
import path from "path";

export const runtime = "nodejs";

const RECORDINGS_DIR = path.join(process.cwd(), "db", "recordings");

interface RouteContext {
  params: Promise<{ id: string; answerId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { id, answerId } = await context.params;

    // Ownership: the session must belong to the caller.
    const interview = await db.interview.findFirst({
      where: { id, userId: auth.sub },
      select: { id: true },
    });
    if (!interview) throw Errors.notFound("Session not found.");

    // The answer must exist and belong to that session.
    const answer = await db.interviewAnswer.findFirst({
      where: { id: answerId, interviewId: id },
      select: { id: true },
    });
    if (!answer) throw Errors.notFound("Answer not found in this session.");

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw Errors.badRequest("Expected multipart/form-data with an `audio` file field.");
    }

    const upload = await readRecordingUpload(form.get("audio") as File);

    // Optional server-side duration correction (client-measured).
    let durationSec: number | null = null;
    const rawDuration = form.get("durationSec");
    if (typeof rawDuration === "string" && rawDuration.trim() !== "") {
      const parsed = Number(rawDuration);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 7200) {
        durationSec = Math.round(parsed);
      }
    }

    const fileName = `${answerId}.${upload.extension}`;
    await mkdir(RECORDINGS_DIR, { recursive: true });
    await writeFile(path.join(RECORDINGS_DIR, fileName), upload.buffer);

    const audioUrl = `/api/answers/${answerId}/audio?f=${fileName}`;
    await db.interviewAnswer.update({
      where: { id: answerId },
      data: {
        audioUrl,
        ...(durationSec !== null ? { durationSec } : {}),
      },
    });

    return ok({ audioUrl, durationSec, mimeType: upload.mimeType }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
