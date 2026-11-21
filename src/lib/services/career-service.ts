// ============================================================================
// CareerPilot AI — Career Roadmap Service (Phase 7)
// ============================================================================
// Roadmap generation and lifecycle with ownership checks. Generation calls the
// FastAPI planner (career-ai bridge), grounds the skill gaps (explicit focus
// areas, falling back to missing skills from the user's latest match reports)
// and persists the plan into career_roadmaps + learning_tasks +
// learning_resources in one transaction. One active roadmap per user —
// regenerating replaces the previous plan (tasks/resources cascade).
//
// Milestone ↔ task linkage lives in the roadmap's milestonesJson payload:
// { engine, generatedAt, milestones: [{ ...milestone, taskIds }] }. Task rows
// carry suggested due dates derived from their milestone's month window so the
// UI can render a real calendar timeline.
//
// Failure policy: invalid input/ownership failures surface as 4xx before any
// write. AI failures during generation surface as 502/422 and nothing is
// persisted; the previous roadmap (if any) stays intact.
// ============================================================================

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { Errors } from "@/lib/api/errors";
import { requestRoadmap, type AiRoadmapResult } from "@/lib/services/career-ai";
import {
  ROADMAP_LIMITS,
  type GenerateRoadmapInput,
  type MilestoneDto,
  type ProgressHistoryDto,
  type ProgressQuery,
  type ProgressPointDto,
  type RoadmapBundleDto,
  type RoadmapDto,
  type RoadmapResourceDto,
  type RoadmapRunDto,
  type RoadmapStatsDto,
  type RoadmapTaskDto,
  type TaskUpdateDto,
  type UpdateTaskInput,
} from "@/lib/services/career";

// ---------------------------------------------------------------------------
// Row types
// ---------------------------------------------------------------------------

type TaskRowWithResources = Prisma.LearningTaskGetPayload<{
  include: { resources: true };
}>;

type RoadmapRowWithTasks = Prisma.CareerRoadmapGetPayload<{
  include: { tasks: { include: { resources: true } } };
}>;

interface MilestonesPayload {
  engine?: unknown;
  generatedAt?: unknown;
  milestones?: unknown;
}

// ---------------------------------------------------------------------------
// Payload parsing
// ---------------------------------------------------------------------------

function parseMilestonesPayload(raw: string | null): {
  engine: string | null;
  generatedAt: string | null;
  milestones: MilestoneDto[];
  taskEffortHours: Map<string, number>;
} {
  if (!raw) {
    return { engine: null, generatedAt: null, milestones: [], taskEffortHours: new Map() };
  }
  try {
    const payload = JSON.parse(raw) as MilestonesPayload & {
      taskEffortHours?: unknown;
    };
    if (!Array.isArray(payload.milestones)) {
      return { engine: null, generatedAt: null, milestones: [], taskEffortHours: new Map() };
    }
    const milestones: MilestoneDto[] = [];
    for (const item of payload.milestones) {
      if (!item || typeof item !== "object") continue;
      const m = item as Record<string, unknown>;
      if (typeof m.id !== "string" || typeof m.title !== "string") continue;
      milestones.push({
        id: m.id,
        title: m.title,
        monthStart: typeof m.monthStart === "number" ? m.monthStart : 1,
        monthEnd: typeof m.monthEnd === "number" ? m.monthEnd : 1,
        focus: typeof m.focus === "string" ? m.focus : "",
        goal: typeof m.goal === "string" ? m.goal : "",
        taskIds: Array.isArray(m.taskIds)
          ? m.taskIds.filter((id): id is string => typeof id === "string")
          : [],
        effortHours: typeof m.effortHours === "number" ? m.effortHours : 0,
      });
    }
    const taskEffortHours = new Map<string, number>();
    if (payload.taskEffortHours && typeof payload.taskEffortHours === "object") {
      for (const [taskId, hours] of Object.entries(
        payload.taskEffortHours as Record<string, unknown>
      )) {
        if (typeof hours === "number" && hours > 0) taskEffortHours.set(taskId, hours);
      }
    }
    return {
      engine: typeof payload.engine === "string" ? payload.engine : null,
      generatedAt: typeof payload.generatedAt === "string" ? payload.generatedAt : null,
      milestones,
      taskEffortHours,
    };
  } catch {
    return { engine: null, generatedAt: null, milestones: [], taskEffortHours: new Map() };
  }
}

