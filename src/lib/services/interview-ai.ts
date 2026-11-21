// ============================================================================
// CareerPilot AI — Interview NLP Bridge (Phase 4)
// ============================================================================
// Calls the FastAPI AI service for personalized interview question
// generation. Each question arrives with its category, difficulty tier,
// probed skill and scoring rubric. The adaptive next-question call lands
// with the Interview Room (Phase 5) and reuses this helper.
// ============================================================================

import { aiPost } from "@/lib/services/resume-ai";

const GENERATION_TIMEOUT_MS = 20000;

export interface AiGeneratedQuestion {
  text: string;
  category: string | null;
  difficulty: string | null;
  skillTag: string | null;
  rubricPoints: string[];
}

export interface AiQuestionSet {
  questions: AiGeneratedQuestion[];
  engine: string;
}

interface AiQuestionPayload {
  questions: {
    text: string;
    category: string | null;
    difficulty: string | null;
    skill_tag: string | null;
    rubric_points: string[];
  }[];
  engine: string;
}

function mapQuestions(payload: AiQuestionPayload): AiQuestionSet {
  return {
    engine: payload.engine ?? "unknown",
    questions: Array.isArray(payload.questions)
      ? payload.questions.map((q) => ({
          text: q.text,
          category: q.category ?? null,
          difficulty: q.difficulty ?? null,
          skillTag: q.skill_tag ?? null,
          rubricPoints: Array.isArray(q.rubric_points)
            ? q.rubric_points.filter((p): p is string => typeof p === "string")
            : [],
        }))
      : [],
  };
}

export async function requestQuestionGeneration(input: {
  role: string;
  seniority?: string | null;
  resumeContext?: string | null;
  jobContext?: string | null;
  count: number;
  difficulty: string;
  categories?: string[] | null;
}): Promise<AiQuestionSet> {
  const payload = await aiPost<AiQuestionPayload>(
    "/ai/questions/generate",
    {
      role: input.role,
      ...(input.seniority ? { seniority: input.seniority } : {}),
      ...(input.resumeContext ? { resume_context: input.resumeContext } : {}),
      ...(input.jobContext ? { job_context: input.jobContext } : {}),
      count: input.count,
      difficulty: input.difficulty,
      ...(input.categories && input.categories.length > 0
        ? { categories: input.categories }
        : {}),
    },
    GENERATION_TIMEOUT_MS
  );
  return mapQuestions(payload);
}
