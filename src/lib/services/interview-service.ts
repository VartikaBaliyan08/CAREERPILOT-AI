// ============================================================================
// CareerPilot AI — Interview Service (Phase 4 + 5)
// ============================================================================
// Interview session lifecycle, personalized question generation and the
// adaptive text interview room flow, all with ownership checks.
//
// Room loop (submitAnswer): the answer is evaluated against its question's
// rubric by the AI service, persisted with the answer, then the adaptive
// engine replays the session history to pick the next question — either
// keeping the planned set (order preserved) or generating one targeted
// replacement at the paced difficulty (the displaced planned question is
// removed; it was never asked). Every decision is logged in configJson.
//
// completeInterview: aggregates the per-answer evaluations into an honest
// session report (overall score, verdict, strengths, improvements, skill
// breakdown) and snapshots the score into progress_history.
//
// Failure policy: invalid input/ownership failures surface as 4xx before
// any write. An AI evaluation failure surfaces as 502 with nothing stored
// (the client keeps the draft). An adaptive-engine failure after a stored
// answer degrades gracefully — the session continues on the planned order.
// ============================================================================

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { Errors } from "@/lib/api/errors";
import {
  requestAnswerEvaluation,
  requestNextQuestion,
  requestQuestionGeneration,
  requestSpeechAnalysis,
} from "@/lib/services/interview-ai";
import {
  INTERVIEW_LIMITS,
  type AdaptationEntryDto,
  type AnswerEvaluationDto,
  type CompleteInterviewResultDto,
  type CreateInterviewInput,
  type GenerateQuestionsDto,
  type InterviewAnswerDto,
  type InterviewDto,
  type InterviewListDto,
  type InterviewMode,
  type InterviewQuestionDto,
  type InterviewReportDto,
  type InterviewSpeechReportDto,
  type InterviewStatus,
  type InterviewSummaryDto,
  type SkillBreakdownEntryDto,
  type SpeechAveragesDto,
  type SpeechMetricsDto,
  type SubmitAnswerInput,
  type SubmitAnswerResultDto,
} from "@/lib/services/interviews";

type InterviewRowWithCount = Prisma.InterviewGetPayload<{
  include: {
    _count: { select: { questions: true } };
    resume: { select: { fileName: true } };
    job: { select: { title: true } };
  };
}>;

type InterviewRowWithContent = Prisma.InterviewGetPayload<{
  include: {
    questions: true;
    answers: { include: { evaluation: true } };
    resume: { select: { fileName: true } };
    job: { select: { title: true } };
  };
}>;

const INTERVIEW_INCLUDE = {
  questions: true,
  answers: {
    orderBy: { submittedAt: "asc" as const },
    include: { evaluation: true },
  },
  resume: { select: { fileName: true } },
  job: { select: { title: true } },
} satisfies Prisma.InterviewInclude;

// ---------------------------------------------------------------------------
// Config JSON (v2: { seniority, adaptations[], summary? })
// ---------------------------------------------------------------------------

interface InterviewConfig {
  seniority: string | null;
  adaptations: AdaptationEntryDto[];
  summary?: InterviewReportDto;
}

function readConfig(configJson: string | null): InterviewConfig {
  const empty: InterviewConfig = { seniority: null, adaptations: [] };
  if (!configJson) return empty;
  try {
    const parsed = JSON.parse(configJson) as Partial<InterviewConfig>;
    return {
      seniority: typeof parsed.seniority === "string" ? parsed.seniority : null,
      adaptations: Array.isArray(parsed.adaptations)
        ? parsed.adaptations.filter(
            (entry): entry is AdaptationEntryDto =>
              !!entry && typeof entry === "object" &&
              typeof entry.afterQuestionId === "string" &&
              typeof entry.reason === "string"
          )
        : [],
      summary: parsed.summary,
    };
  } catch {
    return empty;
  }
}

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

function toEvaluationDto(row: {
  id: string;
  contentScore: number | null;
  clarityScore: number | null;
  relevanceScore: number | null;
  structureScore: number | null;
  overallScore: number | null;
  strengthsJson: string | null;
  improvementsJson: string | null;
  suggestedAnswer: string | null;
  feedbackText: string | null;
  model: string | null;
  createdAt: Date;
}): AnswerEvaluationDto {
  const parseList = (json: string | null): string[] => {
    if (!json) return [];
    try {
      const parsed = JSON.parse(json);
      return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string") : [];
    } catch {
      return [];
    }
  };
  return {
    id: row.id,
    contentScore: row.contentScore ?? 0,
    clarityScore: row.clarityScore ?? 0,
    relevanceScore: row.relevanceScore ?? 0,
    structureScore: row.structureScore ?? 0,
    overallScore: row.overallScore ?? 0,
    strengths: parseList(row.strengthsJson),
    improvements: parseList(row.improvementsJson),
    suggestedAnswer: row.suggestedAnswer,
    feedbackText: row.feedbackText,
    model: row.model,
    createdAt: row.createdAt.toISOString(),
  };
}

