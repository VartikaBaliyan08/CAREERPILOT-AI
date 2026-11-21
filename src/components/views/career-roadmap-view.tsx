"use client";

// ============================================================================
// CareerPilot AI — Career Coach & Learning Roadmap (Phase 7, ACTIVE)
// ============================================================================
// REAL view backed by the career endpoints:
//   GET  /api/career/roadmap    → RoadmapBundleDto ({ roadmap | null })
//   POST /api/career/roadmap    → RoadmapRunDto (generation via planner)
//   PATCH /api/career/tasks/:id → TaskUpdateDto (optimistic status cycling)
//
// State A (no roadmap): a "Design your path" generator pre-filled from the
// candidate profile with suggested focus-area chips drawn from the latest
// match reports' missing skills.
//
// State B (roadmap exists): a header card with KPI stats + engine provenance,
// a vertical milestone timeline containing learning tasks with status
// cycling, categories, priorities, effort, due dates and resources, plus a
// per-status summary strip.
// ============================================================================

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  CircleDot,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  Route,
  Sparkles,
  Target,
  Trophy,
  Users,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { format } from "date-fns";
import { ApiClientError, apiRequest } from "@/lib/http";
import {
  LEVELS,
  ROADMAP_LIMITS,
  TASK_STATUSES,
  type Level,
  type RoadmapBundleDto,
  type RoadmapDto,
  type RoadmapResourceDto,
  type RoadmapRunDto,
  type RoadmapStatsDto,
  type RoadmapTaskDto,
  type TaskStatus,
  type TaskUpdateDto,
} from "@/lib/services/career";
import { type ProfileBundleDto } from "@/lib/services/profiles";
import { type MatchListDto } from "@/lib/services/jobs";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { GlassCard } from "@/components/shared/glass-card";
import { SectionHeading } from "@/components/shared/section-heading";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const NONE_LEVEL = "__none__";
const MAX_SUGGESTED_SKILLS = 8;

function levelLabel(level: string): string {
  const normalized = level.toLowerCase();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function toLevel(value: string | null | undefined): Level | null {
  if (!value) return null;
  const normalized = value.trim().toUpperCase();
  return (LEVELS as readonly string[]).includes(normalized) ? (normalized as Level) : null;
}

function fmtDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : format(date, "MMM d, yyyy");
}

function monthRange(start: number, end: number): string {
  return start === end ? `Month ${start}` : `Months ${start}–${end}`;
}

function nextStatus(status: string): TaskStatus {
  const index = TASK_STATUSES.indexOf(status as TaskStatus);
  return TASK_STATUSES[(index + 1) % TASK_STATUSES.length] ?? "PENDING";
}

const NEXT_STATUS_LABEL: Record<string, string> = {
  PENDING: "in progress",
  IN_PROGRESS: "complete",
  COMPLETED: "pending",
};

/** Union of the latest 3 matches' missing skills — deduped, capped at 8. */
function extractSuggestedSkills(matches: MatchListDto): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const match of matches.matches.slice(0, 3)) {
    for (const skill of match.missingSkills) {
      const trimmed = skill.trim();
      const key = trimmed.toLowerCase();
      if (!trimmed || seen.has(key)) continue;
      seen.add(key);
      out.push(trimmed);
      if (out.length >= MAX_SUGGESTED_SKILLS) return out;
    }
  }
  return out;
}

/** Local recompute so the optimistic toggle keeps the KPI strip honest. */
function recomputeStats(tasks: RoadmapTaskDto[], previous: RoadmapStatsDto): RoadmapStatsDto {
  const completed = tasks.filter((t) => t.status === "COMPLETED");
  const inProgress = tasks.filter((t) => t.status === "IN_PROGRESS").length;
  const totalEffort = tasks.reduce((sum, t) => sum + (t.effortHours ?? 0), 0);
  const completedEffort = completed.reduce((sum, t) => sum + (t.effortHours ?? 0), 0);
  return {
    totalTasks: tasks.length,
    pending: tasks.length - completed.length - inProgress,
    inProgress,
    completed: completed.length,
    progressPercent: tasks.length === 0 ? 0 : Math.round((completed.length / tasks.length) * 100),
    totalEffortHours: totalEffort > 0 ? totalEffort : previous.totalEffortHours,
    completedEffortHours: completedEffort,
  };
}

