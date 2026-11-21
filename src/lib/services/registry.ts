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
    phase: "Phase 4",
    endpoints: [
      { method: "POST", path: "/api/interviews", purpose: "Create interview session (validates personalization sources)" },
      { method: "GET", path: "/api/interviews", purpose: "List sessions" },
      { method: "GET", path: "/api/interviews/:id", purpose: "Session with the full question set and rubrics" },
      { method: "DELETE", path: "/api/interviews/:id", purpose: "Delete session (ownership enforced)" },
    ],
  },
  {
    id: "questions",
    domain: "questions",
    responsibility: "Personalized interview question generation",
    phase: "Phase 4",
    endpoints: [
      { method: "POST", path: "/api/interviews/:id/questions/generate", purpose: "Generate (or regenerate) the personalized question set (AI service)" },
    ],
  },
  {
    id: "answers",
    domain: "answers",
    responsibility: "Room flow: answer submission with rubric-aligned evaluation and adaptive next-question selection",
    phase: "Phase 5",
    endpoints: [
      { method: "POST", path: "/api/interviews/:id/answers", purpose: "Submit the current answer — evaluated against its rubric; returns the adaptive next question + adaptation reason" },
    ],
  },
  {
    id: "evaluations",
    domain: "evaluations",
    responsibility: "Answer evaluation: standalone Evaluation Lab runs, cross-session summary and report aggregation",
    phase: "Phase 5 + 6",
    endpoints: [
      { method: "POST", path: "/api/interviews/:id/complete", purpose: "Finish the session — aggregate report (overall, verdict, strengths, skill breakdown) + progress snapshot" },
      { method: "GET", path: "/api/interviews/:id", purpose: "Session detail incl. answers, evaluations and the adaptation log" },
      { method: "POST", path: "/api/evaluations", purpose: "Evaluate a question/answer pair against its rubric (AI service) — persists the practice evaluation" },
      { method: "GET", path: "/api/evaluations", purpose: "List practice evaluations, newest first (Evaluation Lab history)" },
      { method: "GET", path: "/api/evaluations/summary", purpose: "Cross-session averages + best/latest overall (practice + interview answers)" },
      { method: "GET", path: "/api/evaluations/interview-answers", purpose: "Recent Interview Room answer evaluations across sessions" },
      { method: "GET", path: "/api/evaluations/:id", purpose: "Practice evaluation detail (ownership enforced)" },
      { method: "DELETE", path: "/api/evaluations/:id", purpose: "Delete a practice evaluation (ownership enforced)" },
    ],
  },
  {
    id: "speech",
    domain: "speech",
    responsibility:
      "Voice interview pipeline (WebRTC capture, ASR transcription, TTS question read-aloud) and delivery analytics",
    phase: "Phase 6",
    endpoints: [
      { method: "POST", path: "/api/voice/transcribe", purpose: "Transcribe a recorded answer (WebRTC/MediaRecorder webm/mp4/wav audio) via ASR" },
      { method: "POST", path: "/api/voice/speak", purpose: "Interviewer voice — question text-to-speech (WAV, server-cached)" },
      { method: "POST", path: "/api/interviews/:id/answers/:answerId/audio", purpose: "Attach the raw voice recording to a submitted answer (ownership enforced)" },
      { method: "GET", path: "/api/answers/:answerId/audio", purpose: "Stream a stored answer recording (ownership enforced)" },
      { method: "GET", path: "/api/interviews/:id/speech", purpose: "Delivery metrics for a voice session (WPM, fillers, pauses, clarity/confidence/pacing/vocabulary) + averages" },
      { method: "GET", path: "/api/speech/overview", purpose: "Cross-session speech analytics — KPI totals, per-answer trend, filler histogram and session summaries" },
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
      { method: "GET", path: "/api/progress/overview", purpose: "Performance overview — metric series, module stats, activity feed and roadmap milestones" },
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
