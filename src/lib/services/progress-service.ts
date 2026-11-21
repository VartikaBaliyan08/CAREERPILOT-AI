// ============================================================================
// CareerPilot AI — Performance Dashboard Service (Phase 7)
// ============================================================================
// Aggregates the user's ProgressHistory snapshots plus live per-module counts
// into the PerformanceOverviewDto consumed by the Progress History view.
//
// Everything is scoped to the owning user. Read-only — snapshots are written
// by the flows that produce the underlying events (interview completion,
// resume parsing, voice-answer analytics, roadmap task completion).
// ============================================================================

import { db } from "@/lib/db";
import {
  METRIC_DESCRIPTIONS,
  METRIC_LABELS,
  PROGRESS_OVERVIEW_LIMITS,
  type ActivityEventDto,
  type MetricSeriesDto,
  type ModuleStatDto,
  type PerformanceOverviewDto,
  type RoadmapMilestoneSummaryDto,
} from "@/lib/services/progress";
import { PROGRESS_METRICS, type ProgressMetric } from "@/lib/services/career";

const KNOWN_METRICS = PROGRESS_METRICS as readonly string[];

// ---------------------------------------------------------------------------
// Metric series
// ---------------------------------------------------------------------------

function parseContext(json: string | null): Record<string, unknown> | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Corrupt JSON — treat as no context.
  }
  return null;
}

interface SnapshotRow {
  id: string;
  metric: string;
  value: number;
  recordedAt: Date;
  contextJson: string | null;
}

function buildSeries(metric: string, rows: SnapshotRow[]): MetricSeriesDto {
  const points = rows.map((row) => ({
    id: row.id,
    value: row.value,
    recordedAt: row.recordedAt.toISOString(),
    context: parseContext(row.contextJson),
  }));

  const latest = points.length > 0 ? points[points.length - 1].value : null;
  const first = points.length > 0 ? points[0].value : null;
  const delta =
    points.length >= 2
      ? Math.round((points[points.length - 1].value - points[points.length - 2].value) * 10) / 10
      : null;
  const best =
    points.length === 0
      ? null
      : metric === "TASKS_COMPLETED"
        ? points[points.length - 1].value // cumulative — the final value is current
        : Math.max(...points.map((p) => p.value));

  return {
    metric,
    label: METRIC_LABELS[metric] ?? metric,
    description: METRIC_DESCRIPTIONS[metric] ?? "Recorded metric snapshots",
    unit: metric === "TASKS_COMPLETED" ? "count" : "score",
    points,
    latest,
    best,
    first,
    delta,
    count: points.length,
  };
}

// ---------------------------------------------------------------------------
// Activity feed
// ---------------------------------------------------------------------------