/** Prefer the embedded task resources; fall back to the roadmap-level list. */
function resourcesForTask(task: RoadmapTaskDto, all: RoadmapResourceDto[]): RoadmapResourceDto[] {
  if (task.resources.length > 0) return task.resources;
  return all.filter((r) => r.taskId === task.id);
}

// ---------------------------------------------------------------------------
// Visual maps
// ---------------------------------------------------------------------------

const CATEGORY_STYLE: Record<string, string> = {
  SKILL: "border-violet-400/25 bg-violet-500/10 text-violet-200",
  PROJECT: "border-blue-400/25 bg-blue-500/10 text-blue-200",
  CERTIFICATION: "border-amber-400/25 bg-amber-500/10 text-amber-200",
  PRACTICE: "border-cyan-400/25 bg-cyan-500/10 text-cyan-200",
  PORTFOLIO: "border-fuchsia-400/25 bg-fuchsia-500/10 text-fuchsia-200",
  NETWORKING: "border-white/10 bg-white/[0.04] text-slate-300",
};

const PRIORITY_STYLE: Record<string, string> = {
  HIGH: "text-rose-300",
  MEDIUM: "text-amber-300",
  LOW: "text-slate-400",
};

interface StatusVisual {
  icon: LucideIcon;
  button: string;
}

const STATUS_VISUAL: Record<string, StatusVisual> = {
  PENDING: {
    icon: Circle,
    button:
      "border-white/10 bg-white/[0.03] text-slate-500 hover:border-slate-300/40 hover:text-slate-300",
  },
  IN_PROGRESS: {
    icon: CircleDot,
    button:
      "border-violet-400/30 bg-violet-500/10 text-violet-300 hover:border-violet-300/60 hover:bg-violet-500/20",
  },
  COMPLETED: {
    icon: CheckCircle2,
    button:
      "border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:border-emerald-300/60 hover:bg-emerald-500/20",
  },
};

const MILESTONE_ICONS: LucideIcon[] = [Target, BookOpen, Wrench, Rocket, Users];

function milestoneIcon(index: number, total: number): LucideIcon {
  if (total > 1 && index === total - 1) return Trophy;
  return MILESTONE_ICONS[index % MILESTONE_ICONS.length] ?? Target;
}

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]", className)}>
      <div
        className="h-full rounded-full bg-violet-400/80 transition-[width] duration-700"
        style={{ width: `${Math.min(100, Math.max(2, value))}%` }}
      />
    </div>
  );
}

interface KpiCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  bar?: number;
}

function KpiCard({ icon: Icon, label, value, unit, sub, bar }: KpiCardProps) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-slate-500">
        <Icon aria-hidden="true" className="size-3.5 text-violet-300/80" />
        {label}
      </div>
      <p className="mt-2 flex items-baseline gap-1">
        <span className="text-xl font-semibold tabular-nums text-slate-100">{value}</span>
        {unit ? <span className="text-xs text-slate-500">{unit}</span> : null}
      </p>
      {typeof bar === "number" ? <ProgressBar value={bar} className="mt-2" /> : null}
      {sub ? <p className="mt-1.5 text-[11px] text-slate-500">{sub}</p> : null}
    </div>
  );
}

