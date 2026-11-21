// ============================================================================
// CareerPilot AI — Interviews, Answers & Adaptive Contracts (Phase 4 + 5)
// ============================================================================
// Zod schemas + TypeScript DTOs for interview sessions, personalized question
// generation and the adaptive text interview room. Shared by the route
// handlers, the service layer and the frontend, so both sides agree on one
// contract. Question sets are produced by the FastAPI AI service; the room
// submits answers which are evaluated against their rubrics and drive the
// adaptive next-question selection.
// ============================================================================

import { z } from "zod";

// ---------------------------------------------------------------------------
// Session constraints (enforced server-side, mirrored in the UI)
// ---------------------------------------------------------------------------
export const INTERVIEW_LIMITS = {
  MIN_ROLE_LENGTH: 2,
  MAX_ROLE_LENGTH: 120,
  MIN_QUESTIONS: 2,
  MAX_QUESTIONS: 12,
  DEFAULT_QUESTIONS: 6,
  /** Soft cap on saved sessions per user. */
  MAX_SESSIONS: 50,
} as const;

export const ANSWER_LIMITS = {
  MIN_LENGTH: 20,
  MAX_LENGTH: 8000,
  /** Client-measured typing duration, seconds. */
  MAX_DURATION_SEC: 7200,
} as const;

export const INTERVIEW_MODES = ["TEXT", "VOICE"] as const;
export type InterviewMode = (typeof INTERVIEW_MODES)[number];

export const INTERVIEW_STATUSES = ["CREATED", "IN_PROGRESS", "COMPLETED", "ABANDONED"] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

export const INTERVIEW_DIFFICULTIES = ["EASY", "MEDIUM", "HARD", "MIXED"] as const;
export type InterviewDifficulty = (typeof INTERVIEW_DIFFICULTIES)[number];

export const SENIORITY_LEVELS = ["STUDENT", "JUNIOR", "MID", "SENIOR", "LEAD"] as const;
export type SeniorityLevel = (typeof SENIORITY_LEVELS)[number];

export const QUESTION_CATEGORIES = [
  "TECHNICAL",
  "BEHAVIORAL",
  "SYSTEM_DESIGN",
  "SITUATIONAL",
  "HR",
] as const;
export type QuestionCategory = (typeof QUESTION_CATEGORIES)[number];

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------

