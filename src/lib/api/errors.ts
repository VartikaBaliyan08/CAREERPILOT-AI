// ============================================================================
// CareerPilot AI — Typed API Errors
// ============================================================================
// AppError carries an HTTP status and machine-readable code. Route handlers
// wrap their logic with handleRouteError so clients always receive the
// ApiFailure envelope.
// ============================================================================

import { ZodError } from "zod";
import { fail } from "@/lib/api/response";

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const Errors = {
  badRequest: (message = "Invalid request", details?: unknown) =>
    new AppError(400, "BAD_REQUEST", message, details),
  unauthorized: (message = "Authentication required") =>
    new AppError(401, "UNAUTHORIZED", message),
  forbidden: (message = "You do not have access to this resource") =>
    new AppError(403, "FORBIDDEN", message),
  notFound: (message = "Resource not found") =>
    new AppError(404, "NOT_FOUND", message),
  conflict: (message = "Resource already exists") =>
    new AppError(409, "CONFLICT", message),
  unprocessable: (message = "Validation failed", details?: unknown) =>
    new AppError(422, "VALIDATION_ERROR", message, details),
  upstream: (message = "Upstream service unavailable", details?: unknown) =>
    new AppError(502, "UPSTREAM_ERROR", message, details),
  notImplemented: (module: string, phase: string) =>
    new AppError(
      501,
      "NOT_IMPLEMENTED",
      `${module} ships in ${phase}. The endpoint contract is defined; implementation lands with its module.`
    ),
  internal: (message = "Unexpected server error") =>
    new AppError(500, "INTERNAL_ERROR", message),
};

export function handleRouteError(error: unknown) {
  if (error instanceof AppError) {
    return fail(error.status, error.code, error.message, error.details);
  }
  if (error instanceof ZodError) {
    return fail(422, "VALIDATION_ERROR", "Request validation failed", error.issues);
  }
  // Unexpected — log server-side, return sanitized envelope.
  console.error("[api] unhandled error:", error);
  return fail(500, "INTERNAL_ERROR", "Unexpected server error");
}