function toResourceDto(row: Prisma.LearningResourceGetPayload<object>): RoadmapResourceDto {
  return {
    id: row.id,
    taskId: row.taskId,
    title: row.title,
    url: row.url,
    type: row.type,
    provider: row.provider,
    durationMins: row.durationMins,
  };
}

const PRIORITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const STATUS_RANK: Record<string, number> = { IN_PROGRESS: 0, PENDING: 1, COMPLETED: 2 };

function toTaskDto(
  row: TaskRowWithResources,
  milestoneByTaskId: Map<string, string>,
  effortByTaskId: Map<string, number>
): RoadmapTaskDto {
  return {
    id: row.id,
    roadmapId: row.roadmapId,
    milestoneId: milestoneByTaskId.get(row.id) ?? null,
    title: row.title,
    description: row.description,
    category: row.category,
    priority: row.priority,
    status: row.status,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    effortHours: effortByTaskId.get(row.id) ?? null,
    resources: [...row.resources]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map(toResourceDto),
  };
}

function computeStats(tasks: RoadmapTaskDto[]): RoadmapStatsDto {
  const completed = tasks.filter((t) => t.status === "COMPLETED").length;
  const inProgress = tasks.filter((t) => t.status === "IN_PROGRESS").length;
  const pending = tasks.filter((t) => t.status === "PENDING").length;
  const totalEffortHours = tasks.reduce((sum, t) => sum + (t.effortHours ?? 0), 0);
  const completedEffortHours = tasks
    .filter((t) => t.status === "COMPLETED")
    .reduce((sum, t) => sum + (t.effortHours ?? 0), 0);
  return {
    totalTasks: tasks.length,
    pending,
    inProgress,
    completed,
    progressPercent: tasks.length === 0 ? 0 : Math.round((completed / tasks.length) * 100),
    totalEffortHours: Math.round(totalEffortHours),
    completedEffortHours: Math.round(completedEffortHours),
  };
}

function buildRoadmapDto(row: RoadmapRowWithTasks): RoadmapDto {
  const { engine, generatedAt, milestones, taskEffortHours } = parseMilestonesPayload(
    row.milestonesJson
  );

  // Resolve milestone linkage from the payload (task id → milestone id).
  const milestoneByTaskId = new Map<string, string>();
  for (const milestone of milestones) {
    for (const taskId of milestone.taskIds) {
      milestoneByTaskId.set(taskId, milestone.id);
    }
  }

  // Oldest first; within a milestone: dueDate, then priority, then status.
  const tasks = row.tasks
    .map((taskRow) => toTaskDto(taskRow, milestoneByTaskId, taskEffortHours))
    .sort((a, b) => {
      const dueA = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const dueB = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      if (dueA !== dueB) return dueA - dueB;
      const prioDiff =
        (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3);
      if (prioDiff !== 0) return prioDiff;
      return (STATUS_RANK[a.status] ?? 3) - (STATUS_RANK[b.status] ?? 3);
    });

  const resources = tasks.flatMap((task) => task.resources);

  return {
    id: row.id,
    targetRole: row.targetRole,
    currentLevel: row.currentLevel,
    targetLevel: row.targetLevel,
    timelineMonths: row.timelineMonths,
    summary: row.summary,
    milestones,
    tasks,
    resources,
    stats: computeStats(tasks),
    engine,
    generatedAt: generatedAt ?? row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Focus-area grounding
// ---------------------------------------------------------------------------

async function deriveFocusAreas(userId: string, requested: string[]): Promise<{
  focusAreas: string[];
  source: RoadmapRunDto["focusSource"];
}> {
  if (requested.length > 0) {
    return { focusAreas: requested.slice(0, ROADMAP_LIMITS.MAX_FOCUS_AREAS), source: "request" };
  }
  // Fall back to the missing skills of the user's latest match reports —
  // highest-demand-first ordering preserved by report recency.
  const matches = await db.resumeMatch.findMany({
    where: { resume: { userId }, job: { userId } },
    orderBy: { createdAt: "desc" as const },
    take: 5,
    select: { missingSkillsJson: true },
  });
  const seen = new Set<string>();
  const focusAreas: string[] = [];
  for (const match of matches) {
    if (!match.missingSkillsJson) continue;
    try {
      const parsed = JSON.parse(match.missingSkillsJson);
      if (!Array.isArray(parsed)) continue;
      for (const skill of parsed) {
        if (typeof skill !== "string") continue;
        const name = skill.trim();
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        focusAreas.push(name);
        if (focusAreas.length >= ROADMAP_LIMITS.MAX_FOCUS_AREAS) break;
      }
    } catch {
      // Corrupt JSON — skip this report.
    }
    if (focusAreas.length >= ROADMAP_LIMITS.MAX_FOCUS_AREAS) break;
  }
  return { focusAreas, source: focusAreas.length > 0 ? "match-reports" : "none" };
}

/** Calendar-month addition (clamps overflow days to the month end). */
function addMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(year, month + months, 1));
  const daysInTarget = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate();
  target.setUTCDate(Math.min(day, daysInTarget));
  return target;
}

