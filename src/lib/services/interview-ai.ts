// ============================================================================
// CareerPilot AI — Interview NLP Bridge (Phase 4 + 5)
// ============================================================================
// Calls the FastAPI AI service for personalized interview question
// generation, rubric-aligned answer evaluation and adaptive next-question
// selection (the Interview Room loop). All three engines run offline in the
// sandbox (heuristic implementations, engine ids surfaced for provenance).
// ============================================================================

import { aiPost } from "@/lib/services/resume-ai";

const GENERATION_TIMEOUT_MS = 20000;
const EVALUATION_TIMEOUT_MS = 15000;
const ADAPTATION_TIMEOUT_MS = 20000;
const SPEECH_ANALYSIS_TIMEOUT_MS = 8000;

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

// ---------------------------------------------------------------------------
// Answer evaluation (Phase 5)
// ---------------------------------------------------------------------------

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

export interface AiAnswerEvaluation {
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

export async function requestAnswerEvaluation(input: {
  questionText: string;
  answerText: string;
  rubricPoints: string[];
  role: string;
  questionCategory?: string | null;
}): Promise<AiAnswerEvaluation> {
  const payload = await aiPost<AiEvaluationPayload>(
    "/ai/interview/evaluate",
    {
      question_text: input.questionText,
      answer_text: input.answerText,
      rubric_points: input.rubricPoints.length > 0 ? input.rubricPoints : undefined,
      role: input.role,
      ...(input.questionCategory ? { question_category: input.questionCategory } : {}),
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

// ---------------------------------------------------------------------------
// Adaptive next-question selection (Phase 5)
// ---------------------------------------------------------------------------

interface AiNextQuestionPayload {
  question: AiQuestionPayload["questions"][number];
  selected_planned_id: string | null;
  source: string;
  adaptation_reason: string | null;
  engine: string;
}

export interface AiNextQuestion {
  question: AiGeneratedQuestion;
  /** Set when the engine kept a planned question instead of replacing it. */
  selectedPlannedId: string | null;
  source: "planned" | "adaptive";
  adaptationReason: string | null;
  engine: string;
}

export interface AiHistoryEntry {
  questionText: string;
  answerText: string;
  score: number | null;
  skillTag: string | null;
  category: string | null;
  difficulty: string | null;
}

export interface AiPlannedQuestion {
  id: string;
  text: string;
  category: string | null;
  difficulty: string | null;
  skillTag: string | null;
  rubricPoints: string[];
}

export async function requestNextQuestion(input: {
  role: string;
  seniority?: string | null;
  history: AiHistoryEntry[];
  plannedQuestions: AiPlannedQuestion[];
  baseDifficulty: string;
  questionCount: number;
  resumeContext?: string | null;
  jobContext?: string | null;
}): Promise<AiNextQuestion> {
  const payload = await aiPost<AiNextQuestionPayload>(
    "/ai/interview/next-question",
    {
      role: input.role,
      ...(input.seniority ? { seniority: input.seniority } : {}),
      interview_history: input.history.map((entry) => ({
        question_text: entry.questionText,
        answer_text: entry.answerText,
        ...(entry.score !== null ? { score: entry.score } : {}),
        ...(entry.skillTag ? { skill_tag: entry.skillTag } : {}),
        ...(entry.category ? { category: entry.category } : {}),
        ...(entry.difficulty ? { difficulty: entry.difficulty } : {}),
      })),
      planned_questions: input.plannedQuestions.map((question) => ({
        id: question.id,
        text: question.text,
        ...(question.category ? { category: question.category } : {}),
        ...(question.difficulty ? { difficulty: question.difficulty } : {}),
        ...(question.skillTag ? { skill_tag: question.skillTag } : {}),
        rubric_points: question.rubricPoints,
      })),
      base_difficulty: input.baseDifficulty,
      question_count: input.questionCount,
      ...(input.resumeContext ? { resume_context: input.resumeContext } : {}),
      ...(input.jobContext ? { job_context: input.jobContext } : {}),
    },
    ADAPTATION_TIMEOUT_MS
  );
  return {
    question: {
      text: payload.question.text,
      category: payload.question.category ?? null,
      difficulty: payload.question.difficulty ?? null,
      skillTag: payload.question.skill_tag ?? null,
      rubricPoints: Array.isArray(payload.question.rubric_points)
        ? payload.question.rubric_points.filter((p): p is string => typeof p === "string")
        : [],
    },
    selectedPlannedId: payload.selected_planned_id ?? null,
    source: payload.source === "adaptive" ? "adaptive" : "planned",
    adaptationReason: payload.adaptation_reason ?? null,
    engine: payload.engine ?? "unknown",
  };
}

// ---------------------------------------------------------------------------
// Speech analytics (Phase 6 — voice room delivery metrics)
// ---------------------------------------------------------------------------

interface AiSpeechPayload {
  words_per_minute: number;
  filler_word_count: number;
  filler_breakdown: Record<string, number>;
  pause_count: number;
  longest_pause_sec: number;
  total_speak_sec: number;
  clarity_score: number;
  confidence_score: number;
  pacing_score: number;
  vocabulary_richness: number;
  engine: string;
}

export interface AiSpeechMetrics {
  wordsPerMinute: number;
  fillerWordCount: number;
  fillerBreakdown: Record<string, number>;
  pauseCount: number;
  longestPauseSec: number;
  totalSpeakSec: number;
  clarityScore: number;
  confidenceScore: number;
  pacingScore: number;
  vocabularyRichness: number;
  engine: string;
}

/**
 * Delivery analysis for a transcribed voice answer. Duration is passed when
 * the client measured it, letting the engine compute real words-per-minute.
 */
export async function requestSpeechAnalysis(input: {
  transcript: string;
  durationSec?: number | null;
}): Promise<AiSpeechMetrics> {
  const payload = await aiPost<AiSpeechPayload>(
    "/ai/speech/analyze",
    {
      transcript: input.transcript,
      ...(input.durationSec && input.durationSec > 0
        ? { duration_sec: input.durationSec }
        : {}),
    },
    SPEECH_ANALYSIS_TIMEOUT_MS
  );
  return {
    wordsPerMinute: payload.words_per_minute,
    fillerWordCount: payload.filler_word_count,
    fillerBreakdown:
      payload.filler_breakdown && typeof payload.filler_breakdown === "object"
        ? payload.filler_breakdown
        : {},
    pauseCount: payload.pause_count,
    longestPauseSec: payload.longest_pause_sec,
    totalSpeakSec: payload.total_speak_sec,
    clarityScore: payload.clarity_score,
    confidenceScore: payload.confidence_score,
    pacingScore: payload.pacing_score,
    vocabularyRichness: payload.vocabulary_richness,
    engine: payload.engine ?? "unknown",
  };
}