function StatusDot({ color, label, count }: { color: string; label: string; count: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", color)} />
      {label} <span className="tabular-nums text-slate-300">{count}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Generator form — shared by the first-run card and the regenerate dialog
// ---------------------------------------------------------------------------

interface RoadmapFormValues {
  targetRole: string;
  currentLevel: Level | null;
  targetLevel: Level | null;
  timelineMonths: number;
  focusAreas: string[];
}

interface RoadmapGeneratorFormProps {
  idPrefix: string;
  initialRole: string;
  initialCurrentLevel: Level | null;
  initialTargetLevel: Level | null;
  initialTimelineMonths: number;
  initialFocusAreas: string[];
  suggestedSkills: string[];
  submitting: boolean;
  submitLabel: string;
  alertMessage: string | null;
  onCancel?: () => void;
  onSubmit: (values: RoadmapFormValues) => void;
}

function RoadmapGeneratorForm({
  idPrefix,
  initialRole,
  initialCurrentLevel,
  initialTargetLevel,
  initialTimelineMonths,
  initialFocusAreas,
  suggestedSkills,
  submitting,
  submitLabel,
  alertMessage,
  onCancel,
  onSubmit,
}: RoadmapGeneratorFormProps) {
  const [role, setRole] = useState(initialRole);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [currentLevel, setCurrentLevel] = useState<Level | null>(initialCurrentLevel);
  const [targetLevel, setTargetLevel] = useState<Level | null>(initialTargetLevel);
  const [timelineMonths, setTimelineMonths] = useState(initialTimelineMonths);
  const [focusAreas, setFocusAreas] = useState<string[]>(initialFocusAreas);
  const [customSkill, setCustomSkill] = useState("");
  const [chipHint, setChipHint] = useState<string | null>(null);

  const atCap = focusAreas.length >= ROADMAP_LIMITS.MAX_FOCUS_AREAS;

  function toggleFocus(skill: string) {
    const key = skill.toLowerCase();
    if (focusAreas.some((area) => area.toLowerCase() === key)) {
      setFocusAreas(focusAreas.filter((area) => area.toLowerCase() !== key));
      setChipHint(null);
      return;
    }
    if (atCap) {
      setChipHint(`Focus on at most ${ROADMAP_LIMITS.MAX_FOCUS_AREAS} skills.`);
      return;
    }
    setFocusAreas([...focusAreas, skill]);
    setChipHint(null);
  }

  function addCustomSkill() {
    const trimmed = customSkill.trim();
    if (!trimmed || atCap) {
      if (atCap) setChipHint(`Focus on at most ${ROADMAP_LIMITS.MAX_FOCUS_AREAS} skills.`);
      return;
    }
    const key = trimmed.toLowerCase();
    if (focusAreas.some((area) => area.toLowerCase() === key)) {
      setChipHint("That skill is already in your focus areas.");
      return;
    }
    setFocusAreas([...focusAreas, trimmed]);
    setCustomSkill("");
    setChipHint(null);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedRole = role.trim();
    if (trimmedRole.length < ROADMAP_LIMITS.MIN_TARGET_ROLE_LENGTH) {
      setRoleError(
        `Target role is required — at least ${ROADMAP_LIMITS.MIN_TARGET_ROLE_LENGTH} characters.`
      );
      return;
    }
    setRoleError(null);
    onSubmit({
      targetRole: trimmedRole,
      currentLevel,
      targetLevel,
      timelineMonths,
      focusAreas,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {alertMessage ? (
        <Alert className="border-amber-400/30 bg-amber-500/[0.06] text-amber-200">
          <AlertTriangle aria-hidden="true" className="size-4" />
          <AlertDescription className="text-xs leading-relaxed text-amber-200">
            {alertMessage}
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Target role */}
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-role`} className="text-xs text-slate-300">
          Target role
        </Label>
        <Input
          id={`${idPrefix}-role`}
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            if (roleError) setRoleError(null);
          }}
          placeholder="e.g. Senior Frontend Engineer"
          maxLength={ROADMAP_LIMITS.MAX_TARGET_ROLE_LENGTH}
          aria-invalid={roleError ? true : undefined}
          className="border-white/10 bg-white/[0.03] text-sm text-slate-100 placeholder:text-slate-600"
        />
        {roleError ? <p className="text-xs text-rose-300">{roleError}</p> : null}
      </div>

      {/* Levels */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-current-level`} className="text-xs text-slate-300">
            Current level
          </Label>
          <Select
            value={currentLevel ?? NONE_LEVEL}
            onValueChange={(value) =>
              setCurrentLevel(value === NONE_LEVEL ? null : (value as Level))
            }
          >
            <SelectTrigger
              id={`${idPrefix}-current-level`}
              className="w-full border-white/10 bg-white/[0.03] text-sm text-slate-200"
            >
              <SelectValue placeholder="Not set" />
            </SelectTrigger>
            <SelectContent className="border-white/10 bg-[#0a0f1f] text-slate-200">
              <SelectItem value={NONE_LEVEL} className="text-xs text-slate-500">
                Not set
              </SelectItem>
              {LEVELS.map((level) => (
                <SelectItem key={level} value={level} className="text-sm">
                  {levelLabel(level)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-target-level`} className="text-xs text-slate-300">
            Target level
          </Label>
          <Select
            value={targetLevel ?? NONE_LEVEL}
            onValueChange={(value) =>
              setTargetLevel(value === NONE_LEVEL ? null : (value as Level))
            }
          >
            <SelectTrigger
              id={`${idPrefix}-target-level`}
              className="w-full border-white/10 bg-white/[0.03] text-sm text-slate-200"
            >
              <SelectValue placeholder="Not set" />
            </SelectTrigger>
            <SelectContent className="border-white/10 bg-[#0a0f1f] text-slate-200">
              <SelectItem value={NONE_LEVEL} className="text-xs text-slate-500">
                Not set
              </SelectItem>
              {LEVELS.map((level) => (
                <SelectItem key={level} value={level} className="text-sm">
                  {levelLabel(level)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Timeline */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label htmlFor={`${idPrefix}-timeline`} className="text-xs text-slate-300">
            Timeline
          </Label>
          <span className="text-xs tabular-nums text-slate-200">{timelineMonths} months</span>
        </div>
        <Slider
          id={`${idPrefix}-timeline`}
          aria-label="Plan timeline in months"
          value={[timelineMonths]}
          min={ROADMAP_LIMITS.MIN_TIMELINE_MONTHS}
          max={ROADMAP_LIMITS.MAX_TIMELINE_MONTHS}
          step={1}
          onValueChange={(values) =>
            setTimelineMonths(values[0] ?? ROADMAP_LIMITS.MIN_TIMELINE_MONTHS)
          }
          className="w-full"
        />
        <p className="text-[11px] text-slate-500">
          How long you have to close the gap — {ROADMAP_LIMITS.MIN_TIMELINE_MONTHS} to{" "}
          {ROADMAP_LIMITS.MAX_TIMELINE_MONTHS} months.
        </p>
      </div>

      {/* Focus areas */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label htmlFor={`${idPrefix}-skill`} className="text-xs text-slate-300">
            Focus areas
          </Label>
          <span className="text-[11px] tabular-nums text-slate-500">
            {focusAreas.length}/{ROADMAP_LIMITS.MAX_FOCUS_AREAS}
          </span>
        </div>
        <p className="text-[11px] text-slate-500">
          Optional — leave empty and the planner will reuse the skill gaps from your match
          reports.
        </p>

        {suggestedSkills.length > 0 ? (
          <div className="space-y-2">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">
              Suggested from your match reports
            </p>
            <div className="flex flex-wrap gap-2">
              {suggestedSkills.map((skill) => {
                const active = focusAreas.some(
                  (area) => area.toLowerCase() === skill.toLowerCase()
                );
                return (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => toggleFocus(skill)}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors",
                      active
                        ? "border-violet-400/40 bg-violet-500/15 text-violet-200"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-violet-400/30 hover:text-slate-200"
                    )}
                  >
                    {active ? (
                      <Check aria-hidden="true" className="size-3" />
                    ) : (
                      <Plus aria-hidden="true" className="size-3" />
                    )}
                    {skill}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {focusAreas.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {focusAreas.map((area) => (
              <span
                key={area}
                className="inline-flex items-center gap-1 rounded-full border border-violet-400/30 bg-violet-500/10 py-1 pl-2.5 pr-1 text-xs text-violet-200"
              >
                {area}
                <button
                  type="button"
                  onClick={() => toggleFocus(area)}
                  aria-label={`Remove ${area} from focus areas`}
                  className="rounded-full p-0.5 transition-colors hover:bg-white/10"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="flex gap-2">
          <Input
            id={`${idPrefix}-skill`}
            value={customSkill}
            onChange={(e) => {
              setCustomSkill(e.target.value);
              if (chipHint) setChipHint(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustomSkill();
              }
            }}
            placeholder="Add a skill to focus on, e.g. System design"
            maxLength={ROADMAP_LIMITS.MAX_FOCUS_AREA_LENGTH}
            disabled={atCap}
            className="border-white/10 bg-white/[0.03] text-sm text-slate-100 placeholder:text-slate-600"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addCustomSkill}
            disabled={atCap || customSkill.trim().length === 0}
            className="shrink-0 gap-1 border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/[0.06]"
          >
            <Plus aria-hidden="true" className="size-3.5" />
            Add
          </Button>
        </div>
        {chipHint ? <p className="text-[11px] text-amber-300">{chipHint}</p> : null}
      </div>

      {/* Actions */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={submitting}
            className="border-white/10 bg-transparent text-slate-300 hover:bg-white/[0.06]"
          >
            Cancel
          </Button>
        ) : null}
        <Button
          type="submit"
          disabled={submitting}
          className="gap-2 bg-violet-500/90 text-slate-950 hover:bg-violet-400"
        >
          {submitting ? (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Sparkles aria-hidden="true" className="size-4" />
          )}
          {submitting ? "Planning…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

export function CareerRoadmapView() {
  const { toast } = useToast();

  const [roadmap, setRoadmap] = useState<RoadmapDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Generator prefill (profile) + suggested focus areas (match reports).
  const [prefillRole, setPrefillRole] = useState("");
  const [prefillCurrentLevel, setPrefillCurrentLevel] = useState<Level | null>(null);
  const [prefillTargetLevel, setPrefillTargetLevel] = useState<Level | null>(null);
  const [prefillReady, setPrefillReady] = useState(false);
  const [suggestedSkills, setSuggestedSkills] = useState<string[]>([]);
  const [lastFocusAreas, setLastFocusAreas] = useState<string[]>([]);

  const [regenOpen, setRegenOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [generatorAlert, setGeneratorAlert] = useState<string | null>(null);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);

  const loadRoadmap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<RoadmapBundleDto>({
        url: "/api/career/roadmap",
        method: "GET",
      });
      setRoadmap(data.roadmap);
    } catch (err) {
      setRoadmap(null);
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not load your career roadmap. Try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoadmap();
  }, [loadRoadmap]);

  // Profile + match-report prefill. Failures here are non-fatal: the form
  // simply starts empty without suggested skills.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [profileResult, matchResult] = await Promise.allSettled([
        apiRequest<ProfileBundleDto>({ url: "/api/profiles/me", method: "GET" }),
        apiRequest<MatchListDto>({ url: "/api/matches", method: "GET" }),
      ]);
      if (cancelled) return;
      if (profileResult.status === "fulfilled") {
        const profile = profileResult.value.profile;
        setPrefillRole(profile?.targetRole ?? "");
        setPrefillCurrentLevel(toLevel(profile?.currentLevel));
        setPrefillTargetLevel(toLevel(profile?.targetLevel));
      }
      if (matchResult.status === "fulfilled") {
        setSuggestedSkills(extractSuggestedSkills(matchResult.value));
      }
      setPrefillReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleGenerate = useCallback(
    async (values: RoadmapFormValues, closeOnSuccess: boolean) => {
      setSubmitting(true);
      setGeneratorAlert(null);
      try {
        const run = await apiRequest<RoadmapRunDto>({
          url: "/api/career/roadmap",
          method: "POST",
          data: {
            targetRole: values.targetRole,
            currentLevel: values.currentLevel ?? undefined,
            targetLevel: values.targetLevel ?? undefined,
            timelineMonths: values.timelineMonths,
            focusAreas: values.focusAreas,
          },
        });
        setRoadmap(run.roadmap);
        setLastFocusAreas(run.focusAreas);
        toast({
          title: "Roadmap generated",
          description: `${run.roadmap.stats.totalTasks} tasks across ${run.roadmap.milestones.length} milestones.`,
        });
        if (closeOnSuccess) setRegenOpen(false);
      } catch (err) {
        const message =
          err instanceof ApiClientError
            ? err.message
            : "Roadmap generation failed. Try again.";
        toast({
          title: "Roadmap generation failed",
          description: message,
          variant: "destructive",
        });
        if (err instanceof ApiClientError && (err.status === 502 || /UPSTREAM/i.test(err.code))) {
          setGeneratorAlert("The planning engine is unreachable — try again shortly.");
        }
      } finally {
        setSubmitting(false);
      }
    },
    [toast]
  );

  // Optimistic status cycling: PENDING → IN_PROGRESS → COMPLETED → PENDING.
  const handleToggleTask = useCallback(
    async (task: RoadmapTaskDto) => {
      const snapshot = roadmap;
      if (!snapshot) return;
      const next = nextStatus(task.status);
      const updatedTasks = snapshot.tasks.map((t) =>
        t.id === task.id ? { ...t, status: next } : t
      );
      setRoadmap({
        ...snapshot,
        tasks: updatedTasks,
        stats: recomputeStats(updatedTasks, snapshot.stats),
      });
      setPendingTaskId(task.id);
      try {
        const result = await apiRequest<TaskUpdateDto>({
          url: `/api/career/tasks/${task.id}`,
          method: "PATCH",
          data: { status: next },
        });
        setRoadmap((prev) =>
          prev
            ? {
                ...prev,
                tasks: prev.tasks.map((t) => (t.id === result.task.id ? result.task : t)),
                stats: result.stats,
              }
            : prev
        );
      } catch (err) {
        setRoadmap(snapshot);
        toast({
          title: "Could not update the task",
          description:
            err instanceof ApiClientError ? err.message : "Please try again in a moment.",
          variant: "destructive",
        });
      } finally {
        setPendingTaskId(null);
      }
    },
    [roadmap, toast]
  );

  // ---------------------------------------------------------------------------
  // Loading state
  // ---------------------------------------------------------------------------

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-52 rounded-xl" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Error state
  // ---------------------------------------------------------------------------

  if (error && !roadmap) {
    return (
      <div className="space-y-6">
        <SectionHeading
          eyebrow="Career Coach · Phase 7"
          title="Career Roadmap"
          description="A time-phased learning plan built around your target role."
        />
        <Alert variant="destructive" className="border-rose-400/30 bg-rose-500/[0.06]">
          <AlertTriangle aria-hidden="true" className="size-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadRoadmap()}>
              <RefreshCw aria-hidden="true" className="size-3.5" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // State A — no roadmap yet: the generator
  // ---------------------------------------------------------------------------

  if (!roadmap) {
    return (
      <div className="space-y-6">
        <SectionHeading
          eyebrow="Career Coach · Phase 7"
          title="Career Roadmap"
          description="Tell the coach where you are headed and get a time-phased plan of milestones, tasks and curated resources."
        />
        <section aria-label="Roadmap generator">
          {prefillReady ? (
            <GlassCard accent="violet" className="p-6">
              <div className="mb-5 flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/10">
                  <Route aria-hidden="true" className="size-5 text-violet-300" />
                </span>
                <SectionHeading
                  className="mb-0"
                  eyebrow="AI planner"
                  title="Design your path"
                  description="Target role, level gap and skill focus are enough — the planner returns milestones with tasks, effort estimates and resources."
                />
              </div>
              <RoadmapGeneratorForm
                idPrefix="roadmap"
                initialRole={prefillRole}
                initialCurrentLevel={prefillCurrentLevel}
                initialTargetLevel={prefillTargetLevel}
                initialTimelineMonths={6}
                initialFocusAreas={[]}
                suggestedSkills={suggestedSkills}
                submitting={submitting}
                submitLabel="Generate roadmap"
                alertMessage={generatorAlert}
                onSubmit={(values) => void handleGenerate(values, false)}
              />
            </GlassCard>
          ) : (
            <Skeleton className="h-96 rounded-xl" />
          )}
        </section>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // State B — roadmap exists
  // ---------------------------------------------------------------------------

  const stats = roadmap.stats;
  const isFallbackEngine = (roadmap.engine ?? "").toLowerCase().startsWith("heuristic");
  const hasLevelPath = Boolean(roadmap.currentLevel && roadmap.targetLevel);

  return (
    <div className="space-y-6">
      {/* Header card */}
      <GlassCard accent="violet" className="p-6">
        <SectionHeading
          className="mb-4"
          eyebrow="Career Coach"
          title={roadmap.targetRole}
          description={roadmap.summary ?? "Your time-phased learning plan."}
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setGeneratorAlert(null);
                setRegenOpen(true);
              }}
              className="gap-1.5"
            >
              <RefreshCw aria-hidden="true" className="size-3.5" />
              Regenerate
            </Button>
          }
        />

        {/* Level path + provenance + generated date */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {hasLevelPath ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300">
                {levelLabel(roadmap.currentLevel as string)}
              </span>
              <ArrowRight aria-hidden="true" className="size-3.5 text-violet-300/80" />
              <span className="rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-200">
                {levelLabel(roadmap.targetLevel as string)}
              </span>
            </span>
          ) : null}
          {isFallbackEngine ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-400"
              title="Generated by the built-in development planner, not the production engine"
            >
              <Info aria-hidden="true" className="size-3.5" />
              Development fallback · {roadmap.engine}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <CalendarDays aria-hidden="true" className="size-3.5" />
            Generated {fmtDate(roadmap.generatedAt)}
          </span>
        </div>

        {/* KPI strip */}
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard
            icon={Target}
            label="Progress"
            value={`${stats.progressPercent}%`}
            bar={stats.progressPercent}
            sub="Share of tasks completed"
          />
          <KpiCard
            icon={CheckCircle2}
            label="Completed"
            value={`${stats.completed}/${stats.totalTasks}`}
            sub={`${stats.inProgress} in progress`}
          />
          <KpiCard
            icon={Clock}
            label="Total effort"
            value={`~${Math.round(stats.totalEffortHours)}`}
            unit="h"
            sub={`${Math.round(stats.completedEffortHours)}h invested`}
          />
          <KpiCard
            icon={CalendarDays}
            label="Timeline"
            value={roadmap.timelineMonths ? String(roadmap.timelineMonths) : "—"}
            unit={roadmap.timelineMonths ? "months" : undefined}
            sub="Plan horizon"
          />
        </div>
      </GlassCard>

      {/* Milestones timeline */}
      <section aria-label="Milestones timeline" className="space-y-4">
        <SectionHeading
          eyebrow="Learning plan"
          title="Milestones & tasks"
          description="Work through the milestones in order — toggle a task to cycle it from pending to complete."
        />
        {roadmap.milestones.length === 0 ? (
          <GlassCard accent="violet" className="p-8 text-center">
            <p className="text-sm text-slate-400">
              This roadmap has no milestones yet — regenerate it to plan again.
            </p>
          </GlassCard>
        ) : (
          <ol className="space-y-4">
            {roadmap.milestones.map((milestone, index) => {
              const Icon = milestoneIcon(index, roadmap.milestones.length);
              const tasks = roadmap.tasks.filter(
                (t) => t.milestoneId === milestone.id
              );
              return (
                <li key={milestone.id}>
                  <GlassCard accent="violet" className="p-5 md:p-6">
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/10 text-sm font-semibold tabular-nums text-violet-200"
                      >
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold tracking-tight text-slate-100 md:text-base">
                          {milestone.title}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1.5">
                            <Icon aria-hidden="true" className="size-3.5 text-violet-300/80" />
                            {monthRange(milestone.monthStart, milestone.monthEnd)}
                          </span>
                          {milestone.effortHours > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <Clock aria-hidden="true" className="size-3" />~
                              {Math.round(milestone.effortHours)}h
                            </span>
                          ) : null}
                          <span>
                            {tasks.length} task{tasks.length === 1 ? "" : "s"}
                          </span>
                        </div>
                        <p className="mt-2 text-xs text-slate-400">{milestone.focus}</p>
                        <p className="mt-1 text-xs italic text-slate-500">
                          Goal: {milestone.goal}
                        </p>
                      </div>
                    </div>

                    {tasks.length > 0 ? (
                      <ul className="mt-4 divide-y divide-white/[0.06] border-t border-white/[0.06]">
                        {tasks.map((task) => {
                          const statusKey = (task.status as string) in STATUS_VISUAL
                            ? (task.status as string)
                            : "PENDING";
                          const visual = STATUS_VISUAL[statusKey];
                          const StatusIcon = visual.icon;
                          const isCompleted = statusKey === "COMPLETED";
                          const next = nextStatus(task.status);
                          const categoryKey =
                            typeof task.category === "string" ? task.category : "";
                          const categoryStyle =
                            CATEGORY_STYLE[categoryKey] ??
                            "border-white/10 bg-white/[0.04] text-slate-300";
                          const priorityKey =
                            typeof task.priority === "string" ? task.priority : "MEDIUM";
                          const resources = resourcesForTask(task, roadmap.resources);
                          return (
                            <li key={task.id} className="flex gap-3 py-3.5">
                              <button
                                type="button"
                                onClick={() => void handleToggleTask(task)}
                                disabled={pendingTaskId === task.id}
                                aria-label={`Mark "${task.title}" ${NEXT_STATUS_LABEL[task.status] ?? next.toLowerCase()}`}
                                className={cn(
                                  "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-violet-400/50",
                                  visual.button
                                )}
                              >
                                {pendingTaskId === task.id ? (
                                  <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                                ) : (
                                  <StatusIcon aria-hidden="true" className="size-3.5" />
                                )}
                              </button>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <p
                                    className={cn(
                                      "text-sm font-medium",
                                      isCompleted
                                        ? "text-slate-500 line-through"
                                        : "text-slate-200"
                                    )}
                                  >
                                    {task.title}
                                  </p>
                                  {categoryKey ? (
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[10px] uppercase tracking-wider",
                                        categoryStyle
                                      )}
                                    >
                                      {categoryKey}
                                    </Badge>
                                  ) : null}
                                  <span
                                    className={cn(
                                      "text-[10px] font-semibold uppercase tracking-wider",
                                      PRIORITY_STYLE[priorityKey] ?? "text-slate-400"
                                    )}
                                  >
                                    {priorityKey}
                                  </span>
                                  {typeof task.effortHours === "number" &&
                                  task.effortHours > 0 ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                      <Clock aria-hidden="true" className="size-3" />~
                                      {Math.round(task.effortHours)}h
                                    </span>
                                  ) : null}
                                  {task.dueDate ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                      <CalendarDays aria-hidden="true" className="size-3" />
                                      {fmtDate(task.dueDate)}
                                    </span>
                                  ) : null}
                                </div>

                                {task.description ? (
                                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                                    {task.description}
                                  </p>
                                ) : null}

                                {resources.length > 0 ? (
                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    {resources.map((resource) => {
                                      const typeLabel =
                                        typeof resource.type === "string" && resource.type
                                          ? resource.type.toUpperCase()
                                          : null;
                                      const link = resource.url;
                                      return link ? (
                                        <a
                                          key={resource.id}
                                          href={link}
                                          target="_blank"
                                          rel="noreferrer"
                                          aria-label={`${resource.title} — opens in a new tab`}
                                          className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-slate-400 transition-colors hover:border-white/20 hover:text-slate-200"
                                        >
                                          <ExternalLink
                                            aria-hidden="true"
                                            className="size-3 shrink-0"
                                          />
                                          {typeLabel ? (
                                            <span className="text-[9px] uppercase tracking-wider text-slate-600">
                                              {typeLabel}
                                            </span>
                                          ) : null}
                                          <span className="max-w-[220px] truncate">
                                            {resource.title}
                                          </span>
                                        </a>
                                      ) : (
                                        <span
                                          key={resource.id}
                                          className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-slate-500"
                                        >
                                          {typeLabel ? (
                                            <span className="text-[9px] uppercase tracking-wider text-slate-600">
                                              {typeLabel}
                                            </span>
                                          ) : null}
                                          <span className="max-w-[220px] truncate">
                                            {resource.title}
                                          </span>
                                        </span>
                                      );
                                    })}
                                  </div>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-4 border-t border-white/[0.06] pt-4 text-xs text-slate-500">
                        No tasks mapped to this milestone.
                      </p>
                    )}
                  </GlassCard>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Bottom strip */}
      <GlassCard className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <StatusDot color="bg-emerald-400" label="Completed" count={stats.completed} />
          <StatusDot color="bg-violet-400" label="In progress" count={stats.inProgress} />
          <StatusDot color="bg-slate-500" label="Pending" count={stats.pending} />
          <span className="text-xs text-slate-500">
            {Math.round(stats.completedEffortHours)}h of ~{Math.round(stats.totalEffortHours)}h
            invested
          </span>
        </div>
        <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <Sparkles aria-hidden="true" className="size-3.5 text-violet-300/80" />
          Run a mock interview to practice this milestone
        </p>
      </GlassCard>

      {/* Regenerate dialog */}
      <Dialog open={regenOpen} onOpenChange={setRegenOpen}>
        <DialogContent className="custom-scrollbar max-h-[85vh] overflow-y-auto border-white/10 bg-[#0a0f1f] text-slate-200 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-slate-100">Regenerate roadmap</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed text-slate-400">
              This replaces your current plan and task progress with a fresh one. Adjust the
              inputs below and regenerate.
            </DialogDescription>
          </DialogHeader>
          <RoadmapGeneratorForm
            idPrefix="regen"
            initialRole={roadmap.targetRole}
            initialCurrentLevel={toLevel(roadmap.currentLevel)}
            initialTargetLevel={toLevel(roadmap.targetLevel)}
            initialTimelineMonths={roadmap.timelineMonths ?? 6}
            initialFocusAreas={lastFocusAreas}
            suggestedSkills={suggestedSkills}
            submitting={submitting}
            submitLabel="Regenerate roadmap"
            alertMessage={generatorAlert}
            onCancel={() => setRegenOpen(false)}
            onSubmit={(values) => void handleGenerate(values, true)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