export interface InterviewQuestionDto {
  id: string;
  orderIndex: number;
  text: string;
  category: string | null;
  skillTag: string | null;
  difficulty: string | null;
  /** Rubric points a strong answer should hit (from the AI service). */
  rubricPoints: string[];
  /** Question generation engine provenance, e.g. "heuristic-templates-v1". */
  generationModel: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Answer evaluation (Phase 5 — populated by the room flow)
// ---------------------------------------------------------------------------

export interface AnswerEvaluationDto {
  id: string;
  contentScore: number;
  clarityScore: number;
  relevanceScore: number;
  structureScore: number;
  overallScore: number;
  strengths: string[];
  improvements: string[];
  /** Rubric-derived outline of what a strong answer covers. */
  suggestedAnswer: string | null;
  feedbackText: string | null;
  /** Evaluation engine provenance, e.g. "heuristic-rubric-v1". */
  model: string | null;
  createdAt: string;
}

export interface InterviewAnswerDto {
  id: string;
  questionId: string;
  transcript: string;
  answerMode: InterviewMode;
  /** Authenticated playback URL for voice recordings (null for text answers). */
  audioUrl: string | null;
  durationSec: number | null;
  submittedAt: string;
  evaluation: AnswerEvaluationDto | null;
}

// ---------------------------------------------------------------------------
// Speech analytics (Phase 6 — voice room delivery metrics)
// ---------------------------------------------------------------------------

export interface SpeechMetricsDto {
  answerId: string | null;
  wordsPerMinute: number | null;
  fillerWordCount: number | null;
  /** Per-filler counts, e.g. { "um": 4, "like": 7 }. */
  fillerBreakdown: Record<string, number>;
  pauseCount: number | null;
  longestPauseSec: number | null;
  totalSpeakSec: number | null;
  clarityScore: number | null;
  confidenceScore: number | null;
  pacingScore: number | null;
  vocabularyRichness: number | null;
  /** Analyzer provenance, e.g. "heuristic-prosody-v1". */
  engine: string | null;
  recordedAt: string;
}

export interface SpeechAveragesDto {
  answerCount: number;
  clarityScore: number | null;
  confidenceScore: number | null;
  pacingScore: number | null;
  vocabularyRichness: number | null;
  wordsPerMinute: number | null;
  fillerWordCount: number | null;
}

export interface InterviewSpeechReportDto {
  /** Oldest first; null answerId marks session-level rows. */
  metrics: SpeechMetricsDto[];
  averages: SpeechAveragesDto;
}

/** One adaptive decision recorded in the session log. */
export interface AdaptationEntryDto {
  /** The answer that triggered the adaptation. */
  afterQuestionId: string;
  reason: string;
  source: "planned" | "adaptive";
  difficulty: string | null;
  createdAt: string;
}

export interface InterviewDto {
  id: string;
  userId: string;
  role: string;
  mode: InterviewMode;
  status: InterviewStatus;
  difficulty: string;
  questionCount: number;
  /** Personalization sources attached at creation time. */
  resumeId: string | null;
  jobId: string | null;
  seniority: string | null;
  resumeFileName: string | null;
  jobTitle: string | null;
  questions: InterviewQuestionDto[];
  /** Submitted answers with their evaluations, oldest first. */
  answers: InterviewAnswerDto[];
  /** The question awaiting an answer (first unanswered in session order). */
  currentQuestionId: string | null;
  /** Adaptive decisions log, oldest first. */
  adaptations: AdaptationEntryDto[];
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewSummaryDto {
  id: string;
  userId: string;
  role: string;
  mode: InterviewMode;
  status: InterviewStatus;
  difficulty: string;
  questionCount: number;
  /** Number of questions actually generated for the session. */
  generatedCount: number;
  resumeId: string | null;
  jobId: string | null;
  createdAt: string;
}

export interface InterviewListDto {
  interviews: InterviewSummaryDto[];
}

export interface InterviewDetailDto {
  interview: InterviewDto;
}

export interface GenerateQuestionsDto {
  interview: InterviewDto;
  engine: string;
}

// ---------------------------------------------------------------------------
// Room flow DTOs (Phase 5)
// ---------------------------------------------------------------------------

export interface SubmitAnswerResultDto {
  answer: InterviewAnswerDto;
  /** Adaptive next question — null when the session is fully answered. */
  nextQuestion: InterviewQuestionDto | null;
  /** Why the engine chose the next question (shown as an adaptive banner). */
  adaptation: {
    reason: string;
    source: "planned" | "adaptive";
    difficulty: string | null;
  } | null;
  progress: { answered: number; total: number };
  status: InterviewStatus;
  /** Delivery metrics for voice answers; null when unavailable or text mode. */
  speech: SpeechMetricsDto | null;
}

export interface SkillBreakdownEntryDto {
  /** Probed skill, or the category label when the question has no skill tag. */
  skill: string;
  score: number;
  answered: number;
}

export interface InterviewReportDto {
  overallScore: number;
  answeredCount: number;
  totalQuestions: number;
  verdict: string;
  strengths: string[];
  improvements: string[];
  /** Weakest skill first. */
  skillBreakdown: SkillBreakdownEntryDto[];
  completedAt: string;
}

export interface CompleteInterviewResultDto {
  interview: InterviewDto;
  report: InterviewReportDto;
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export const CreateInterviewSchema = z.object({
  role: z
    .string()
    .trim()
    .min(INTERVIEW_LIMITS.MIN_ROLE_LENGTH, "Role must be at least 2 characters")
    .max(INTERVIEW_LIMITS.MAX_ROLE_LENGTH, "Role must be 120 characters or fewer"),
  seniority: z.enum(["STUDENT", "JUNIOR", "MID", "SENIOR", "LEAD"]).optional(),
  mode: z.enum(["TEXT", "VOICE"]).default("TEXT"),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD", "MIXED"]).default("MEDIUM"),
  questionCount: z
    .number()
    .int()
    .min(INTERVIEW_LIMITS.MIN_QUESTIONS, `At least ${INTERVIEW_LIMITS.MIN_QUESTIONS} questions`)
    .max(INTERVIEW_LIMITS.MAX_QUESTIONS, `At most ${INTERVIEW_LIMITS.MAX_QUESTIONS} questions`)
    .default(INTERVIEW_LIMITS.DEFAULT_QUESTIONS),
  resumeId: z.string().min(1).optional(),
  jobId: z.string().min(1).optional(),
});
export type CreateInterviewInput = z.infer<typeof CreateInterviewSchema>;

export const InterviewListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});
export type InterviewListQuery = z.infer<typeof InterviewListQuerySchema>;

export const SubmitAnswerSchema = z.object({
  questionId: z.string().min(1, "Question id is required"),
  answerText: z
    .string()
    .trim()
    .min(ANSWER_LIMITS.MIN_LENGTH, `Answer must be at least ${ANSWER_LIMITS.MIN_LENGTH} characters`)
    .max(ANSWER_LIMITS.MAX_LENGTH, `Answer must be ${ANSWER_LIMITS.MAX_LENGTH} characters or fewer`),
  durationSec: z
    .number()
    .int()
    .min(0)
    .max(ANSWER_LIMITS.MAX_DURATION_SEC)
    .optional(),
});
export type SubmitAnswerInput = z.infer<typeof SubmitAnswerSchema>;
