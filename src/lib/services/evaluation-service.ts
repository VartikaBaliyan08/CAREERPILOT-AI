// ============================================================================
// CareerPilot AI — Answer Evaluation Service (Phase 6)
// ============================================================================
// The Evaluation Lab: standalone rubric-aligned answer evaluation for
// arbitrary question/answer pairs (practice runs persisted per user), the
// cross-session summary that blends practice runs with Interview Room answer
// evaluations, and the recent interview-answer evaluation feed. All reads and
// writes are scoped to the authenticated user (ownership enforced).
//
// Failure policy: invalid input surfaces as 422 before any write; an AI
// evaluation failure surfaces as 502 with nothing stored.
// ============================================================================

import { db } from "@/lib/db";
import { Errors } from "@/lib/api/errors";
import { requestStandaloneEvaluation } from "@/lib/services/evaluation-ai";
import {
  EVALUATION_LIMITS,
  type CreateEvaluationInput,
  type EvaluationListDto,
  type EvaluationSummaryDto,
  type InterviewAnswerEvaluationsDto,
  type InterviewAnswerEvaluationItemDto,
  type PracticeEvaluationDto,
} from "@/lib/services/evaluations";

// ---------------------------------------------------------------------------
// DTO mapping
// ---------------------------------------------------------------------------

function parseJsonList(json: string | null): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

type PracticeEvaluationRow = {
  id: string;
  role: string | null;
  questionText: string;
  answerText: string;
  category: string | null;
  difficulty: string | null;
  skillTag: string | null;
  rubricJson: string | null;
  contentScore: number | null;
  clarityScore: number | null;
  relevanceScore: number | null;
  structureScore: number | null;
  overallScore: number | null;
  strengthsJson: string | null;
  improvementsJson: string | null;
  suggestedAnswer: string | null;
  feedbackText: string | null;
  engine: string | null;
  createdAt: Date;
};

function toPracticeEvaluationDto(row: PracticeEvaluationRow): PracticeEvaluationDto {
  return {
    id: row.id,
    role: row.role,
    questionText: row.questionText,
    answerText: row.answerText,
    category: row.category,
    difficulty: row.difficulty,
    skillTag: row.skillTag,
    rubricPoints: parseJsonList(row.rubricJson),
    scores: {
      content: row.contentScore ?? 0,
      clarity: row.clarityScore ?? 0,
      relevance: row.relevanceScore ?? 0,
      structure: row.structureScore ?? 0,
      overall: row.overallScore ?? 0,
    },
    strengths: parseJsonList(row.strengthsJson),
    improvements: parseJsonList(row.improvementsJson),
    suggestedAnswer: row.suggestedAnswer,
    feedbackText: row.feedbackText,
    engine: row.engine,
    createdAt: row.createdAt.toISOString(),
  };
}

function excerpt(text: string, length = EVALUATION_LIMITS.EXCERPT_LENGTH): string {
  const compact = text.trim();
  if (compact.length <= length) return compact;
  return `${compact.slice(0, length - 1).trimEnd()}…`;
}

// ---------------------------------------------------------------------------
// Create (AI evaluation + persistence)
// ---------------------------------------------------------------------------

export async function createEvaluation(
  userId: string,
  input: CreateEvaluationInput
): Promise<{ evaluation: PracticeEvaluationDto; engine: string }> {
  const rubricPoints = (input.rubricPoints ?? []).map((p) => p.trim()).filter((p) => p.length > 0);

  // Nothing is stored when the AI evaluation fails (upstream errors surface).
  const evaluation = await requestStandaloneEvaluation({
    questionText: input.questionText,
    answerText: input.answerText,
    rubricPoints: rubricPoints.length > 0 ? rubricPoints : null,
    role: input.role ?? null,
    category: input.category ?? null,
  });

  const row = await db.practiceEvaluation.create({
    data: {
      userId,
      role: input.role ?? null,
      questionText: input.questionText,
      answerText: input.answerText,
      category: input.category ?? null,
      difficulty: input.difficulty ?? null,
      skillTag: input.skillTag ?? null,
      rubricJson: rubricPoints.length > 0 ? JSON.stringify(rubricPoints) : null,
      contentScore: evaluation.contentScore,
      clarityScore: evaluation.clarityScore,
      relevanceScore: evaluation.relevanceScore,
      structureScore: evaluation.structureScore,
      overallScore: evaluation.overallScore,
      strengthsJson: JSON.stringify(evaluation.strengths),
      improvementsJson: JSON.stringify(evaluation.improvements),
      suggestedAnswer: evaluation.suggestedAnswer,
      feedbackText: evaluation.feedbackText,
      engine: evaluation.engine,
    },
  });

  return { evaluation: toPracticeEvaluationDto(row), engine: evaluation.engine };
}

// ---------------------------------------------------------------------------
// Read (practice runs)
// ---------------------------------------------------------------------------

export async function listEvaluations(
  userId: string,
  limit: number
): Promise<EvaluationListDto> {
  const rows = await db.practiceEvaluation.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return { evaluations: rows.map(toPracticeEvaluationDto) };
}

export async function getEvaluation(
  userId: string,
  id: string
): Promise<{ evaluation: PracticeEvaluationDto }> {
  const row = await db.practiceEvaluation.findFirst({ where: { id, userId } });
  if (!row) {
    throw Errors.notFound("Evaluation not found.");
  }
  return { evaluation: toPracticeEvaluationDto(row) };
}