// ---------------------------------------------------------------------------
// Roadmap generation & fetch
// ---------------------------------------------------------------------------

export async function generateRoadmap(
  userId: string,
  input: GenerateRoadmapInput
): Promise<RoadmapRunDto> {
  // Profile defaults: the onboarding target role/levels fill in what the
  // caller omitted, so the plan always reflects the user's stated goals.
  const profile = await db.candidateProfile.findUnique({
    where: { userId },
    select: { targetRole: true, currentLevel: true, targetLevel: true, headline: true },
  });

  const targetRole = input.targetRole || profile?.targetRole || "";
  if (!targetRole) {
    throw Errors.unprocessable("A target role is required to generate a roadmap.");
  }
  const currentLevel = input.currentLevel ?? profile?.currentLevel ?? null;
  const targetLevel = input.targetLevel ?? profile?.targetLevel ?? null;

  const { focusAreas, source } = await deriveFocusAreas(userId, input.focusAreas);

  const plan: AiRoadmapResult = await requestRoadmap({
    targetRole,
    currentLevel: currentLevel ?? undefined,
    targetLevel: targetLevel ?? undefined,
    timelineMonths: input.timelineMonths,
    skillGaps: focusAreas,
  });

  // Normalize + cap the plan before persisting.
  const now = new Date();
  const milestones = plan.milestones.slice(0, 8);
  const tasks = plan.tasks.slice(0, ROADMAP_LIMITS.MAX_TASKS);
  const milestoneIds = new Set(milestones.map((m) => m.id));
  const milestoneWindow = new Map(milestones.map((m) => [m.id, m] as const));

  // One active roadmap per user: replacing deletes the previous plan (and its
  // tasks/resources cascade) inside the same transaction as the new writes.
  await db.$transaction(async (tx) => {
    await tx.careerRoadmap.deleteMany({ where: { userId } });

    const roadmap = await tx.careerRoadmap.create({
      data: {
        userId,
        targetRole,
        currentLevel,
        targetLevel,
        timelineMonths: input.timelineMonths,
        summary: plan.summary,
        milestonesJson: "[]", // filled after task ids are known
      },
    });

    const milestoneTaskIds = new Map<string, string[]>();
    const createdTaskIds = new Map<string, string>(); // planner task id → row id
    for (const task of tasks) {
      // Tasks whose milestone was dropped (defensive cap) land in milestone 1.
      const milestoneId = milestoneIds.has(task.milestoneId)
        ? task.milestoneId
        : (milestones[0]?.id ?? "");
      const bucket = milestoneTaskIds.get(milestoneId) ?? [];
      bucket.push(""); // placeholder — replaced with the real row id below
      milestoneTaskIds.set(milestoneId, bucket);

      const window = milestoneWindow.get(milestoneId);
      const dueDate = window ? addMonths(now, window.monthEnd) : null;

      const created = await tx.learningTask.create({
        data: {
          roadmapId: roadmap.id,
          title: task.title.slice(0, 160),
          description: task.description || null,
          category: task.category,
          priority: ["LOW", "MEDIUM", "HIGH"].includes(task.priority) ? task.priority : "MEDIUM",
          status: "PENDING",
          dueDate,
        },
      });
      bucket[bucket.length - 1] = created.id;
      createdTaskIds.set(task.id, created.id);

      for (const resource of task.resources.slice(0, ROADMAP_LIMITS.MAX_RESOURCES_PER_TASK)) {
        if (!resource.title) continue;
        await tx.learningResource.create({
          data: {
            taskId: created.id,
            roadmapId: roadmap.id,
            title: resource.title.slice(0, 160),
            url: resource.url,
            type: resource.type,
            provider: resource.provider,
            durationMins: resource.durationMins,
          },
        });
      }
    }

    const milestonesJson = {
      engine: plan.engine,
      generatedAt: now.toISOString(),
      milestones: milestones.map((m) => ({
        id: m.id,
        title: m.title,
        monthStart: m.monthStart,
        monthEnd: m.monthEnd,
        focus: m.focus,
        goal: m.goal,
        taskIds: milestoneTaskIds.get(m.id) ?? [],
        effortHours: m.effortHours,
      })),
      taskEffortHours: Object.fromEntries(
        tasks.map((t) => {
          const created = createdTaskIds.get(t.id);
          return [created ?? t.id, t.effortHours];
        })
      ),
    };

    await tx.careerRoadmap.update({
      where: { id: roadmap.id },
      data: { milestonesJson: JSON.stringify(milestonesJson) },
    });
  });

  const roadmap = await getRoadmapOrThrow(userId);
  return { roadmap, focusAreas, focusSource: source };
}

