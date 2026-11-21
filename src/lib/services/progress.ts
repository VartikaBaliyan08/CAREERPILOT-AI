// ============================================================================
// CareerPilot AI — Performance Dashboard & History Contracts (Phase 7)
// ============================================================================
// DTOs for GET /api/progress/overview — the single call behind the Progress
// History view. Composes the ProgressHistory snapshot series (interview
// scores, resume ATS, speech clarity, completed tasks) with per-module stats
// (interviews, evaluations, speech, roadmap, resumes), a recent-activity
// feed and the roadmap milestone summary.
// ============================================================================

import { z } from "zod";
import type { ProgressMetric } from "@/lib/services/career";

// ---------------------------------------------------------------------------
// Metric series
// ---------------------------------------------------------------------------

export const METRIC_LABELS: Record<string, string> = {
  AVG_INTERVIEW_SCORE: "Interview score",
  RESUME_ATS: "Resume readiness",
  SPEECH_CLARITY: "Speech clarity",
  TASKS_COMPLETED: "Learning tasks completed",
};

export const METRIC_DESCRIPTIONS: Record<string, string> = {
  AVG_INTERVIEW_SCORE: "Overall score of each completed mock interview",
  RESUME_ATS: "Deterministic readiness check after every resume parse",
  SPEECH_CLARITY: "Clarity score of each analyzed voice answer",
  TASKS_COMPLETED: "Cumulative completed roadmap tasks",
};

export const PROGRESS_OVERVIEW_LIMITS = {
  /** Max snapshot rows considered per series. */
  MAX_POINTS_PER_METRIC: 60,
  /** Max activity-feed events returned. */
  MAX_ACTIVITY: 15,
  /** Max recently completed milestone tasks. */
  MAX_MILESTONES: 6,
} as const;

export const OverviewQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
});
export type OverviewQuery = z.infer<typeof OverviewQuerySchema>;

/** One metric's full history — points ordered oldest → newest. */
export interface MetricSeriesDto {
  metric: string;
  label: string;
  description: string;
  /** "score" (0..100) or "count" (cumulative). */
  unit: "score" | "count";
  points: {
    id: string;
    value: number;
    recordedAt: string;
    context: Record<string, unknown> | null;
  }[];
  latest: number | null;
  /** Best value within the window (for count metrics, the final value). */
  best: number | null;
  first: number | null;
  /** latest − previous point (null with fewer than 2 points). */
  delta: number | null;
  count: number;
}

// ---------------------------------------------------------------------------
// Module stats + activity + milestones
// ---------------------------------------------------------------------------

export interface ModuleStatDto {
  key: "interviews" | "evaluations" | "speech" | "roadmap" | "resumes";
  label: string;
  /** Headline value, already formatted ("2", "71%", "—"). */
  value: string;
  /** Supporting line under the headline ("1 completed session"). */
  detail: string | null;
  /** Optional 0..100 score to render a mini bar (null = hide). */
  bar: number | null;
}

export interface ActivityEventDto {
  id: string;
  metric: string;
  /** Human-readable event line, built from the snapshot + context. */
  label: string;
  value: number;
  recordedAt: string;
  context: Record<string, unknown> | null;
}

export interface RoadmapMilestoneSummaryDto {
  hasRoadmap: boolean;
  targetRole: string | null;
  totalTasks: number | null;
  completedCount: number | null;
  progressPercent: number | null;
  /** Recently completed tasks, newest completion first. */
  completedTasks: {
    id: string;
    title: string;
    category: string | null;
    completedAt: string | null;
  }[];
}

export interface PerformanceOverviewDto {
  /** One entry per known metric that has at least one snapshot, plus every
   *  known metric with an empty series so the UI can render stable charts. */
  metrics: MetricSeriesDto[];
  moduleStats: ModuleStatDto[];
  activity: ActivityEventDto[];
  milestones: RoadmapMilestoneSummaryDto;
  generatedAt: string;
}
