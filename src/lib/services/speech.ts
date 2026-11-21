// ============================================================================
// CareerPilot AI — Speech Analytics Service (Phase 6)
// ============================================================================
// Cross-session delivery analytics for voice interviews. Aggregates the
// per-answer SpeechAnalytics rows (produced by the voice room through the
// /ai/speech/analyze engine) into:
//
//   totals     — KPIs across every analyzed voice answer
//   trend      — chronological per-answer points for the charts
//   topFillers — merged filler-word breakdown, most frequent first
//   sessions   — per-session summaries with their own averages
//
// Everything is scoped to the owning user (ownership enforced at the query
// level: speech rows are always joined through the user's interviews).
// This endpoint is read-only — no Zod request body is needed.
// ============================================================================

import { db } from "@/lib/db";
import type { SpeechAveragesDto, SpeechMetricsDto } from "@/lib/services/interviews";

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------

/** Aggregated delivery KPIs across all analyzed voice answers. */
export interface SpeechTotalsDto {
  /** Voice sessions that carry at least one analyzed answer. */
  sessionCount: number;
  /** Number of analyzed voice answers. */
  voiceAnswerCount: number;
  /** Total analyzed speaking time, seconds. */
  totalSpeakSec: number;
  totalFillers: number;
  totalPauses: number;
  avgWordsPerMinute: number | null;
  avgClarityScore: number | null;
  avgConfidenceScore: number | null;
  avgPacingScore: number | null;
  avgVocabularyRichness: number | null;
}

export interface SpeechFillerTotalDto {
  word: string;
  count: number;
}

/** One chart point — a single analyzed voice answer. */
export interface SpeechTrendPointDto {
  answerId: string | null;
  interviewId: string;
  /** Role of the parent session — used in chart tooltips. */
  role: string;
  recordedAt: string;
  wordsPerMinute: number | null;
  fillerWordCount: number | null;
  pauseCount: number | null;
  totalSpeakSec: number | null;
  clarityScore: number | null;
  confidenceScore: number | null;
  pacingScore: number | null;
  vocabularyRichness: number | null;
  /** Analyzer provenance, e.g. "heuristic-prosody-v1". */
  engine: string | null;
}

export interface SpeechSessionSummaryDto {
  interviewId: string;
  role: string;
  status: string;
  difficulty: string;
  createdAt: string;
  completedAt: string | null;
  questionCount: number;
  /** Speech rows with an answer attached (i.e. actual voice answers). */
  voiceAnswerCount: number;
  averages: SpeechAveragesDto;
}

export interface SpeechOverviewDto {
  totals: SpeechTotalsDto;
  topFillers: SpeechFillerTotalDto[];
  /** Oldest → newest, across sessions. */
  trend: SpeechTrendPointDto[];
  /** Newest session first. */
  sessions: SpeechSessionSummaryDto[];
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------

interface SpeechRow {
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
  recordedAt: Date;
}

function parseBreakdown(json: string | null): Record<string, number> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed as Record<string, unknown>).filter(
          (entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0
        )
      );
    }
  } catch {
    // Corrupt JSON — treat as no filler data.
  }
  return {};
}

function average(values: (number | null)[]): number | null {
  const filled = values.filter((v): v is number => typeof v === "number");
  if (filled.length === 0) return null;
  return Math.round((filled.reduce((sum, v) => sum + v, 0) / filled.length) * 10) / 10;
}

function toMetrics(row: SpeechRow): SpeechMetricsDto {
  return {
    answerId: row.answerId,
    wordsPerMinute: row.wordsPerMinute,
    fillerWordCount: row.fillerWordCount,
    fillerBreakdown: parseBreakdown(row.fillerBreakdownJson),
    pauseCount: row.pauseCount,
    longestPauseSec: row.longestPauseSec,
    totalSpeakSec: row.totalSpeakSec,
    clarityScore: row.clarityScore,
    confidenceScore: row.confidenceScore,
    pacingScore: row.pacingScore,
    vocabularyRichness: row.vocabularyRichness,
    engine: null,
    recordedAt: row.recordedAt.toISOString(),
  };
}