async function getRoadmapRow(userId: string): Promise<RoadmapRowWithTasks | null> {
  return db.careerRoadmap.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" as const },
    include: { tasks: { include: { resources: true } } },
  });
}

async function getRoadmapOrThrow(userId: string): Promise<RoadmapDto> {
  const row = await getRoadmapRow(userId);
  if (!row) {
    throw Errors.notFound("Roadmap not found.");
  }
  return buildRoadmapDto(row);
}

export async function getRoadmap(userId: string): Promise<RoadmapBundleDto> {
  const row = await getRoadmapRow(userId);
  if (!row) {
    return { roadmap: null };
  }
  return { roadmap: buildRoadmapDto(row) };
}

// ---------------------------------------------------------------------------
// Task updates (ownership enforced through the roadmap)
// ---------------------------------------------------------------------------

export async function updateTask(
  userId: string,
  taskId: string,
  input: UpdateTaskInput
): Promise<TaskUpdateDto> {
  const task = await db.learningTask.findUnique({
    where: { id: taskId },
    include: { roadmap: { select: { id: true, userId: true } } },
  });
  if (!task || task.roadmap.userId !== userId) {
    throw Errors.notFound("Learning task not found.");
  }

  const status = input.status ?? undefined;
  const completedAt =
    status === "COMPLETED"
      ? new Date()
      : status !== undefined
        ? null // moving back out of COMPLETED clears the timestamp
        : undefined;

  const updated = await db.learningTask.update({
    where: { id: taskId },
    data: {
      ...(status ? { status } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate ? new Date(input.dueDate) : null } : {}),
      ...(completedAt !== undefined ? { completedAt } : {}),
    },
    include: { resources: true },
  });

  // Completed-task snapshots feed the Progress History trend charts.
  if (status === "COMPLETED") {
    const completedCount = await db.learningTask.count({
      where: { roadmap: { userId }, status: "COMPLETED" },
    });
    await db.progressHistory.create({
      data: {
        userId,
        metric: "TASKS_COMPLETED",
        value: completedCount,
        contextJson: JSON.stringify({
          taskId,
          roadmapId: task.roadmap.id,
          category: updated.category,
        }),
      },
    });
  }

  const bundle = await getRoadmap(userId);
  const roadmap = bundle.roadmap;
  const dto = roadmap?.tasks.find((t) => t.id === taskId);
  if (!roadmap || !dto) {
    throw Errors.notFound("Learning task not found.");
  }
  return { task: dto, stats: roadmap.stats };
}

// ---------------------------------------------------------------------------
// Progress history (progress package — GET /api/progress)
// ---------------------------------------------------------------------------

export async function getProgressHistory(
  userId: string,
  query: ProgressQuery
): Promise<ProgressHistoryDto> {
  const rows = await db.progressHistory.findMany({
    where: { userId, ...(query.metric ? { metric: query.metric } : {}) },
    orderBy: { recordedAt: "desc" as const },
    take: Math.min(Math.max(query.limit, 1), 200),
  });

  const points: ProgressPointDto[] = rows.map((row) => {
    let context: Record<string, unknown> | null = null;
    if (row.contextJson) {
      try {
        const parsed = JSON.parse(row.contextJson);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          context = parsed as Record<string, unknown>;
        }
      } catch {
        context = null;
      }
    }
    return {
      id: row.id,
      metric: row.metric,
      value: row.value,
      recordedAt: row.recordedAt.toISOString(),
      context,
    };
  });

  const latest: Record<string, ProgressPointDto> = {};
  for (const point of points) {
    if (!latest[point.metric]) latest[point.metric] = point;
  }

  const metricRows = await db.progressHistory.findMany({
    where: { userId },
    distinct: ["metric"],
    select: { metric: true },
  });

  return {
    points,
    latest,
    metricsAvailable: metricRows.map((row) => row.metric).sort(),
  };
}
