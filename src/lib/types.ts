// ============================================================================
// CareerPilot AI — Shared Type Contracts
// ============================================================================
// Single source of truth for types shared between the Next.js API layer and
// the frontend. Kept free of runtime logic so it can be imported anywhere.
// ============================================================================

// ---------------------------------------------------------------------------
// Health / system status
// ---------------------------------------------------------------------------
export type ServiceState = "up" | "down";

export interface ServiceStatus {
  status: ServiceState;
  latencyMs: number | null;
  detail?: string;
}

export interface AiServiceInfo {
  service: string;
  version: string;
  provider: string;
  fallbackMode: boolean;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  version: string;
  timestamp: string;
  services: {
    api: ServiceStatus;
    database: ServiceStatus;
    aiService: ServiceStatus;
  };
  ai: AiServiceInfo | null;
}

// ---------------------------------------------------------------------------
// API envelope (used by all module endpoints; /api/health returns flat shape)
// ---------------------------------------------------------------------------
export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiFailure {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

// ---------------------------------------------------------------------------
// Navigation / views (foundation is a single-route SPA with hash routing)
// ---------------------------------------------------------------------------
export type ViewId =
  | "login"
  | "register"
  | "onboarding"
  | "dashboard"
  | "resume-analyzer"
  | "job-matching"
  | "question-generator"
  | "interview-setup"
  | "interview-room"
  | "performance-report"
  | "speech-analytics"
  | "career-roadmap"
  | "progress-history";

export type NavGroup =
  | "Overview"
  | "Resume Intelligence"
  | "Interview Studio"
  | "Insights"
  | "Growth";

/** Which layout chrome wraps the view. */
export type ViewChrome = "app" | "auth" | "onboarding";

export type ViewStatus = "ACTIVE" | "SCAFFOLD";

export interface ViewMeta {
  id: ViewId;
  label: string;
  shortLabel: string;
  description: string;
  /** Delivery phase, mirrors the roadmap in README.md */
  phase: string;
  status: ViewStatus;
  icon: string; // lucide-react icon key, resolved in components/shared/icon-registry.tsx
  chrome: ViewChrome;
  /** Sidebar group; null for views outside the app shell */
  group: NavGroup | null;
  /** Whether the view appears in the sidebar */
  nav: boolean;
}