function describeEvent(metric: string, value: number, context: Record<string, unknown> | null): string {
  const role = typeof context?.role === "string" ? context.role : null;
  const fileName = typeof context?.fileName === "string" ? context.fileName : null;
  const category = typeof context?.category === "string" ? context.category.toLowerCase() : null;

  switch (metric) {
    case "AVG_INTERVIEW_SCORE":
      return role
        ? `Mock interview completed — scored ${Math.round(value)} for ${role}`
        : `Mock interview completed — scored ${Math.round(value)}`;
    case "RESUME_ATS":
      return fileName
        ? `Resume parsed — readiness ${Math.round(value)} for "${fileName}"`
        : `Resume parsed — readiness ${Math.round(value)}`;
    case "SPEECH_CLARITY":
      return role
        ? `Voice answer analyzed — clarity ${Math.round(value)} (${role})`
        : `Voice answer analyzed — clarity ${Math.round(value)}`;
    case "TASKS_COMPLETED":
      return category
        ? `Roadmap task completed — ${value} total (${category})`
        : `Roadmap task completed — ${value} total`;
    default:
      return `${metric} snapshot — ${value}`;
  }
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export async function getPerformanceOverview(userId: string): Promise<PerformanceOverviewDto> {
  const [
    snapshots,
    completedInterviews,
    practiceAgg,
    interviewAnswerAgg,
    speechRows,
    roadmap,
    parsedResumesRows,
  ] = await Promise.all([
    db.progressHistory.findMany({
      where: { userId },
      orderBy: { recordedAt: "asc" as const },
      take: 400,
    }),
    db.interview.findMany({
      where: { userId, status: "COMPLETED" },
      select: { id: true, role: true, overallScore: true, completedAt: true, mode: true },
      orderBy: { completedAt: "desc" as const },
      take: 50,
    }),
    // Practice-evaluation aggregates (Evaluation Lab).
    db.practiceEvaluation.aggregate({
      where: { userId, overallScore: { not: null } },
      _avg: { overallScore: true },
      _count: { overallScore: true },
    }),
    // Interview-answer evaluation count (across all sessions).
    db.interviewAnswer.aggregate({
      where: { interview: { userId }, evaluation: { isNot: null } },
      _count: { id: true },
    }),
    // Voice delivery rows across the user's sessions.
    db.speechAnalytics.findMany({
      where: { interview: { userId } },
      select: { clarityScore: true },
      orderBy: { recordedAt: "desc" as const },
      take: 100,
    }),
    // Current roadmap + its tasks (milestone summary + progress).
    db.careerRoadmap.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" as const },
      include: { tasks: { select: { id: true, title: true, category: true, status: true, completedAt: true } } },
    }),
    // Parsed resumes for the readiness headline.
    db.resume.findMany({
      where: { userId, status: "PARSED" },
      select: { atsScore: true },
      orderBy: { createdAt: "desc" as const },
      take: 50,
    }),
  ]);

  // --- metric series (all known metrics, even empty ones for stable charts) --
  const grouped = new Map<string, SnapshotRow[]>();
  for (const row of snapshots) {
    const bucket = grouped.get(row.metric) ?? [];
    bucket.push(row);
    grouped.set(row.metric, bucket);
  }

  const metrics: MetricSeriesDto[] = [];
  const orderedMetrics = [
    ...KNOWN_METRICS,
    ...[...grouped.keys()].filter((m) => !KNOWN_METRICS.includes(m as ProgressMetric)),
  ];
  for (const metric of orderedMetrics) {
    const rows = (grouped.get(metric) ?? []).slice(
      -PROGRESS_OVERVIEW_LIMITS.MAX_POINTS_PER_METRIC
    );
    metrics.push(buildSeries(metric, rows));
  }

  // --- module stats ----------------------------------------------------------
  const completedWithScore = completedInterviews.filter(
    (i) => typeof i.overallScore === "number"
  );
  const avgInterviewScore =
    completedWithScore.length > 0
      ? Math.round(
          (completedWithScore.reduce((sum, i) => sum + (i.overallScore ?? 0), 0) /
            completedWithScore.length) *
            10
        ) / 10
      : null;

  const practiceCount = practiceAgg._count.overallScore ?? 0;
  const interviewAnswerCount = interviewAnswerAgg._count.id ?? 0;
  const avgPractice = practiceAgg._avg.overallScore;

  const speechCount = speechRows.length;
  const clarityValues = speechRows
    .map((s) => s.clarityScore)
    .filter((v): v is number => typeof v === "number");
  const avgClarity =
    clarityValues.length > 0
      ? Math.round((clarityValues.reduce((sum, v) => sum + v, 0) / clarityValues.length) * 10) / 10
      : null;

  const roadmapTasks = roadmap?.tasks ?? [];
  const roadmapCompleted = roadmapTasks.filter((t) => t.status === "COMPLETED").length;

  const parsedCount = parsedResumesRows.length;
  const bestAts = parsedResumesRows.reduce<number | null>(
    (best, r) =>
      typeof r.atsScore === "number" && (best === null || r.atsScore > best) ? r.atsScore : best,
    null
  );

  const moduleStats: ModuleStatDto[] = [
    {
      key: "interviews",
      label: "Mock interviews",
      value: String(completedInterviews.length),
      detail:
        completedInterviews.length > 0
          ? `${completedWithScore.length} scored · avg ${avgInterviewScore ?? "—"}`
          : "No completed sessions yet",
      bar: avgInterviewScore,
    },
    {
      key: "evaluations",
      label: "Answer evaluations",
      value: String(practiceCount + interviewAnswerCount),
      detail:
        practiceCount + interviewAnswerCount > 0
          ? `Practice avg ${avgPractice !== null && avgPractice !== undefined ? Math.round(avgPractice) : "—"}`
          : "Nothing evaluated yet",
      bar: avgPractice !== null && avgPractice !== undefined ? avgPractice : null,
    },
    {
      key: "speech",
      label: "Voice answers analyzed",
      value: String(speechCount),
      detail: clarityValues.length > 0 ? `Clarity avg ${avgClarity ?? "—"}` : "No voice answers yet",
      bar: avgClarity,
    },
    {
      key: "roadmap",
      label: "Roadmap progress",
      value: roadmapTasks.length > 0 ? `${roadmapCompleted}/${roadmapTasks.length}` : "—",
      detail: roadmap?.targetRole ? `Target: ${roadmap.targetRole}` : "No roadmap generated yet",
      bar:
        roadmapTasks.length > 0
          ? Math.round((roadmapCompleted / roadmapTasks.length) * 100)
          : null,
    },
    {
      key: "resumes",
      label: "Resumes parsed",
      value: String(parsedCount),
      detail: bestAts !== null ? `Best readiness ${Math.round(bestAts)}` : "No parsed resumes yet",
      bar: bestAts,
    },
  ];

  // --- activity feed ----------------------------------------------------------
  const recent = [...snapshots]
    .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime())
    .slice(0, PROGRESS_OVERVIEW_LIMITS.MAX_ACTIVITY);

  const activity: ActivityEventDto[] = recent.map((row) => {
    const context = parseContext(row.contextJson);
    return {
      id: row.id,
      metric: row.metric,
      value: row.value,
      recordedAt: row.recordedAt.toISOString(),
      context,
      label: describeEvent(row.metric, row.value, context),
    };
  });

  // --- roadmap milestones -------------------------------------------------------
  const completedTasks = roadmapTasks
    .filter((t) => t.status === "COMPLETED" && t.completedAt)
    .sort((a, b) => (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0))
    .slice(0, PROGRESS_OVERVIEW_LIMITS.MAX_MILESTONES);

  const milestones: RoadmapMilestoneSummaryDto = {
    hasRoadmap: Boolean(roadmap),
    targetRole: roadmap?.targetRole ?? null,
    totalTasks: roadmap ? roadmapTasks.length : null,
    completedCount: roadmap ? roadmapCompleted : null,
    progressPercent:
      roadmap && roadmapTasks.length > 0
        ? Math.round((roadmapCompleted / roadmapTasks.length) * 100)
        : null,
    completedTasks: completedTasks.map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
    })),
  };

  return {
    metrics,
    moduleStats,
    activity,
    milestones,
    generatedAt: new Date().toISOString(),
  };
}