function toAnswerDto(row: InterviewRowWithContent["answers"][number]): InterviewAnswerDto {
  return {
    id: row.id,
    questionId: row.questionId,
    transcript: row.transcript ?? "",
    answerMode: row.answerMode === "VOICE" ? "VOICE" : "TEXT",
    audioUrl: row.audioUrl,
    durationSec: row.durationSec,
    submittedAt: row.submittedAt.toISOString(),
    evaluation: row.evaluation ? toEvaluationDto(row.evaluation) : null,
  };
}

/** First unanswered question in session order — the one awaiting an answer. */
function resolveCurrentQuestionId(
  questions: InterviewQuestionDto[],
  answeredQuestionIds: Set<string>
): string | null {
  const next = [...questions]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .find((question) => !answeredQuestionIds.has(question.id));
  return next?.id ?? null;
}

function toInterviewDto(row: InterviewRowWithContent): InterviewDto {
  const config = readConfig(row.configJson);
  const questions = [...row.questions]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map(toQuestionDto);
  const answers = [...row.answers]
    .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime())
    .map(toAnswerDto);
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
    seniority: config.seniority,
    resumeFileName: row.resume?.fileName ?? null,
    jobTitle: row.job?.title ?? null,
    questions,
    answers,
    currentQuestionId: resolveCurrentQuestionId(
      questions,
      new Set(answers.map((answer) => answer.questionId))
    ),
    adaptations: config.adaptations,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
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
): Promise<InterviewRowWithContent> {
  const row = await db.interview.findUnique({
    where: { id: interviewId },
    include: INTERVIEW_INCLUDE,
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
      configJson: JSON.stringify({ seniority: input.seniority ?? null, adaptations: [] }),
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
  const seniority = readConfig(interview.configJson).seniority;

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

// ---------------------------------------------------------------------------
// Room flow: answer submission with evaluation + adaptation (Phase 5)
// ---------------------------------------------------------------------------

export async function submitAnswer(
  userId: string,
  interviewId: string,
  input: SubmitAnswerInput
): Promise<SubmitAnswerResultDto> {
  const interview = await getOwnedInterview(userId, interviewId);
  if (interview.status === "COMPLETED") {
    throw Errors.conflict("This session is completed — answers are frozen.");
  }
  if (interview.status === "ABANDONED") {
    throw Errors.conflict("This session was abandoned — start a new one.");
  }
  if (interview.questions.length === 0) {
    throw Errors.conflict("This session has no questions yet — generate a set first.");
  }

  const question = interview.questions.find((q) => q.id === input.questionId);
  if (!question) {
    throw Errors.notFound("Question not found in this session.");
  }
  const answeredQuestionIds = new Set(interview.answers.map((a) => a.questionId));
  if (answeredQuestionIds.has(question.id)) {
    throw Errors.conflict("This question was already answered.");
  }
  const currentQuestionId = resolveCurrentQuestionId(
    interview.questions.map(toQuestionDto),
    answeredQuestionIds
  );
  if (currentQuestionId !== question.id) {
    throw Errors.conflict("Answer the current question first — questions run in session order.");
  }

  // Transition CREATED → IN_PROGRESS on the first answer.
  if (interview.status === "CREATED") {
    await db.interview.update({
      where: { id: interview.id },
      data: { status: "IN_PROGRESS", startedAt: new Date() },
    });
  }

  // 1. Evaluate against the rubric (nothing is stored when this fails).
  const evaluation = await requestAnswerEvaluation({
    questionText: question.text,
    answerText: input.answerText,
    rubricPoints: toQuestionDto(question).rubricPoints,
    role: interview.role,
    questionCategory: question.category,
  });

  // 2. Persist answer + evaluation.
  const answer = await db.interviewAnswer.create({
    data: {
      questionId: question.id,
      interviewId: interview.id,
      transcript: input.answerText,
      answerMode: interview.mode === "VOICE" ? "VOICE" : "TEXT",
      durationSec: input.durationSec ?? null,
      evaluation: {
        create: {
          contentScore: evaluation.contentScore,
          clarityScore: evaluation.clarityScore,
          relevanceScore: evaluation.relevanceScore,
          structureScore: evaluation.structureScore,
          overallScore: evaluation.overallScore,
          strengthsJson: JSON.stringify(evaluation.strengths),
          improvementsJson: JSON.stringify(evaluation.improvements),
          suggestedAnswer: evaluation.suggestedAnswer,
          feedbackText: evaluation.feedbackText,
          model: evaluation.engine,
        },
      },
    },
    include: { evaluation: true },
  });

  // 3. Adaptive next question (degrades gracefully to the planned order).
  const remaining = [...interview.questions]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .filter((q) => q.id !== question.id && !answeredQuestionIds.has(q.id));

  // 4. Voice answers also get delivery analytics (WPM, fillers, pauses…).
  //    A metrics failure never blocks the answer — it just reports null.
  let speech: SpeechMetricsDto | null = null;
  if (interview.mode === "VOICE") {
    try {
      const analysis = await requestSpeechAnalysis({
        transcript: input.answerText,
        durationSec: input.durationSec ?? null,
      });
      const row = await db.speechAnalytics.create({
        data: {
          interviewId: interview.id,
          answerId: answer.id,
          wordsPerMinute: analysis.wordsPerMinute,
          fillerWordCount: analysis.fillerWordCount,
          fillerBreakdownJson: JSON.stringify(analysis.fillerBreakdown),
          pauseCount: analysis.pauseCount,
          longestPauseSec: analysis.longestPauseSec,
          totalSpeakSec: analysis.totalSpeakSec,
          clarityScore: analysis.clarityScore,
          confidenceScore: analysis.confidenceScore,
          pacingScore: analysis.pacingScore,
          vocabularyRichness: analysis.vocabularyRichness,
          engine: analysis.engine,
        },
      });
      speech = toSpeechMetricsDto(row);

      // Progress snapshot feeds the SPEECH_CLARITY trend (performance
      // dashboard). A snapshot failure never blocks the answer flow.
      if (typeof analysis.clarityScore === "number") {
        try {
          await db.progressHistory.create({
            data: {
              userId: interview.userId,
              metric: "SPEECH_CLARITY",
              value: analysis.clarityScore,
              contextJson: JSON.stringify({
                interviewId: interview.id,
                answerId: answer.id,
                role: interview.role,
              }),
            },
          });
        } catch {
          // Non-fatal: metrics persistence best-effort.
        }
      }
    } catch (error) {
      console.warn(
        `[interview] speech analytics failed for answer ${answer.id}; continuing without metrics:`,
        error instanceof Error ? error.message : error
      );
      speech = null;
    }
  }

  let nextQuestion: InterviewQuestionDto | null =
    remaining.length > 0 ? toQuestionDto(remaining[0]) : null;
  let adaptation: SubmitAnswerResultDto["adaptation"] = null;

  if (remaining.length > 0) {
    try {
      const { resumeText, jobText } = await getOwnedSourceText(userId, {
        resumeId: interview.resumeId,
        jobId: interview.jobId,
      });
      const config = readConfig(interview.configJson);

      const history = [...interview.answers, answer]
        .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime())
        .map((row) => {
          const rowQuestion = interview.questions.find((q) => q.id === row.questionId);
          return {
            questionText: rowQuestion?.text ?? "",
            answerText: row.transcript ?? "",
            score: row.evaluation?.overallScore ?? null,
            skillTag: rowQuestion?.skillTag ?? null,
            category: rowQuestion?.category ?? null,
            difficulty: rowQuestion?.difficulty ?? null,
          };
        });

      const decision = await requestNextQuestion({
        role: interview.role,
        seniority: config.seniority,
        history: history.map((entry) => ({
          questionText: entry.questionText,
          answerText: entry.answerText,
          score: entry.score,
          skillTag: entry.skillTag,
          category: entry.category,
          difficulty: entry.difficulty,
        })),
        plannedQuestions: remaining.map((q) => {
          const dto = toQuestionDto(q);
          return {
            id: dto.id,
            text: dto.text,
            category: dto.category,
            difficulty: dto.difficulty,
            skillTag: dto.skillTag,
            rubricPoints: dto.rubricPoints,
          };
        }),
        baseDifficulty: interview.difficulty,
        questionCount: interview.questionCount,
        resumeContext: resumeText,
        jobContext: jobText,
      });

      adaptation = {
        reason: decision.adaptationReason ?? "Continuing with the planned set.",
        source: decision.source,
        difficulty: decision.question.difficulty,
      };

      if (
        decision.source === "adaptive" &&
        decision.selectedPlannedId === null &&
        decision.question.text
      ) {
        // Replace the displaced planned question (it was never asked).
        const displaced = remaining[0];
        const duplicate = interview.questions.some(
          (q) => q.text === decision.question.text
        );
        if (displaced && !duplicate) {
          const createdQuestion = await db.$transaction(async (tx) => {
            await tx.interviewQuestion.delete({ where: { id: displaced.id } });
            const created = await tx.interviewQuestion.create({
              data: {
                interviewId: interview.id,
                orderIndex: displaced.orderIndex,
                text: decision.question.text,
                category: decision.question.category,
                skillTag: decision.question.skillTag,
                difficulty: decision.question.difficulty,
                expectedPointsJson: JSON.stringify(decision.question.rubricPoints),
                generationModel: decision.engine,
              },
            });
            await tx.interview.update({
              where: { id: interview.id },
              data: {
                configJson: JSON.stringify({
                  ...config,
                  adaptations: [
                    ...config.adaptations,
                    {
                      afterQuestionId: question.id,
                      reason: adaptation!.reason,
                      source: "adaptive" as const,
                      difficulty: decision.question.difficulty,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }),
              },
            });
            return created;
          });
          nextQuestion = toQuestionDto(createdQuestion);
        }
      }
    } catch (error) {
      // The answer is stored; adaptation is a progressive enhancement.
      console.warn(
        `[interview] adaptive selection failed for ${interview.id}; continuing on planned order:`,
        error instanceof Error ? error.message : error
      );
      adaptation = null;
      nextQuestion = remaining.length > 0 ? toQuestionDto(remaining[0]) : null;
    }
  }

  return {
    answer: toAnswerDto(answer),
    nextQuestion,
    adaptation,
    progress: {
      answered: interview.answers.length + 1,
      total: interview.questionCount,
    },
    status: "IN_PROGRESS",
    speech,
  };
}

// ---------------------------------------------------------------------------
// Speech analytics for a voice session (Phase 6)
// ---------------------------------------------------------------------------

type SpeechAnalyticsRow = {
  answerId: string | null;
  wordsPerMinute: number | null;
  fillerWordCount: number | null;
  fillerBreakdownJson: string | null;
  pauseCount: number | null;
  longestPauseSec: number | null;
  totalSpeakSec: number | null;
  clarityScore: number | null;
  confidenceScore: number | null;
  pacingScore: number | null;
  vocabularyRichness: number | null;
  engine: string | null;
  recordedAt: Date;
};

function toSpeechMetricsDto(row: SpeechAnalyticsRow, engineOverride?: string | null): SpeechMetricsDto {
  let breakdown: Record<string, number> = {};
  if (row.fillerBreakdownJson) {
    try {
      const parsed = JSON.parse(row.fillerBreakdownJson);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        breakdown = Object.fromEntries(
          Object.entries(parsed as Record<string, unknown>)
            .filter((entry): entry is [string, number] => typeof entry[1] === "number")
        );
      }
    } catch {
      breakdown = {};
    }
  }
  return {
    answerId: row.answerId,
    wordsPerMinute: row.wordsPerMinute,
    fillerWordCount: row.fillerWordCount,
    fillerBreakdown: breakdown,
    pauseCount: row.pauseCount,
    longestPauseSec: row.longestPauseSec,
    totalSpeakSec: row.totalSpeakSec,
    clarityScore: row.clarityScore,
    confidenceScore: row.confidenceScore,
    pacingScore: row.pacingScore,
    vocabularyRichness: row.vocabularyRichness,
    engine: engineOverride ?? row.engine,
    recordedAt: row.recordedAt.toISOString(),
  };
}

function speechAverages(metrics: SpeechMetricsDto[]): SpeechAveragesDto {
  const avg = (values: (number | null)[]): number | null => {
    const filled = values.filter((v): v is number => typeof v === "number");
    if (filled.length === 0) return null;
    return Math.round((filled.reduce((sum, v) => sum + v, 0) / filled.length) * 10) / 10;
  };
  return {
    answerCount: metrics.length,
    clarityScore: avg(metrics.map((m) => m.clarityScore)),
    confidenceScore: avg(metrics.map((m) => m.confidenceScore)),
    pacingScore: avg(metrics.map((m) => m.pacingScore)),
    vocabularyRichness: avg(metrics.map((m) => m.vocabularyRichness)),
    wordsPerMinute: avg(metrics.map((m) => m.wordsPerMinute)),
    fillerWordCount: avg(metrics.map((m) => m.fillerWordCount)),
  };
}

/** Delivery metrics for a voice session — per answer plus session averages. */
export async function getInterviewSpeech(
  userId: string,
  interviewId: string
): Promise<InterviewSpeechReportDto> {
  const interview = await getOwnedInterview(userId, interviewId);
  const rows = await db.speechAnalytics.findMany({
    where: { interviewId: interview.id },
    orderBy: { recordedAt: "asc" as const },
  });
  const metrics = rows.map((row) => toSpeechMetricsDto(row));
  return { metrics, averages: speechAverages(metrics) };
}

// ---------------------------------------------------------------------------
// Completion: aggregate report + progress snapshot (Phase 5)
// ---------------------------------------------------------------------------

function verdictFor(score: number): string {
  if (score >= 85) return "Strong hire signal for this role — keep sharpening the last gaps.";
  if (score >= 70) return "Competitive candidate — polish the flagged points before the real loop.";
  if (score >= 55) return "Developing — drill the weakest skills and re-run this setup.";
  return "Early stage — work through fundamentals, then re-run this setup.";
}

export async function completeInterview(
  userId: string,
  interviewId: string
): Promise<CompleteInterviewResultDto> {
  const interview = await getOwnedInterview(userId, interviewId);
  const config = readConfig(interview.configJson);

  // Idempotent: returning to a completed session replays the stored report.
  if (interview.status === "COMPLETED" && config.summary) {
    return {
      interview: toInterviewDto(interview),
      report: { ...config.summary, completedAt: interview.completedAt?.toISOString() ?? config.summary.completedAt },
    };
  }
  if (interview.status === "COMPLETED") {
    throw Errors.conflict("This session is already completed.");
  }
  if (interview.status === "ABANDONED") {
    throw Errors.conflict("This session was abandoned — start a new one.");
  }

  const answered = interview.answers.filter((a) => a.evaluation !== null);
  if (answered.length === 0) {
    throw Errors.unprocessable(
      "Answer at least one question before finishing the interview."
    );
  }

  const questionsById = new Map(interview.questions.map((q) => [q.id, q]));
  const scores = answered.map((a) => a.evaluation!.overallScore ?? 0);
  const overall =
    Math.round((scores.reduce((sum, s) => sum + s, 0) / scores.length) * 10) / 10;

  const strengths = Array.from(
    new Set(answered.flatMap((a) => a.evaluation!.strengthsJson ? safeList(a.evaluation!.strengthsJson) : []))
  ).slice(0, 5);
  const improvements = Array.from(
    new Set(answered.flatMap((a) => a.evaluation!.improvementsJson ? safeList(a.evaluation!.improvementsJson) : []))
  ).slice(0, 5);

  // Skill breakdown — weakest first; questions without a skill tag roll up
  // under their category label.
  const buckets = new Map<string, number[]>();
  for (const answer of answered) {
    const question = questionsById.get(answer.questionId);
    const label =
      question?.skillTag ??
      (question?.category
        ? question.category.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
        : "General");
    const list = buckets.get(label) ?? [];
    list.push(answer.evaluation!.overallScore ?? 0);
    buckets.set(label, list);
  }
  const skillBreakdown: SkillBreakdownEntryDto[] = Array.from(buckets.entries())
    .map(([skill, list]) => ({
      skill,
      score: Math.round((list.reduce((sum, s) => sum + s, 0) / list.length) * 10) / 10,
      answered: list.length,
    }))
    .sort((a, b) => a.score - b.score);

  const completedAt = new Date();
  const report: InterviewReportDto = {
    overallScore: overall,
    answeredCount: answered.length,
    totalQuestions: interview.questionCount,
    verdict: verdictFor(overall),
    strengths,
    improvements,
    skillBreakdown,
    completedAt: completedAt.toISOString(),
  };

  await db.$transaction([
    db.interview.update({
      where: { id: interview.id },
      data: {
        status: "COMPLETED",
        completedAt,
        overallScore: overall,
        configJson: JSON.stringify({ ...config, summary: report }),
      },
    }),
    db.progressHistory.create({
      data: {
        userId,
        metric: "AVG_INTERVIEW_SCORE",
        value: overall,
        contextJson: JSON.stringify({ interviewId: interview.id, role: interview.role }),
      },
    }),
  ]);

  return {
    interview: toInterviewDto(await getOwnedInterview(userId, interviewId)),
    report,
  };
}

function safeList(json: string): string[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}
