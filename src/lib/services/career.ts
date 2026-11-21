// ============================================================================
// CareerPilot AI — Career Coach & Learning Roadmap Contracts (Phase 7)
// ============================================================================
// Zod schemas + TypeScript DTOs for the Career Roadmap module. Shared by the
// route handlers, the service layer and the frontend, so both sides agree on
// one contract. Roadmap plans are produced by the FastAPI AI service
// (heuristic-planner-v1) and persisted into career_roadmaps + learning_tasks +
// learning_resources; milestone↔task linkage lives in the roadmap's
// milestonesJson payload (each milestone carries its task ids).
// ============================================================================

import { z } from "zod";

// ---------------------------------------------------------------------------
// Constraints (enforced server-side, mirrored in the UI)
// ---------------------------------------------------------------------------
export const ROADMAP_LIMITS = {
  MIN_TARGET_ROLE_LENGTH: 2,
  MAX_TARGET_ROLE_LENGTH: 120,
  MIN_TIMELINE_MONTHS: 1,
  MAX_TIMELINE_MONTHS: 36,
  MAX_FOCUS_AREAS: 12,
  MAX_FOCUS_AREA_LENGTH: 80,
  /** Cap on persisted learning tasks per roadmap (defense in depth). */
  MAX_TASKS: 80,
  /** Cap on persisted resources per task. */
  MAX_RESOURCES_PER_TASK: 6,
} as const;

export const LEVELS = ["STUDENT", "JUNIOR", "MID", "SENIOR", "LEAD", "PRINCIPAL"] as const;
export type Level = (typeof LEVELS)[number];

