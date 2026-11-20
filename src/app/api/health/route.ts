// ============================================================================
// CareerPilot AI — GET /api/health
// ============================================================================
// Infrastructure probe used by the Dashboard status panel. Checks the main
// API process, the database (Prisma) and the FastAPI AI service.
// Returns the flat HealthResponse contract (no success envelope).
// ============================================================================

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { APP_VERSION } from "@/lib/config";
import { probeAiService } from "@/lib/services/ai-client";
import type { HealthResponse, ServiceStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();

  const api: ServiceStatus = { status: "up", latencyMs: 0 };

  let database: ServiceStatus;
  try {
    const t0 = Date.now();
    await db.$queryRaw`SELECT 1`;
    database = { status: "up", latencyMs: Date.now() - t0 };
  } catch (error) {
    database = {
      status: "down",
      latencyMs: null,
      detail: error instanceof Error ? error.message : "Database unreachable",
    };
  }

  const ai = await probeAiService();

  const degraded = database.status === "down" || ai.status.status === "down";

  const body: HealthResponse = {
    status: degraded ? "degraded" : "ok",
    version: APP_VERSION,
    timestamp: new Date().toISOString(),
    services: {
      api: { ...api, latencyMs: Date.now() - startedAt },
      database,
      aiService: ai.status,
    },
    ai: ai.info
      ? {
          service: ai.info.service,
          version: ai.info.version,
          provider: ai.info.provider,
          fallbackMode: ai.info.fallbackMode,
        }
      : null,
  };

  return NextResponse.json(body);
}
