// ============================================================================
// CareerPilot AI — Runtime Configuration
// ============================================================================
// Centralizes environment access with safe development defaults.
// Never hardcode credentials in feature code; import from here.
// ============================================================================

export const APP_NAME = "CareerPilot AI";
export const APP_TAGLINE = "From Resume to Interview Ready";
export const APP_VERSION = "0.1.0";

/** Base URL of the FastAPI AI microservice (mini-services/ai-service). */
export const AI_SERVICE_URL =
  process.env.AI_SERVICE_URL ?? "http://127.0.0.1:8000";

/**
 * DEVELOPMENT FALLBACK — used only when JWT_SECRET is not provided so the
 * foundation boots in sandboxes. Set JWT_SECRET in production; see .env.example.
 */
export const JWT_SECRET =
  process.env.JWT_SECRET ?? "careerpilot-development-secret-do-not-use-in-prod";

export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? "7d";

export const DATABASE_LABEL =
  process.env.DATABASE_PROVIDER_LABEL ?? "SQLite (Prisma)";
