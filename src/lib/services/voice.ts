// ============================================================================
// CareerPilot AI — Voice Pipeline Service (Phase 6: Voice Interview)
// ============================================================================
// Server-side voice capabilities for the voice interview room:
//
//   transcribeAudio  — MediaRecorder/WebRTC recordings (webm/opus, mp4, wav,
//                      mp3, ogg) → transcript via the ASR SDK.
//   speakText        — interviewer voice: question text → WAV audio via the
//                      TTS SDK, with an in-memory LRU cache so replaying or
//                      auto-reading a question is instant.
//
// z-ai-web-dev-sdk is imported lazily and runs server-side only. Failures
// surface as structured AppErrors: invalid input → 422, provider failures →
// 502 UPSTREAM_ERROR (the client keeps the recording and may type instead).
// ============================================================================

import { createHash } from "crypto";
import { z } from "zod";
import { AppError, Errors } from "@/lib/api/errors";

// ---------------------------------------------------------------------------
// Limits + contracts
// ---------------------------------------------------------------------------

export const VOICE_LIMITS = {
  /** Hard cap for uploaded answer recordings. */
  MAX_AUDIO_BYTES: 20 * 1024 * 1024,
  /** TTS input contract (SDK maximum). */
  MAX_SPEAK_CHARS: 1024,
  /** Mirrors the client-side recorder auto-stop. */
  MAX_RECORDING_SEC: 300,
} as const;

/** Interviewer voices available through the TTS SDK. */
export const TTS_VOICES = [
  "tongtong",
  "chuichui",
  "xiaochen",
  "jam",
  "kazi",
  "douji",
  "luodo",
] as const;
export type TtsVoice = (typeof TTS_VOICES)[number];

/** Default interviewer voice (calm, formal English delivery). */
export const INTERVIEWER_VOICE: TtsVoice = "jam";

export const ASR_ENGINE_ID = "zai-asr-v1";
export const TTS_ENGINE_ID = "zai-tts-v1";

export interface TranscriptionResult {
  transcript: string;
  engine: string;
  /** Normalized audio/mime label the recording was recognized as. */
  mimeType: string;
}

export interface SpeakResult {
  audioBase64: string;
  mimeType: "audio/wav";
  voice: TtsVoice;
  cached: boolean;
  engine: string;
}

/** Body contract for POST /api/voice/speak. */
export const SpeakSchema = z.object({
  text: z
    .string()
    .trim()
    .min(2, "Question text is required")
    .max(VOICE_LIMITS.MAX_SPEAK_CHARS, `Voice input is limited to ${VOICE_LIMITS.MAX_SPEAK_CHARS} characters`),
  voice: z.enum(TTS_VOICES).optional(),
});
export type SpeakInput = z.infer<typeof SpeakSchema>;

// ---------------------------------------------------------------------------
// Audio input validation
// ---------------------------------------------------------------------------

const MIME_EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

/** Accepts raw browser mime types (including ";codecs=…" suffixes). */
export function normalizeAudioMime(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const base = raw.split(";")[0].trim().toLowerCase();
  const aliases: Record<string, string> = {
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/mp3": "audio/mpeg",
    "audio/m4a": "audio/mp4",
    "audio/x-m4a": "audio/mp4",
    "audio/webm3": "audio/webm",
  };
  return aliases[base] ?? base;
}

export function audioMimeExtension(normalized: string): string | null {
  return MIME_EXTENSIONS[normalized] ?? null;
}

/**
 * Validates a storage file name for recordings ("<cuid>.<ext>") so the
 * playback route can never be tricked into reading arbitrary paths.
 */
export function isSafeRecordingFileName(answerId: string, fileName: string): boolean {
  const exts = Object.values(MIME_EXTENSIONS).join("|");
  return new RegExp(`^${answerId}\\.(?:${exts})$`).test(fileName);
}

