// ============================================================================
// CareerPilot AI — Request Validation (Zod)
// ============================================================================
// parseJsonBody validates the request body against a schema and throws an
// AppError(422) with field-level details on failure.
// ============================================================================

import type { ZodType } from "zod";
import { Errors } from "@/lib/api/errors";

export async function parseJsonBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw Errors.badRequest("Request body must be valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw Errors.unprocessable("Request validation failed", parsed.error.issues);
  }
  return parsed.data;
}

export function parseQuery<T>(request: Request, schema: ZodType<T>): T {
  const url = new URL(request.url);
  const raw = Object.fromEntries(url.searchParams.entries());
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw Errors.unprocessable("Query parameters failed validation", parsed.error.issues);
  }
  return parsed.data;
}