export const TASK_CATEGORIES = [
  "SKILL",
  "PROJECT",
  "CERTIFICATION",
  "NETWORKING",
  "PORTFOLIO",
  "PRACTICE",
] as const;
export type TaskCategory = (typeof TASK_CATEGORIES)[number];

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const RESOURCE_TYPES = ["COURSE", "ARTICLE", "VIDEO", "BOOK", "DOC", "PRACTICE"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

// ---------------------------------------------------------------------------
// POST /api/career/roadmap — generation input
// ---------------------------------------------------------------------------

export const GenerateRoadmapSchema = z.object({
  targetRole: z
    .string()
    .trim()
    .min(ROADMAP_LIMITS.MIN_TARGET_ROLE_LENGTH, "Target role must be at least 2 characters")
    .max(ROADMAP_LIMITS.MAX_TARGET_ROLE_LENGTH, "Target role must be 120 characters or fewer"),
  currentRole: z.string().trim().max(120).optional(),
  currentLevel: z.enum(LEVELS).optional(),
  targetLevel: z.enum(LEVELS).optional(),
  timelineMonths: z.coerce
    .number()
    .int()
    .min(ROADMAP_LIMITS.MIN_TIMELINE_MONTHS, "Timeline must be at least 1 month")
    .max(ROADMAP_LIMITS.MAX_TIMELINE_MONTHS, "Timeline must be 36 months or fewer")
    .optional()
    .default(6),
  focusAreas: z
    .array(z.string().trim().min(1).max(ROADMAP_LIMITS.MAX_FOCUS_AREA_LENGTH))
    .max(ROADMAP_LIMITS.MAX_FOCUS_AREAS, "Focus on at most 12 skills")
    .optional()
    .default([]),
});
export type GenerateRoadmapInput = z.infer<typeof GenerateRoadmapSchema>;

// ---------------------------------------------------------------------------
// Roadmap DTOs
// ---------------------------------------------------------------------------

/** One time-phased milestone. Task linkage comes from the milestones payload. */
export interface MilestoneDto {
  id: string;
  title: string;
  /** 1-based inclusive month window within the plan horizon. */
  monthStart: number;
  monthEnd: number;
  focus: string;
  goal: string;
  /** Learning task ids that belong to this milestone (order = task order). */
  taskIds: string[];
  /** Roll-up of the linked tasks' suggested effort, hours. */
  effortHours: number;
}

/** Top-level payload shape persisted in CareerRoadmap.milestonesJson. */
export interface RoadmapMilestonesPayload {
  engine?: string;
  generatedAt?: string;
  milestones: MilestoneDto[];
  /** Per-task suggested effort in hours (taskId → hours). */
  taskEffortHours?: Record<string, number>;
}

export interface RoadmapResourceDto {
  id: string;
  taskId: string | null;
  title: string;
  url: string | null;
  type: ResourceType | string | null;
  provider: string | null;
  durationMins: number | null;
}

export interface RoadmapTaskDto {
  id: string;
  roadmapId: string;
  /** Milestone that owns this task (resolved from the milestones payload). */
  milestoneId: string | null;
  title: string;
  description: string | null;
  category: TaskCategory | string | null;
  priority: TaskPriority | string;
  status: TaskStatus | string;
  /** Suggested deadline derived from the milestone's month window. */
  dueDate: string | null;
  completedAt: string | null;
  /** Suggested effort in hours (from the planner; null when unknown). */
  effortHours: number | null;
  resources: RoadmapResourceDto[];
}

export interface RoadmapStatsDto {
  totalTasks: number;
  pending: number;
  inProgress: number;
  completed: number;
  /** 0..100 completion share, rounded. */
  progressPercent: number;
  /** Total suggested effort across tasks, hours. */
  totalEffortHours: number;
  completedEffortHours: number;
}

export interface RoadmapDto {
  id: string;
  targetRole: string;
  currentLevel: string | null;
  targetLevel: string | null;
  timelineMonths: number | null;
  summary: string | null;
  milestones: MilestoneDto[];
  tasks: RoadmapTaskDto[];
  resources: RoadmapResourceDto[];
  stats: RoadmapStatsDto;
  /** Planner provenance, e.g. "heuristic-planner-v1". */
  engine: string | null;
  generatedAt: string;
}

/** GET /api/career/roadmap — { roadmap: null } when none was generated yet. */
export interface RoadmapBundleDto {
  roadmap: RoadmapDto | null;
}

export interface RoadmapRunDto {
  roadmap: RoadmapDto;
  /** Skill gaps the planner actually consumed (from input or match reports). */
  focusAreas: string[];
  /** Where the focus areas came from — shown in the UI for transparency. */
  focusSource: "request" | "match-reports" | "none";
}

// ---------------------------------------------------------------------------
// PATCH /api/career/tasks/:id — task update
// ---------------------------------------------------------------------------

export const UpdateTaskSchema = z
  .object({
    status: z.enum(TASK_STATUSES).optional(),
    dueDate: z
      .string()
      .datetime({ offset: true, message: "dueDate must be an ISO datetime" })
      .nullable()
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update (status or dueDate)",
  });
export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;

export interface TaskUpdateDto {
  task: RoadmapTaskDto;
  stats: RoadmapStatsDto;
}

// ---------------------------------------------------------------------------
// GET /api/progress — metric history (progress package, Phase 7)
// ---------------------------------------------------------------------------

export const PROGRESS_METRICS = [
  "AVG_INTERVIEW_SCORE",
  "RESUME_ATS",
  "SPEECH_CLARITY",
  "TASKS_COMPLETED",
] as const;
export type ProgressMetric = (typeof PROGRESS_METRICS)[number];

export const ProgressQuerySchema = z.object({
  metric: z.enum(PROGRESS_METRICS).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
});
export type ProgressQuery = z.infer<typeof ProgressQuerySchema>;

export interface ProgressPointDto {
  id: string;
  metric: string;
  value: number;
  recordedAt: string;
  /** Optional context payload (interviewId, role, taskId…). */
  context: Record<string, unknown> | null;
}

export interface ProgressHistoryDto {
  points: ProgressPointDto[];
  /** Newest point per metric, for headline stats. */
  latest: Record<string, ProgressPointDto>;
  metricsAvailable: string[];
}
