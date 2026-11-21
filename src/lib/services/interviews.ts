// ============================================================================
// CareerPilot AI — Interviews & Question Contracts (Phase 4)
// ============================================================================
// Zod schemas + TypeScript DTOs for interview sessions and personalized
// question generation. Shared by the route handlers, the service layer and
// the frontend, so both sides agree on one contract. Question sets are
// produced by the FastAPI AI service (personalized template engine) and
// persisted into interview_questions with their scoring rubrics.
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
