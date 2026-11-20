// ============================================================================
// CareerPilot AI — API Response Helpers
// ============================================================================
// Every module endpoint returns the ApiSuccess/ApiFailure envelope defined in
// lib/types.ts. Infrastructure endpoints (e.g. /api/health) return flat JSON.
// ============================================================================

import { NextResponse } from "next/server";
import type { ApiFailure, ApiSuccess } from "@/lib/types";

export function ok<T>(data: T, init?: ResponseInit): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ success: true as const, data }, init);
}

export function fail(
  status: number,
  code: string,
  message: string,
  details?: unknown
): NextResponse<ApiFailure> {
  return NextResponse.json(
    { success: false as const, error: { code, message, ...(details !== undefined ? { details } : {}) } },
    { status }
  );
}
