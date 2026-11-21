// ============================================================================
// CareerPilot AI — Answer Evaluation NLP Bridge (Phase 6)
// ============================================================================
// Calls the FastAPI AI service for standalone rubric-aligned answer
// evaluation (the Evaluation Lab). The engine scores content / clarity /
// relevance / structure, derives strengths and improvements from observed
// signals and produces a rubric-derived suggested-answer outline. Offline
// development fallback: "heuristic-rubric-v1" (provenance surfaced to the UI).
// ============================================================================

import { aiPost } from "@/lib/services/resume-ai";

const EVALUATION_TIMEOUT_MS = 15000;

interface AiEvaluationPayload {
  content_score: number;
  clarity_score: number;
  relevance_score: number;
  structure_score: number;
  overall_score: number;
  strengths: string[];
  improvements: string[];
  suggested_answer: string;
  feedback_text: string;
  engine: string;
}

export interface AiStandaloneEvaluation {
  contentScore: number;
  clarityScore: number;
  relevanceScore: number;
  structureScore: number;
  overallScore: number;
  strengths: string[];
  improvements: string[];
  suggestedAnswer: string;
  feedbackText: string;
  engine: string;
}

export async function requestStandaloneEvaluation(input: {
  questionText: string;
  answerText: string;
  rubricPoints?: string[] | null;
  role?: string | null;
  category?: string | null;
}): Promise<AiStandaloneEvaluation> {
  const payload = await aiPost<AiEvaluationPayload>(
    "/ai/evaluation/answer",
    {
      question_text: input.questionText,
      answer_text: input.answerText,
      ...(input.rubricPoints && input.rubricPoints.length > 0
        ? { rubric_points: input.rubricPoints }
        : {}),
      ...(input.role ? { role: input.role } : {}),
      ...(input.category ? { question_category: input.category } : {}),
    },
    EVALUATION_TIMEOUT_MS
  );
  return {
    contentScore: payload.content_score,
    clarityScore: payload.clarity_score,
    relevanceScore: payload.relevance_score,
    structureScore: payload.structure_score,
    overallScore: payload.overall_score,
    strengths: Array.isArray(payload.strengths)
      ? payload.strengths.filter((s): s is string => typeof s === "string")
      : [],
    improvements: Array.isArray(payload.improvements)
      ? payload.improvements.filter((s): s is string => typeof s === "string")
      : [],
    suggestedAnswer: payload.suggested_answer,
    feedbackText: payload.feedback_text,
    engine: payload.engine ?? "unknown",
  };
}
