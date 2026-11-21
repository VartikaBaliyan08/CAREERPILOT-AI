// ============================================================================
// CareerPilot AI — Answer Evaluation Contracts (Phase 6)
// ============================================================================
// Zod schemas + TypeScript DTOs for the Evaluation Lab: standalone answer
// evaluations (practice runs outside the Interview Room), the cross-session
// summary and the recent interview-answer evaluations. Shared by the route
// handlers, the service layer and the frontend, so both sides agree on one
// contract. Scoring runs in the FastAPI AI service against the question
// rubric (content / clarity / relevance / structure + overall).
// ============================================================================

import { z } from "zod";
import { QUESTION_CATEGORIES } from "@/lib/services/interviews";

// ---------------------------------------------------------------------------
// Constraints (enforced server-side, mirrored in the UI)
// ---------------------------------------------------------------------------
export const EVALUATION_LIMITS = {
  MIN_QUESTION_LENGTH: 5,
  MAX_QUESTION_LENGTH: 2000,
  MIN_ANSWER_LENGTH: 20,
  MAX_ANSWER_LENGTH: 8000,
  MIN_ROLE_LENGTH: 2,
  MAX_ROLE_LENGTH: 120,
  MAX_SKILL_TAG_LENGTH: 60,
  MAX_RUBRIC_POINTS: 8,
  MIN_RUBRIC_POINT_LENGTH: 3,
  MAX_RUBRIC_POINT_LENGTH: 200,
  /** Answer excerpt length in list views. */
  EXCERPT_LENGTH: 220,
  DEFAULT_LIST_LIMIT: 20,
  MAX_LIST_LIMIT: 50,
  DEFAULT_INTERVIEW_ANSWERS_LIMIT: 10,
} as const;

export const EVALUATION_DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;
export type EvaluationDifficulty = (typeof EVALUATION_DIFFICULTIES)[number];

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------

export interface EvaluationScoresDto {
  content: number;
  clarity: number;
  relevance: number;
  structure: number;
  overall: number;
}

export interface PracticeEvaluationDto {
  id: string;
  role: string | null;
  questionText: string;
  answerText: string;
  /** Question category used for scoring (null = auto-detected by the engine). */
  category: string | null;
  difficulty: string | null;
  skillTag: string | null;
  /** Rubric points used (empty when the engine default rubric applied). */
  rubricPoints: string[];
  scores: EvaluationScoresDto;
  strengths: string[];
  improvements: string[];
  /** Rubric-derived outline of what a strong answer covers. */
  suggestedAnswer: string | null;
  feedbackText: string | null;
  /** Evaluation engine provenance, e.g. "heuristic-rubric-v1". */
  engine: string | null;
  createdAt: string;
}

export interface CreateEvaluationResultDto {
  evaluation: PracticeEvaluationDto;
  engine: string;
}

export interface EvaluationListDto {
  evaluations: PracticeEvaluationDto[];
}

export interface EvaluationSummaryDto {
  practiceCount: number;
  interviewAnswerCount: number;
  totalEvaluations: number;
  avgOverall: number | null;
  avgContent: number | null;
  avgClarity: number | null;
  avgRelevance: number | null;
  avgStructure: number | null;
  bestOverall: number | null;
  latestOverall: number | null;
}

export interface InterviewAnswerEvaluationItemDto {
  evaluationId: string;
  answerId: string;
  interviewId: string;
  interviewRole: string;
  questionText: string;
  answerExcerpt: string;
  category: string | null;
  difficulty: string | null;
  skillTag: string | null;
  scores: EvaluationScoresDto;
  strengths: string[];
  improvements: string[];
  engine: string | null;
  submittedAt: string;
}

export interface InterviewAnswerEvaluationsDto {
  evaluations: InterviewAnswerEvaluationItemDto[];
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export const CreateEvaluationSchema = z.object({
  questionText: z
    .string()
    .trim()
    .min(
      EVALUATION_LIMITS.MIN_QUESTION_LENGTH,
      `Question must be at least ${EVALUATION_LIMITS.MIN_QUESTION_LENGTH} characters`
    )
    .max(
      EVALUATION_LIMITS.MAX_QUESTION_LENGTH,
      `Question must be ${EVALUATION_LIMITS.MAX_QUESTION_LENGTH} characters or fewer`
    ),
  answerText: z
    .string()
    .trim()
    .min(
      EVALUATION_LIMITS.MIN_ANSWER_LENGTH,
      `Answer must be at least ${EVALUATION_LIMITS.MIN_ANSWER_LENGTH} characters`
    )
    .max(
      EVALUATION_LIMITS.MAX_ANSWER_LENGTH,
      `Answer must be ${EVALUATION_LIMITS.MAX_ANSWER_LENGTH} characters or fewer`
    ),
  role: z
    .string()
    .trim()
    .min(EVALUATION_LIMITS.MIN_ROLE_LENGTH, "Role must be at least 2 characters")
    .max(EVALUATION_LIMITS.MAX_ROLE_LENGTH, "Role must be 120 characters or fewer")
    .optional(),
  category: z.enum(QUESTION_CATEGORIES).optional(),
  difficulty: z.enum(EVALUATION_DIFFICULTIES).optional(),
  skillTag: z
    .string()
    .trim()
    .min(1, "Skill tag cannot be empty")
    .max(EVALUATION_LIMITS.MAX_SKILL_TAG_LENGTH)
    .optional(),
  rubricPoints: z
    .array(
      z
        .string()
        .trim()
        .min(
          EVALUATION_LIMITS.MIN_RUBRIC_POINT_LENGTH,
          `Rubric points must be at least ${EVALUATION_LIMITS.MIN_RUBRIC_POINT_LENGTH} characters`
        )
        .max(EVALUATION_LIMITS.MAX_RUBRIC_POINT_LENGTH)
    )
    .max(EVALUATION_LIMITS.MAX_RUBRIC_POINTS, `At most ${EVALUATION_LIMITS.MAX_RUBRIC_POINTS} rubric points`)
    .optional(),
});
export type CreateEvaluationInput = z.infer<typeof CreateEvaluationSchema>;

export const EvaluationListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(EVALUATION_LIMITS.MAX_LIST_LIMIT).optional().default(
    EVALUATION_LIMITS.DEFAULT_LIST_LIMIT
  ),
});
export type EvaluationListQuery = z.infer<typeof EvaluationListQuerySchema>;

export const InterviewAnswersQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(EVALUATION_LIMITS.MAX_LIST_LIMIT)
    .optional()
    .default(EVALUATION_LIMITS.DEFAULT_INTERVIEW_ANSWERS_LIMIT),
});
export type InterviewAnswersQuery = z.infer<typeof InterviewAnswersQuerySchema>;
