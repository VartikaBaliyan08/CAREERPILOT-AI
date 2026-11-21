// ============================================================================
// CareerPilot AI — Service Package Registry
// ============================================================================
// Maps every backend domain package to its responsibility, planned REST
// surface and delivery phase. This registry is the authoritative API map the
// frontend can rely on; each module's service implementation lands with its
// phase (see README.md → Module Roadmap).
// ============================================================================

export interface PlannedEndpoint {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  purpose: string;
}

export interface ServicePackage {
  id: string;
  domain: string;
  responsibility: string;
  phase: string;
  endpoints: PlannedEndpoint[];
}

export const SERVICE_REGISTRY: ServicePackage[] = [
  {
    id: "authentication",
    domain: "auth",
    responsibility: "Registration, login, JWT issuance and refresh",
    phase: "Phase 2",
    endpoints: [
      { method: "POST", path: "/api/auth/register", purpose: "Create account, hash password, issue JWT" },
      { method: "POST", path: "/api/auth/login", purpose: "Verify credentials, issue JWT" },
      { method: "POST", path: "/api/auth/logout", purpose: "Clear the session cookie" },
      { method: "GET", path: "/api/auth/me", purpose: "Resolve current user from token" },
    ],
  },
  {
    id: "users",
    domain: "users",
    responsibility: "Account lifecycle and ownership checks",
    phase: "Phase 2",
    endpoints: [
      { method: "GET", path: "/api/users/me", purpose: "Current user profile bundle" },
      { method: "PATCH", path: "/api/users/me", purpose: "Update account fields" },
    ],
  },
  {
    id: "profiles",
    domain: "profiles",
    responsibility: "Candidate profile, onboarding state",
    phase: "Phase 2",
    endpoints: [
      { method: "GET", path: "/api/profiles/me", purpose: "Fetch candidate profile" },
      { method: "PATCH", path: "/api/profiles/me", purpose: "Upsert candidate profile (onboarding)" },
    ],
  },
  {
    id: "resumes",
    domain: "resumes",
    responsibility: "Upload, document text extraction, NLP parsing, skill graph",
    phase: "Phase 3",
    endpoints: [
      { method: "POST", path: "/api/resumes", purpose: "Upload resume (multipart file or pasted text); parse + extract skills synchronously" },
      { method: "GET", path: "/api/resumes", purpose: "List user resumes" },
      { method: "GET", path: "/api/resumes/:id", purpose: "Resume detail with parsed structure and raw text" },
      { method: "POST", path: "/api/resumes/:id/reparse", purpose: "Re-run the NLP pipeline on stored text" },
      { method: "DELETE", path: "/api/resumes/:id", purpose: "Delete resume (ownership enforced)" },
    ],
  },
  {
    id: "skills",
    domain: "skills",
    responsibility: "Skill taxonomy and candidate skill graph",
    phase: "Phase 3",
    endpoints: [
      { method: "GET", path: "/api/skills", purpose: "Search skill taxonomy" },
      { method: "GET", path: "/api/skills/mine", purpose: "Candidate skill map with proficiency" },
    ],
  },
  {
    id: "jobs",
    domain: "jobs",
    responsibility: "Job descriptions, semantic matching and skill gap analysis",
    phase: "Phase 3",
    endpoints: [
      { method: "POST", path: "/api/jobs", purpose: "Create job description (demand-side skill extraction runs synchronously)" },
      { method: "GET", path: "/api/jobs", purpose: "List user job descriptions" },
      { method: "GET", path: "/api/jobs/:id", purpose: "Job detail with demand-side skills" },
      { method: "DELETE", path: "/api/jobs/:id", purpose: "Delete job description (ownership enforced)" },
      { method: "POST", path: "/api/jobs/:id/match", purpose: "Match a resume against the job (AI lexical engine) — upserts the match report" },
      { method: "GET", path: "/api/matches", purpose: "List match reports (filterable by resumeId/jobId)" },
      { method: "DELETE", path: "/api/matches/:id", purpose: "Delete a match report (ownership enforced)" },
    ],
  },
  {
    id: "interviews",
    domain: "interviews",
    responsibility: "Interview sessions, lifecycle and scoring",
    phase: "Phase 4-5",
    endpoints: [
      { method: "POST", path: "/api/interviews", purpose: "Create interview from setup config" },
      { method: "GET", path: "/api/interviews", purpose: "List interviews" },
      { method: "GET", path: "/api/interviews/:id", purpose: "Interview with questions and answers" },
      { method: "PATCH", path: "/api/interviews/:id", purpose: "Complete / abandon interview" },
    ],
  },
  {
    id: "questions",
    domain: "questions",
    responsibility: "AI question generation and adaptive follow-ups",
    phase: "Phase 4-5",
    endpoints: [
      { method: "POST", path: "/api/interviews/:id/questions/generate", purpose: "Generate personalized question set" },
      { method: "POST", path: "/api/interviews/:id/questions/next", purpose: "Adaptive next question (AI service)" },
    ],
  },
  {
    id: "answers",
    domain: "answers",
    responsibility: "Answer submission (text + voice transcripts)",
    phase: "Phase 5",
    endpoints: [
      { method: "POST", path: "/api/questions/:id/answers", purpose: "Submit answer for a question" },
    ],
  },
  {
    id: "evaluations",
    domain: "evaluations",
    responsibility: "Structured AI answer evaluation",
    phase: "Phase 6",
    endpoints: [
      { method: "POST", path: "/api/answers/:id/evaluate", purpose: "Evaluate answer via AI service" },
      { method: "GET", path: "/api/interviews/:id/report", purpose: "Aggregated performance report" },
    ],
  },
  {
    id: "speech",
    domain: "speech",
    responsibility: "Speech and communication analytics",
    phase: "Phase 6",
    endpoints: [
      { method: "POST", path: "/api/interviews/:id/speech", purpose: "Persist AI speech analytics" },
      { method: "GET", path: "/api/speech/summary", purpose: "Communication metrics across interviews" },
    ],
  },
  {
    id: "career",
    domain: "career",
    responsibility: "Career roadmaps, learning tasks and resources",
    phase: "Phase 7",
    endpoints: [
      { method: "POST", path: "/api/career/roadmap", purpose: "Generate roadmap via AI service" },
      { method: "GET", path: "/api/career/roadmap", purpose: "Fetch current roadmap with tasks" },
      { method: "PATCH", path: "/api/career/tasks/:id", purpose: "Update learning task status" },
    ],
  },
  {
    id: "progress",
    domain: "progress",
    responsibility: "Progress metric snapshots and trends",
    phase: "Phase 7",
    endpoints: [
      { method: "GET", path: "/api/progress", purpose: "Metric history for trend charts" },
    ],
  },
  {
    id: "ai",
    domain: "ai",
    responsibility: "Bridge to the FastAPI AI service (parsing, matching, generation, evaluation, speech)",
    phase: "Phase 3+",
    endpoints: [
      { method: "GET", path: "/api/ai/status", purpose: "AI service capability probe" },
    ],
  },
];