/** Cross-session speech analytics for the authenticated user. */
export async function getSpeechOverview(userId: string): Promise<SpeechOverviewDto> {
  const interviews = await db.interview.findMany({
    where: { userId, mode: "VOICE" },
    orderBy: { createdAt: "desc" as const },
    include: {
      speechAnalytics: { orderBy: { recordedAt: "asc" as const } },
    },
  });

  const sessions: SpeechSessionSummaryDto[] = [];
  const fillerTotals = new Map<string, number>();
  const allMetrics: SpeechMetricsDto[] = [];
  const trendByRow = new Map<string, SpeechTrendPointDto>();

  for (const interview of interviews) {
    const metrics = interview.speechAnalytics.map(toMetrics);
    allMetrics.push(...metrics);

    // Merge filler breakdowns into the global histogram.
    for (const metric of metrics) {
      for (const [word, count] of Object.entries(metric.fillerBreakdown)) {
        fillerTotals.set(word, (fillerTotals.get(word) ?? 0) + count);
      }
    }

    // Chart points (kept in chronological order per session).
    interview.speechAnalytics.forEach((row) => {
      trendByRow.set(row.id, {
        answerId: row.answerId,
        interviewId: interview.id,
        role: interview.role,
        recordedAt: row.recordedAt.toISOString(),
        wordsPerMinute: row.wordsPerMinute,
        fillerWordCount: row.fillerWordCount,
        pauseCount: row.pauseCount,
        totalSpeakSec: row.totalSpeakSec,
        clarityScore: row.clarityScore,
        confidenceScore: row.confidenceScore,
        pacingScore: row.pacingScore,
        vocabularyRichness: row.vocabularyRichness,
        engine: row.engine,
      });
    });

    sessions.push({
      interviewId: interview.id,
      role: interview.role,
      status: interview.status,
      difficulty: interview.difficulty,
      createdAt: interview.createdAt.toISOString(),
      completedAt: interview.completedAt ? interview.completedAt.toISOString() : null,
      questionCount: interview.questionCount,
      voiceAnswerCount: interview.speechAnalytics.filter((row) => row.answerId).length,
      averages: {
        answerCount: metrics.length,
        clarityScore: average(metrics.map((m) => m.clarityScore)),
        confidenceScore: average(metrics.map((m) => m.confidenceScore)),
        pacingScore: average(metrics.map((m) => m.pacingScore)),
        vocabularyRichness: average(metrics.map((m) => m.vocabularyRichness)),
        wordsPerMinute: average(metrics.map((m) => m.wordsPerMinute)),
        fillerWordCount: average(metrics.map((m) => m.fillerWordCount)),
      },
    });
  }

  const trend = [...trendByRow.values()].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
  );

  const totals: SpeechTotalsDto = {
    sessionCount: sessions.filter((s) => s.voiceAnswerCount > 0).length,
    voiceAnswerCount: allMetrics.filter((m) => m.answerId).length,
    totalSpeakSec:
      Math.round(
        allMetrics.reduce((sum, m) => sum + (m.totalSpeakSec ?? 0), 0) * 10
      ) / 10,
    totalFillers: allMetrics.reduce((sum, m) => sum + (m.fillerWordCount ?? 0), 0),
    totalPauses: allMetrics.reduce((sum, m) => sum + (m.pauseCount ?? 0), 0),
    avgWordsPerMinute: average(allMetrics.map((m) => m.wordsPerMinute)),
    avgClarityScore: average(allMetrics.map((m) => m.clarityScore)),
    avgConfidenceScore: average(allMetrics.map((m) => m.confidenceScore)),
    avgPacingScore: average(allMetrics.map((m) => m.pacingScore)),
    avgVocabularyRichness: average(allMetrics.map((m) => m.vocabularyRichness)),
  };

  const topFillers = [...fillerTotals.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 8);

  return { totals, topFillers, trend, sessions };
}
