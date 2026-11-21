// ============================================================================
// CareerPilot AI — Interview & Question Service (Phase 4)
// ============================================================================
// Interview session lifecycle and personalized question generation with
// ownership checks. A session snapshots its personalization sources
// (resumeId / jobId / seniority) at creation; question generation reads the
// stored resume + job text, calls the AI service's personalized engine and
// persists the set into interview_questions with rubrics. Re-generating a
// session replaces its question set in place.
//
// Failure policy: invalid input/ownership failures surface as 4xx before
// any write. An AI failure during generation surfaces as 502 and the
// session stays intact (it simply has no questions yet).
// ============================================================================

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { Errors } from "@/lib/api/errors";
import { requestQuestionGeneration } from "@/lib/services/interview-ai";
import {
  INTERVIEW_LIMITS,
  type CreateInterviewInput,
  type GenerateQuestionsDto,
  type InterviewDto,
  type InterviewListDto,
  type InterviewMode,
  type InterviewStatus,
  type InterviewSummaryDto,
  type InterviewQuestionDto,
} from "@/lib/services/interviews";

type InterviewRowWithCount = Prisma.InterviewGetPayload<{
  include: {
    _count: { select: { questions: true } };
    resume: { select: { fileName: true } };
    job: { select: { title: true } };
  };
}>;

type InterviewRowWithQuestions = Prisma.InterviewGetPayload<{
  include: {
    questions: true;
    resume: { select: { fileName: true } };
    job: { select: { title: true } };
  };
}>;

// ---------------------------------------------------------------------------
// DTO mapping
// ---------------------------------------------------------------------------

function coerceStatus(raw: string): InterviewStatus {
  const allowed: InterviewStatus[] = ["CREATED", "IN_PROGRESS", "COMPLETED", "ABANDONED"];
  return allowed.includes(raw as InterviewStatus) ? (raw as InterviewStatus) : "CREATED";
}

function coerceMode(raw: string): InterviewMode {
  return raw === "VOICE" ? "VOICE" : "TEXT";
}

function toQuestionDto(row: {
  id: string;
  orderIndex: number;
  text: string;
  category: string | null;
  skillTag: string | null;
  difficulty: string | null;
  expectedPointsJson: string | null;
  generationModel: string | null;
  askedAt: Date;
}): InterviewQuestionDto {
  let rubricPoints: string[] = [];
  if (row.expectedPointsJson) {
    try {
      const parsed = JSON.parse(row.expectedPointsJson);
      if (Array.isArray(parsed)) {
        rubricPoints = parsed.filter((p): p is string => typeof p === "string");
      }
    } catch {
      rubricPoints = [];
    }
  }
  return {
    id: row.id,
    orderIndex: row.orderIndex,
    text: row.text,
    category: row.category,
    skillTag: row.skillTag,
    difficulty: row.difficulty,
    rubricPoints,
    generationModel: row.generationModel,
    createdAt: row.askedAt.toISOString(),
  };
}

