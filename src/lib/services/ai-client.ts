// ============================================================================
// CareerPilot AI — AI Service Client (FastAPI microservice bridge)
// ============================================================================
// The main backend (Next.js route handlers) calls the Python AI service for
// NLP workloads. All AI traffic goes through this client so timeouts, error
// mapping and the development-fallback policy live in one place.
// ============================================================================

import { AI_SERVICE_URL } from "@/lib/config";
import { Errors } from "@/lib/api/errors";
import type { ServiceStatus } from "@/lib/types";

export interface AiServiceHealth {
  status: string;
  service: string;
  version: string;
  provider: string;
  fallbackMode: boolean;
}

async function aiFetch<T>(path: string, init?: RequestInit, timeoutMs = 4000): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${AI_SERVICE_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch {
    throw Errors.upstream(`AI service unreachable at ${AI_SERVICE_URL}`);
  }
  if (!response.ok) {
    throw Errors.upstream(`AI service returned ${response.status} for ${path}`);
  }
  return (await response.json()) as T;
}

/** Probe the AI service; never throws — returns a ServiceStatus instead. */
export async function probeAiService(): Promise<{
  status: ServiceStatus;
  info: AiServiceHealth | null;
}> {
  const startedAt = Date.now();
  try {
    const data = await aiFetch<AiServiceHealth>("/health", { method: "GET" }, 2500);
    return {
      status: { status: "up", latencyMs: Date.now() - startedAt },
      info: data,
    };
  } catch (error) {
    return {
      status: {
        status: "down",
        latencyMs: null,
        detail: error instanceof Error ? error.message : "AI service unreachable",
      },
      info: null,
    };
  }
}

export { aiFetch };