// ---------------------------------------------------------------------------
// Delete (ownership enforced)
// ---------------------------------------------------------------------------

export async function deleteEvaluation(userId: string, id: string): Promise<{ deleted: boolean }> {
  const row = await db.practiceEvaluation.findFirst({ where: { id, userId }, select: { id: true } });
  if (!row) {
    throw Errors.notFound("Evaluation not found.");
  }
  await db.practiceEvaluation.delete({ where: { id: row.id } });
  return { deleted: true };
}

// ---------------------------------------------------------------------------
// Cross-session summary (practice runs + Interview Room answer evaluations)
// ---------------------------------------------------------------------------

const AVG_SHAPE = {
  overallScore: true,
  contentScore: true,
  clarityScore: true,
  relevanceScore: true,
  structureScore: true,
} as const;

function round1(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  return Math.round(value * 10) / 10;
}

export async function getEvaluationSummary(userId: string): Promise<EvaluationSummaryDto> {
  const [practiceAgg, interviewAgg, latestPractice, latestInterview] = await Promise.all([
    db.practiceEvaluation.aggregate({
      where: { userId, overallScore: { not: null } },
      _count: { id: true },
      _avg: AVG_SHAPE,
      _max: { overallScore: true },
    }),
    db.answerEvaluation.aggregate({
      where: { answer: { interview: { userId } } },
      _count: { id: true },
      _avg: AVG_SHAPE,
      _max: { overallScore: true },
    }),
    db.practiceEvaluation.findFirst({
      where: { userId, overallScore: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { overallScore: true, createdAt: true },
    }),
    db.answerEvaluation.findFirst({
      where: { answer: { interview: { userId } } },
      orderBy: { createdAt: "desc" },
      select: { overallScore: true, createdAt: true },
    }),
  ]);

  const practiceCount = practiceAgg._count.id;
  const interviewCount = interviewAgg._count.id;
  const totalCount = practiceCount + interviewCount;

  const blend = (
    a: number | null,
    countA: number,
    b: number | null,
    countB: number
  ): number | null => {
    if (countA === 0 && countB === 0) return null;
    const sum = (a ?? 0) * countA + (b ?? 0) * countB;
    return round1(sum / Math.max(1, countA + countB));
  };

  const latest =
    latestPractice && latestInterview
      ? latestPractice.createdAt >= latestInterview.createdAt
        ? latestPractice.overallScore
        : latestInterview.overallScore
      : (latestPractice?.overallScore ?? latestInterview?.overallScore ?? null);

  const best = (() => {
    const candidates = [practiceAgg._max.overallScore, interviewAgg._max.overallScore].filter(
      (v): v is number => typeof v === "number"
    );
    return candidates.length > 0 ? round1(Math.max(...candidates)) : null;
  })();

  return {
    practiceCount,
    interviewAnswerCount: interviewCount,
    totalEvaluations: totalCount,
    avgOverall: blend(practiceAgg._avg.overallScore ?? null, practiceCount, interviewAgg._avg.overallScore ?? null, interviewCount),
    avgContent: blend(practiceAgg._avg.contentScore ?? null, practiceCount, interviewAgg._avg.contentScore ?? null, interviewCount),
    avgClarity: blend(practiceAgg._avg.clarityScore ?? null, practiceCount, interviewAgg._avg.clarityScore ?? null, interviewCount),
    avgRelevance: blend(practiceAgg._avg.relevanceScore ?? null, practiceCount, interviewAgg._avg.relevanceScore ?? null, interviewCount),
    avgStructure: blend(practiceAgg._avg.structureScore ?? null, practiceCount, interviewAgg._avg.structureScore ?? null, interviewCount),
    bestOverall: best,
    latestOverall: latest === null ? null : round1(latest),
  };
}

// ---------------------------------------------------------------------------
// Recent Interview Room answer evaluations (cross-session feed)
// ---------------------------------------------------------------------------

export async function listInterviewAnswerEvaluations(
  userId: string,
  limit: number
): Promise<InterviewAnswerEvaluationsDto> {
  const rows = await db.answerEvaluation.findMany({
    where: { answer: { interview: { userId } } },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      answer: {
        include: {
          question: true,
          interview: { select: { id: true, role: true } },
        },
      },
    },
  });

  const evaluations: InterviewAnswerEvaluationItemDto[] = rows.map((row) => ({
    evaluationId: row.id,
    answerId: row.answerId,
    interviewId: row.answer.interview.id,
    interviewRole: row.answer.interview.role,
    questionText: row.answer.question.text,
    answerExcerpt: excerpt(row.answer.transcript ?? ""),
    category: row.answer.question.category,
    difficulty: row.answer.question.difficulty,
    skillTag: row.answer.question.skillTag,
    scores: {
      content: row.contentScore ?? 0,
      clarity: row.clarityScore ?? 0,
      relevance: row.relevanceScore ?? 0,
      structure: row.structureScore ?? 0,
      overall: row.overallScore ?? 0,
    },
    strengths: parseJsonList(row.strengthsJson),
    improvements: parseJsonList(row.improvementsJson),
    engine: row.model,
    submittedAt: row.createdAt.toISOString(),
  }));

  return { evaluations };
}