function toInterviewDto(row: InterviewRowWithQuestions): InterviewDto {
  return {
    id: row.id,
    userId: row.userId,
    role: row.role,
    mode: coerceMode(row.mode),
    status: coerceStatus(row.status),
    difficulty: row.difficulty,
    questionCount: row.questionCount,
    resumeId: row.resumeId,
    jobId: row.jobId,
    seniority: row.configJson ? readSeniority(row.configJson) : null,
    resumeFileName: row.resume?.fileName ?? null,
    jobTitle: row.job?.title ?? null,
    questions: [...row.questions]
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map(toQuestionDto),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function readSeniority(configJson: string): string | null {
  try {
    const config = JSON.parse(configJson) as { seniority?: string };
    return typeof config.seniority === "string" ? config.seniority : null;
  } catch {
    return null;
  }
}

function toSummaryDto(row: InterviewRowWithCount): InterviewSummaryDto {
  return {
    id: row.id,
    userId: row.userId,
    role: row.role,
    mode: coerceMode(row.mode),
    status: coerceStatus(row.status),
    difficulty: row.difficulty,
    questionCount: row.questionCount,
    generatedCount: row._count.questions,
    resumeId: row.resumeId,
    jobId: row.jobId,
    createdAt: row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Ownership-checked row loading (404 to avoid leaking existence)
// ---------------------------------------------------------------------------

async function getOwnedInterview(
  userId: string,
  interviewId: string
): Promise<InterviewRowWithQuestions> {
  const row = await db.interview.findUnique({
    where: { id: interviewId },
    include: {
      questions: true,
      resume: { select: { fileName: true } },
      job: { select: { title: true } },
    },
  });
  if (!row || row.userId !== userId) {
    throw Errors.notFound("Interview session not found.");
  }
  return row;
}

async function getOwnedSourceText(
  userId: string,
  source: { resumeId?: string | null; jobId?: string | null }
): Promise<{ resumeText: string | null; jobText: string | null }> {
  let resumeText: string | null = null;
  let jobText: string | null = null;
  if (source.resumeId) {
    const resume = await db.resume.findUnique({
      where: { id: source.resumeId },
      select: { id: true, userId: true, status: true, rawText: true },
    });
    if (!resume || resume.userId !== userId) {
      throw Errors.notFound("Resume not found.");
    }
    if (resume.status === "PARSED" && resume.rawText && resume.rawText.length >= 20) {
      resumeText = resume.rawText;
    }
  }
  if (source.jobId) {
    const job = await db.jobDescription.findUnique({
      where: { id: source.jobId },
      select: { id: true, userId: true, rawText: true },
    });
    if (!job || job.userId !== userId) {
      throw Errors.notFound("Job description not found.");
    }
    jobText = job.rawText;
  }
  return { resumeText, jobText };
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export async function createInterview(
  userId: string,
  input: CreateInterviewInput
): Promise<{ interview: InterviewSummaryDto }> {
  const existing = await db.interview.count({ where: { userId } });
  if (existing >= INTERVIEW_LIMITS.MAX_SESSIONS) {
    throw Errors.unprocessable(
      `You have reached the limit of ${INTERVIEW_LIMITS.MAX_SESSIONS} sessions. Delete one to create another.`
    );
  }

  // Validate + snapshot personalization sources up front, so a broken
  // reference never surfaces later at generation time.
  if (input.resumeId || input.jobId) {
    await getOwnedSourceText(userId, { resumeId: input.resumeId, jobId: input.jobId });
  }

  const created = await db.interview.create({
    data: {
      userId,
      role: input.role,
      mode: input.mode,
      difficulty: input.difficulty,
      questionCount: input.questionCount,
      resumeId: input.resumeId ?? null,
      jobId: input.jobId ?? null,
      configJson: JSON.stringify({ seniority: input.seniority ?? null }),
    },
    include: {
      _count: { select: { questions: true } },
      resume: { select: { fileName: true } },
      job: { select: { title: true } },
    },
  });
  return { interview: toSummaryDto(created) };
}

export async function listInterviews(
  userId: string,
  limit: number
): Promise<InterviewListDto> {
  const rows = await db.interview.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 100),
    include: {
      _count: { select: { questions: true } },
      resume: { select: { fileName: true } },
      job: { select: { title: true } },
    },
  });
  return { interviews: rows.map(toSummaryDto) };
}

export async function getInterviewDetail(
  userId: string,
  interviewId: string
): Promise<{ interview: InterviewDto }> {
  return { interview: toInterviewDto(await getOwnedInterview(userId, interviewId)) };
}

export async function deleteInterview(
  userId: string,
  interviewId: string
): Promise<{ deleted: boolean }> {
  await getOwnedInterview(userId, interviewId); // 404 when missing/not owned
  await db.interview.delete({ where: { id: interviewId } });
  return { deleted: true };
}

// ---------------------------------------------------------------------------
// Personalized question generation
// ---------------------------------------------------------------------------

export async function generateQuestions(
  userId: string,
  interviewId: string
): Promise<GenerateQuestionsDto> {
  const interview = await getOwnedInterview(userId, interviewId);
  if (interview.status === "IN_PROGRESS") {
    throw Errors.conflict("This session is already in progress — questions are locked.");
  }
  if (interview.status === "COMPLETED") {
    throw Errors.conflict("This session is completed — its question set is frozen.");
  }

  const { resumeText, jobText } = await getOwnedSourceText(userId, {
    resumeId: interview.resumeId,
    jobId: interview.jobId,
  });
  const seniority = interview.configJson ? readSeniority(interview.configJson) : null;

  const result = await requestQuestionGeneration({
    role: interview.role,
    seniority,
    resumeContext: resumeText,
    jobContext: jobText,
    count: interview.questionCount,
    difficulty: interview.difficulty,
  });

  if (result.questions.length === 0) {
    throw Errors.upstream("The question engine returned an empty set. Try again.");
  }

  // Replace the previous set (regenerate support), preserving order.
  await db.interviewQuestion.deleteMany({ where: { interviewId: interview.id } });
  await db.interviewQuestion.createMany({
    data: result.questions.map((question, index) => ({
      interviewId: interview.id,
      orderIndex: index,
      text: question.text,
      category: question.category,
      skillTag: question.skillTag,
      difficulty: question.difficulty,
      expectedPointsJson: JSON.stringify(question.rubricPoints),
      generationModel: result.engine,
    })),
  });

  return {
    interview: toInterviewDto(await getOwnedInterview(userId, interviewId)),
    engine: result.engine,
  };
}
