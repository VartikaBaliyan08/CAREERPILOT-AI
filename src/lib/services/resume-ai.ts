// ============================================================================
// CareerPilot AI — Resume NLP Bridge (Phase 3)
// ============================================================================
// Calls the FastAPI AI service for resume parsing and skill extraction.
// Binary text extraction stays in the Next.js layer; the AI service receives
// plain text only (Tika-delegation contract). Each call retries once before
// surfacing an upstream error, so a transient restart does not fail uploads.
// ============================================================================

import { AI_SERVICE_URL } from "@/lib/config";
import { AppError, Errors } from "@/lib/api/errors";
import type { ParsedResume, SkillExtractionResult } from "@/lib/services/resumes";

const PARSE_TIMEOUT_MS = 20000;
const RETRY_DELAY_MS = 300;

interface AiErrorBody {
  detail?: { code?: string; message?: string } | string;
  error?: { code?: string; message?: string };
}

/** Shared AI-service POST helper: retries once, maps 422 to a 422 envelope. */
export async function aiPost<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
    try {
      const response = await fetch(`${AI_SERVICE_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      if (response.ok) {
        return (await response.json()) as T;
      }
      let detail: string | undefined;
      try {
        const body = (await response.json()) as AiErrorBody;
        detail =
          typeof body.detail === "string"
            ? body.detail
            : body.detail?.message ?? body.error?.message;
      } catch {
        // non-JSON error body
      }
      // 422 from the AI service = input the engine cannot process.
      if (response.status === 422) {
        throw Errors.unprocessable(
          detail ?? "The text could not be processed by the NLP engine."
        );
      }
      throw new Error(`AI service returned ${response.status} for ${path}${detail ? `: ${detail}` : ""}`);
    } catch (error) {
      // Deliberate validation failures (AppError, e.g. a 422 from the engine)
      // must not be retried.
      if (error instanceof AppError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        lastError = new Error(`AI service timeout after ${timeoutMs}ms for ${path}`);
      } else if (error instanceof Error) {
        lastError = error;
      } else {
        lastError = new Error("Unknown AI service error");
      }
    }
  }
  throw Errors.upstream(
    `NLP engine unavailable (${lastError?.message ?? "unknown error"}).`
  );
}

/** Upstream failure message for resume pipelines (keeps the retry hint). */
export function resumeUpstreamMessage(error: unknown): string | null {
  if (error instanceof AppError && error.code === "UPSTREAM_ERROR") {
    return `${error.message} Your resume text is saved — use Re-parse to try again.`;
  }
  return null;
}

export async function requestResumeParse(input: {
  text: string;
  fileName?: string | null;
  mimeType?: string | null;
}): Promise<ParsedResume> {
  return aiPost<ParsedResume>(
    "/ai/resume/parse",
    {
      text: input.text,
      fileName: input.fileName ?? undefined,
      mimeType: input.mimeType ?? undefined,
    },
    PARSE_TIMEOUT_MS
  );
}

export async function requestSkillExtraction(text: string): Promise<SkillExtractionResult> {
  return aiPost<SkillExtractionResult>("/ai/resume/skills", { text }, PARSE_TIMEOUT_MS);
}
