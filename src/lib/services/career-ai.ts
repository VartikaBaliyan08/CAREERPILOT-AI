// ============================================================================
// CareerPilot AI — Career Planning Bridge (Phase 7)
// ============================================================================
// Calls the FastAPI AI service for roadmap generation. The heuristic planner
// ("heuristic-planner-v1") sequences skill gaps into time-phased milestones
// and expands them into learning/practice/portfolio tasks with resources.
// Every payload is mapped from the AI service's snake_case contract.
// ============================================================================

import { aiPost } from "@/lib/services/resume-ai";

const ROADMAP_TIMEOUT_MS = 20000;

export interface AiRoadmapResult {
  summary: string;
  engine: string;
  milestones: {
    id: string;
    title: string;
    monthStart: number;
    monthEnd: number;
    focus: string;
    goal: string;
    effortHours: number;
  }[];
  tasks: {
    id: string;
    milestoneId: string;
    title: string;
    description: string;
    category: string;
    priority: string;
    effortHours: number;
    resources: {
      title: string;
      url: string | null;
      type: string | null;
      provider: string | null;
      durationMins: number | null;
    }[];
  }[];
}

interface AiRoadmapPayload {
  summary: string;
  engine: string;
  milestones: {
    id: string;
    title: string;
    month_start: number;
    month_end: number;
    focus: string;
    goal: string;
    task_ids: string[];
    effort_hours: number;
  }[];
  tasks: {
    id: string;
    milestone_id: string;
    title: string;
    description: string;
    category: string;
    priority: string;
    effort_hours: number;
    resources: {
      title: string;
      url: string | null;
      type: string | null;
      provider: string | null;
      duration_mins: number | null;
    }[];
  }[];
}

function mapResult(payload: AiRoadmapPayload): AiRoadmapResult {
  const milestones = (Array.isArray(payload.milestones) ? payload.milestones : []).map((m) => ({
    id: String(m.id),
    title: String(m.title ?? "Milestone"),
    monthStart: Number(m.month_start) || 1,
    monthEnd: Number(m.month_end) || Number(m.month_start) || 1,
    focus: String(m.focus ?? ""),
    goal: String(m.goal ?? ""),
    effortHours: Number(m.effort_hours) || 0,
  }));
  const tasks = (Array.isArray(payload.tasks) ? payload.tasks : []).map((t) => ({
    id: String(t.id),
    milestoneId: String(t.milestone_id ?? ""),
    title: String(t.title ?? "Learning task"),
    description: String(t.description ?? ""),
    category: String(t.category ?? "SKILL"),
    priority: String(t.priority ?? "MEDIUM"),
    effortHours: Number(t.effort_hours) || 0,
    resources: (Array.isArray(t.resources) ? t.resources : []).map((r) => ({
      title: String(r.title ?? "Resource"),
      url: typeof r.url === "string" ? r.url : null,
      type: typeof r.type === "string" ? r.type : null,
      provider: typeof r.provider === "string" ? r.provider : null,
      durationMins: typeof r.duration_mins === "number" ? r.duration_mins : null,
    })),
  }));
  return {
    summary: String(payload.summary ?? ""),
    engine: String(payload.engine ?? "unknown"),
    milestones,
    tasks,
  };
}

export async function requestRoadmap(input: {
  targetRole: string;
  currentRole?: string;
  currentLevel?: string;
  targetLevel?: string;
  timelineMonths: number;
  skillGaps: string[];
}): Promise<AiRoadmapResult> {
  const payload = await aiPost<AiRoadmapPayload>(
    "/ai/career/roadmap",
    {
      target_role: input.targetRole,
      ...(input.currentRole ? { current_role: input.currentRole } : {}),
      ...(input.currentLevel ? { current_level: input.currentLevel } : {}),
      ...(input.targetLevel ? { target_level: input.targetLevel } : {}),
      timeline_months: input.timelineMonths,
      skill_gaps: input.skillGaps.length > 0 ? input.skillGaps : undefined,
    },
    ROADMAP_TIMEOUT_MS
  );
  return mapResult(payload);
}