async function assertUploadable(file: File): Promise<{ buffer: Buffer; mimeType: string }> {
  if (!(file instanceof File) || file.size === 0) {
    throw Errors.unprocessable("No audio was attached to the request.");
  }
  if (file.size > VOICE_LIMITS.MAX_AUDIO_BYTES) {
    throw Errors.unprocessable(
      `Recording is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Keep answers under ${
        VOICE_LIMITS.MAX_AUDIO_BYTES / 1024 / 1024
      } MB.`
    );
  }
  const mimeType = normalizeAudioMime(file.type) ?? "audio/webm";
  if (!(mimeType in MIME_EXTENSIONS)) {
    throw Errors.unprocessable(
      `Unsupported recording format "${file.type || "unknown"}". Use your browser's recorder output (webm, mp4, wav, mp3 or ogg).`
    );
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  return { buffer, mimeType };
}

export interface RecordingUpload {
  buffer: Buffer;
  mimeType: string;
  /** File extension for on-disk storage (webm | m4a | mp3 | wav | ogg). */
  extension: string;
}

/** Shared validation for browser recordings (transcription + storage upload). */
export async function readRecordingUpload(file: File): Promise<RecordingUpload> {
  const { buffer, mimeType } = await assertUploadable(file);
  return { buffer, mimeType, extension: MIME_EXTENSIONS[mimeType] };
}

// ---------------------------------------------------------------------------
// Lazy SDK singleton (backend-only)
// ---------------------------------------------------------------------------

type ZaiClient = Awaited<ReturnType<typeof import("z-ai-web-dev-sdk").default.create>>;
let zaiPromise: Promise<ZaiClient> | null = null;

async function getZai(): Promise<ZaiClient> {
  if (!zaiPromise) {
    zaiPromise = import("z-ai-web-dev-sdk").then((mod) => mod.default.create());
  }
  return zaiPromise;
}

// ---------------------------------------------------------------------------
// ASR — answer recordings → transcript
// ---------------------------------------------------------------------------

export async function transcribeAudio(file: File): Promise<TranscriptionResult> {
  const { buffer, mimeType } = await assertUploadable(file);

  let text = "";
  try {
    const zai = await getZai();
    const response = await zai.audio.asr.create({ file_base64: buffer.toString("base64") });
    text = (response?.text ?? "").trim();
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error("[voice] ASR provider failure:", error);
    throw Errors.upstream(
      "Speech recognition is temporarily unavailable — your recording is kept, and you can type the answer instead."
    );
  }

  if (!text || text.replace(/\s+/g, "").length === 0) {
    throw Errors.unprocessable(
      "No speech was detected in the recording — check your microphone and try again, or type the answer."
    );
  }

  return { transcript: text, engine: ASR_ENGINE_ID, mimeType };
}

// ---------------------------------------------------------------------------
// TTS — question text → interviewer audio (with LRU cache)
// ---------------------------------------------------------------------------

const TTS_CACHE_LIMIT = 32;
const ttsCache = new Map<string, Buffer>();

function cacheKey(text: string, voice: TtsVoice): string {
  return `${voice}:${createHash("sha256").update(text).digest("hex")}`;
}

function cachePut(key: string, audio: Buffer): void {
  ttsCache.set(key, audio);
  if (ttsCache.size > TTS_CACHE_LIMIT) {
    const oldest = ttsCache.keys().next().value;
    if (oldest !== undefined) ttsCache.delete(oldest);
  }
}

export async function speakText(text: string, voice: TtsVoice = INTERVIEWER_VOICE): Promise<SpeakResult> {
  const trimmed = text.trim();
  if (trimmed.length < 2) {
    throw Errors.unprocessable("Provide the question text to read aloud (at least 2 characters).");
  }
  if (trimmed.length > VOICE_LIMITS.MAX_SPEAK_CHARS) {
    throw Errors.unprocessable(
      `Question text exceeds the ${VOICE_LIMITS.MAX_SPEAK_CHARS}-character voice limit.`
    );
  }

  const key = cacheKey(trimmed, voice);
  const cachedAudio = ttsCache.get(key);
  if (cachedAudio) {
    // Refresh LRU recency.
    ttsCache.delete(key);
    ttsCache.set(key, cachedAudio);
    return {
      audioBase64: cachedAudio.toString("base64"),
      mimeType: "audio/wav",
      voice,
      cached: true,
      engine: TTS_ENGINE_ID,
    };
  }

  let audio: Buffer;
  try {
    const zai = await getZai();
    const response = await zai.audio.tts.create({
      input: trimmed,
      voice,
      speed: 1.0,
      response_format: "wav",
      stream: false,
    });
    const arrayBuffer = await response.arrayBuffer();
    audio = Buffer.from(new Uint8Array(arrayBuffer));
  } catch (error) {
    console.error("[voice] TTS provider failure:", error);
    throw Errors.upstream(
      "Voice synthesis is temporarily unavailable — the browser reader will be used instead."
    );
  }

  if (audio.length === 0) {
    throw Errors.upstream("Voice synthesis returned empty audio — falling back to the browser reader.");
  }

  cachePut(key, audio);
  return {
    audioBase64: audio.toString("base64"),
    mimeType: "audio/wav",
    voice,
    cached: false,
    engine: TTS_ENGINE_ID,
  };
}
