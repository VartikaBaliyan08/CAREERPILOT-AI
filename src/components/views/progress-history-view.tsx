"use client";

// ============================================================================
// CareerPilot AI — Performance Dashboard & History (Phase 7, ACTIVE)
// ============================================================================
// REAL view backed by the progress endpoint:
//   GET /api/progress/overview → PerformanceOverviewDto
//
// Composes the ProgressHistory snapshot series (interview scores, resume ATS,
// speech clarity, completed tasks) into:
//   - a KPI strip (latest value + delta vs previous + best, score-toned bar),
//   - per-metric trend charts (Recharts lines, oldest → newest),
//   - per-module stats (interviews, evaluations, speech, roadmap, resumes),
//   - a recent-activity feed with metric-colored dots,
//   - the roadmap milestone summary (target role, progress, recent tasks).
//
// Read-only: snapshots are recorded automatically by the flows that produce
// the underlying events — this view never writes.
// ============================================================================

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSearch,
  Info,
  MessagesSquare,
  Minus,
  RefreshCw,
  Route,
  Target,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { format } from "date-fns";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiClientError, apiRequest } from "@/lib/http";
import {
  METRIC_LABELS,
  PROGRESS_OVERVIEW_LIMITS,
  type ActivityEventDto,
  type MetricSeriesDto,
  type ModuleStatDto,
  type PerformanceOverviewDto,
  type RoadmapMilestoneSummaryDto,
} from "@/lib/services/progress";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { GlassCard } from "@/components/shared/glass-card";
import { SectionHeading } from "@/components/shared/section-heading";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

// ---------------------------------------------------------------------------
// Score tone helpers (mirrors the room's ScoreBar thresholds)
// ---------------------------------------------------------------------------

type ScoreTone = "good" | "ok" | "warn" | "bad";

function scoreTone(value: number): ScoreTone {
  if (value >= 80) return "good";
  if (value >= 65) return "ok";
  if (value >= 50) return "warn";
  return "bad";
}

const TONE_BAR: Record<ScoreTone, string> = {
  good: "bg-emerald-400/80",
  ok: "bg-violet-400/80",
  warn: "bg-amber-400/80",
  bad: "bg-rose-400/80",
};

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function fmtDate(value: string, pattern: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : format(date, pattern);
}

/** Score metrics round to integers; count metrics render as-is. */
function fmtMetricValue(value: number, unit: MetricSeriesDto["unit"]): string {
  return unit === "score" ? String(Math.round(value)) : String(value);
}

/** Signed delta label — "+3.5" / "−2". */
function fmtDelta(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  if (rounded > 0) return `+${rounded}`;
  if (rounded < 0) return `−${Math.abs(rounded)}`;
  return "0";
}

/** Short human detail line extracted from a snapshot context blob. */
function contextDetail(context: Record<string, unknown> | null): string | null {
  if (!context) return null;
  const parts: string[] = [];
  if (typeof context.role === "string" && context.role) parts.push(context.role);
  if (typeof context.fileName === "string" && context.fileName) {
    parts.push(`"${context.fileName}"`);
  }
  if (typeof context.category === "string" && context.category) {
    parts.push(String(context.category).toLowerCase());
  }
  if (typeof context.skillCount === "number" && context.skillCount > 0) {
    parts.push(`${context.skillCount} skills`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

// ---------------------------------------------------------------------------
// Visual maps
// ---------------------------------------------------------------------------

/** Per-metric chart strokes — one palette color per metric. */
const METRIC_STROKES: Record<string, string> = {
  AVG_INTERVIEW_SCORE: "#a78bfa",
  RESUME_ATS: "#22d3ee",
  SPEECH_CLARITY: "#34d399",
  TASKS_COMPLETED: "#fbbf24",
};

const FALLBACK_STROKE = "#e879f9";

/** Activity-feed dot colors, keyed by metric. */
const ACTIVITY_DOTS: Record<string, string> = {
  AVG_INTERVIEW_SCORE: "bg-violet-400",
  RESUME_ATS: "bg-cyan-400",
  SPEECH_CLARITY: "bg-emerald-400",
  TASKS_COMPLETED: "bg-amber-400",
};

const MODULE_VISUALS: Record<ModuleStatDto["key"], { icon: LucideIcon; text: string }> = {
  interviews: { icon: MessagesSquare, text: "text-violet-300/80" },
  evaluations: { icon: ClipboardCheck, text: "text-cyan-300/80" },
  speech: { icon: AudioLines, text: "text-emerald-300/80" },
  roadmap: { icon: Route, text: "text-amber-300/80" },
  resumes: { icon: FileSearch, text: "text-fuchsia-300/80" },
};

const CATEGORY_STYLE: Record<string, string> = {
  SKILL: "border-violet-400/25 bg-violet-500/10 text-violet-200",
  PROJECT: "border-blue-400/25 bg-blue-500/10 text-blue-200",
  CERTIFICATION: "border-amber-400/25 bg-amber-500/10 text-amber-200",
  PRACTICE: "border-cyan-400/25 bg-cyan-500/10 text-cyan-200",
  PORTFOLIO: "border-fuchsia-400/25 bg-fuchsia-500/10 text-fuchsia-200",
};

const DEFAULT_CATEGORY_STYLE = "border-white/10 bg-white/[0.04] text-slate-300";

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

function ScoreBar({ value, className }: { value: number; className?: string }) {
  const tone = scoreTone(value);
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]", className)}>
      <div
        className={cn("h-full rounded-full transition-[width] duration-700", TONE_BAR[tone])}
        style={{ width: `${Math.min(100, Math.max(2, value))}%` }}
      />
    </div>
  );
}

/** Roadmap progress bar — violet, matching the career coach module. */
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

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
      <span
        aria-hidden="true"
        className="inline-block size-2 rounded-full"
        style={{ backgroundColor: color }}
      />
      {label}
    </span>
  );
}

function DeltaLine({ delta }: { delta: number }) {
  const Icon = delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
  const tone = delta > 0 ? "text-emerald-300" : delta < 0 ? "text-rose-300" : "text-slate-400";
  return (
    <p className={cn("mt-1.5 flex items-center gap-1 text-[11px] tabular-nums", tone)}>
      <Icon aria-hidden="true" className="size-3" />
      {fmtDelta(delta)} vs previous
    </p>
  );
}

interface MetricKpiCardProps {
  metric: MetricSeriesDto;
}

function MetricKpiCard({ metric }: MetricKpiCardProps) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <p className="text-[10px] uppercase tracking-wider text-slate-500">{metric.label}</p>
      <p className="mt-2">
        <span
          className={cn(
            "text-xl font-semibold tabular-nums",
            metric.latest !== null ? "text-slate-100" : "text-slate-600"
          )}
        >
          {metric.latest !== null ? fmtMetricValue(metric.latest, metric.unit) : "—"}
        </span>
      </p>
      {metric.delta !== null ? (
        <DeltaLine delta={metric.delta} />
      ) : (
        <p className="mt-1.5 text-[11px] text-slate-600">First snapshot pending</p>
      )}
      {metric.best !== null ? (
        <p className="mt-1.5 text-[11px] text-slate-500">
          best:{" "}
          <span className="tabular-nums text-slate-400">
            {fmtMetricValue(metric.best, metric.unit)}
          </span>
        </p>
      ) : null}
      {metric.unit === "score" && metric.latest !== null ? (
        <ScoreBar value={metric.latest} className="mt-2" />
      ) : null}
    </div>
  );
}

interface ModuleStatCardProps {
  stat: ModuleStatDto;
}

function ModuleStatCard({ stat }: ModuleStatCardProps) {
  const visual = MODULE_VISUALS[stat.key];
  const Icon = visual.icon;
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-slate-500">
        <Icon aria-hidden="true" className={cn("size-3.5", visual.text)} />
        {stat.label}
      </div>
      <p className="mt-2">
        <span className="text-xl font-semibold tabular-nums text-slate-100">{stat.value}</span>
      </p>
      {stat.detail ? <p className="mt-1.5 text-[11px] text-slate-500">{stat.detail}</p> : null}
      {typeof stat.bar === "number" ? <ScoreBar value={stat.bar} className="mt-2" /> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Trend charts
// ---------------------------------------------------------------------------

interface TrendRow {
  label: string;
  value: number;
  valueLabel: string;
  detail: string | null;
}

function TrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { payload?: TrendRow; color?: string }[];
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0a0f1f]/95 px-3 py-2 text-xs shadow-xl">
      <p className="font-medium text-slate-200">{label ?? row.label}</p>
      <p className="mt-1 flex items-center gap-2 text-slate-400">
        <span
          aria-hidden="true"
          className="inline-block size-2 rounded-full"
          style={{ backgroundColor: payload[0]?.color }}
        />
        <span>Value</span>
        <span className="tabular-nums text-slate-200">{row.valueLabel}</span>
      </p>
      {row.detail ? (
        <p className="mt-1 max-w-[240px] text-[11px] leading-relaxed text-slate-500">{row.detail}</p>
      ) : null}
    </div>
  );
}

interface MetricChartProps {
  metric: MetricSeriesDto;
}

function MetricChart({ metric }: MetricChartProps) {
  const stroke = METRIC_STROKES[metric.metric] ?? FALLBACK_STROKE;
  const rows: TrendRow[] = metric.points.map((point) => ({
    label: fmtDate(point.recordedAt, "MMM d, HH:mm"),
    value: point.value,
    valueLabel: fmtMetricValue(point.value, metric.unit),
    detail: contextDetail(point.context),
  }));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LegendDot color={stroke} label={metric.label} />
        <span className="text-[11px] tabular-nums text-slate-500">
          {metric.count} snapshot{metric.count === 1 ? "" : "s"} · oldest → newest
        </span>
      </div>
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "#64748b", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "rgba(148,163,184,0.15)" }}
              minTickGap={32}
              interval="preserveStartEnd"
            />
            {metric.unit === "score" ? (
              <YAxis
                domain={[0, 100]}
                tick={{ fill: "#64748b", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
              />
            ) : (
              <YAxis
                allowDecimals={false}
                tick={{ fill: "#64748b", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
              />
            )}
            <Tooltip content={<TrendTooltip />} />
            <Line
              type="monotone"
              dataKey="value"
              name={metric.label}
              stroke={stroke}
              strokeWidth={2}
              dot={{ r: 2.5, strokeWidth: 0, fill: stroke }}
              activeDot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function MetricEmptyRow({ metric }: { metric: MetricSeriesDto }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
      <Info aria-hidden="true" className="size-3.5 shrink-0 text-slate-500" />
      <p className="text-xs text-slate-500">No data yet — {metric.description}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Activity feed
// ---------------------------------------------------------------------------

function ActivityItem({ event }: { event: ActivityEventDto }) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className={cn(
          "mt-1.5 size-2 shrink-0 rounded-full",
          ACTIVITY_DOTS[event.metric] ?? "bg-slate-500"
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug text-slate-300">{event.label}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
          <span className="text-slate-600">{METRIC_LABELS[event.metric] ?? event.metric}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{fmtDate(event.recordedAt, "MMM d, HH:mm")}</span>
        </p>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Roadmap milestones
// ---------------------------------------------------------------------------

function MilestoneBody({ milestones }: { milestones: RoadmapMilestoneSummaryDto }) {
  if (!milestones.hasRoadmap) {
    return (
      <div className="flex items-start gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-3">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-slate-500" />
        <p className="text-xs leading-relaxed text-slate-500">
          Generate a career roadmap to start tracking milestones.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {milestones.targetRole ? (
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-slate-300">
          <Target aria-hidden="true" className="size-4 shrink-0 text-fuchsia-300/80" />
          <span className="text-slate-500">Target:</span>
          <span className="font-medium text-slate-100">{milestones.targetRole}</span>
        </p>
      ) : null}

      {milestones.progressPercent !== null &&
      milestones.completedCount !== null &&
      milestones.totalTasks !== null ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Progress</span>
            <span className="tabular-nums text-slate-300">
              {milestones.completedCount}/{milestones.totalTasks} tasks
            </span>
          </div>
          <ProgressBar value={milestones.progressPercent} />
        </div>
      ) : null}

      {milestones.completedTasks.length > 0 ? (
        <ul className="space-y-3 border-t border-white/[0.06] pt-3.5">
          {milestones.completedTasks.map((task) => {
            const categoryKey = task.category ?? "";
            const categoryStyle = CATEGORY_STYLE[categoryKey] ?? DEFAULT_CATEGORY_STYLE;
            return (
              <li key={task.id} className="flex items-start gap-2.5">
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-300" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-snug text-slate-200">{task.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    {categoryKey ? (
                      <Badge
                        variant="outline"
                        className={cn("text-[10px] uppercase tracking-wider", categoryStyle)}
                      >
                        {categoryKey}
                      </Badge>
                    ) : null}
                    {task.completedAt ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <Clock aria-hidden="true" className="size-3" />
                        <span className="tabular-nums">{fmtDate(task.completedAt, "MMM d, yyyy")}</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-t border-white/[0.06] pt-3.5 text-xs text-slate-500">
          No tasks completed yet — work through your roadmap milestones to see them here.
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

export function ProgressHistoryView() {
  const { toast } = useToast();

  const [overview, setOverview] = useState<PerformanceOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(
    async (manual = false) => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiRequest<PerformanceOverviewDto>({
          url: "/api/progress/overview",
          method: "GET",
        });
        setOverview(data);
      } catch (err) {
        const message =
          err instanceof ApiClientError
            ? err.message
            : "Could not load your performance overview. Try again.";
        if (manual) {
          // Keep the previous data on screen; the toast reports the failure.
          toast({
            title: "Refresh failed",
            description: message,
            variant: "destructive",
          });
        } else {
          setOverview(null);
          setError(message);
        }
      } finally {
        setLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // ---------------------------------------------------------------------------
  // Loading state
  // ---------------------------------------------------------------------------

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-full" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-xl" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
        <Skeleton className="h-16 rounded-xl" />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Error state
  // ---------------------------------------------------------------------------

  if (error || !overview) {
    return (
      <div className="space-y-6">
        <SectionHeading
          eyebrow="Performance"
          title="Progress History"
          description="Score trends, module stats and milestones — every snapshot your journey produces."
        />
        <Alert variant="destructive" className="border-rose-400/30 bg-rose-500/[0.06]">
          <AlertTriangle aria-hidden="true" className="size-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error ?? "Performance overview could not be loaded."}</span>
            <Button size="sm" variant="outline" onClick={() => void loadOverview()}>
              <RefreshCw aria-hidden="true" className="size-3.5" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Main render
  // ---------------------------------------------------------------------------

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Performance"
        title="Progress History"
        description="Score trends, module stats and milestones — every snapshot your journey produces."
        action={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void loadOverview(true)}
            disabled={loading}
            aria-label="Refresh performance overview"
            className="gap-1.5"
          >
            <RefreshCw aria-hidden="true" className={cn("size-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
        }
      />

      {/* KPI strip — one card per metric, server order */}
      <section aria-label="Metric overview">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {overview.metrics.map((metric) => (
            <MetricKpiCard key={metric.metric} metric={metric} />
          ))}
        </div>
      </section>

      {/* Trend charts */}
      <section aria-label="Trend charts">
        <GlassCard accent="blue" className="p-6">
          <div className="mb-5">
            <h3 className="text-sm font-semibold tracking-tight text-slate-100">
              Trends over time
            </h3>
            <p className="text-xs text-slate-500">
              One line per metric — up to {PROGRESS_OVERVIEW_LIMITS.MAX_POINTS_PER_METRIC}{" "}
              snapshots each, oldest → newest
            </p>
          </div>
          <div className="space-y-6">
            {overview.metrics.map((metric) =>
              metric.count > 0 ? (
                <MetricChart key={metric.metric} metric={metric} />
              ) : (
                <MetricEmptyRow key={metric.metric} metric={metric} />
              )
            )}
          </div>
        </GlassCard>
      </section>

      {/* Module stats */}
      <section aria-label="Module stats">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {overview.moduleStats.map((stat) => (
            <ModuleStatCard key={stat.key} stat={stat} />
          ))}
        </div>
      </section>

      {/* Activity + milestones */}
      <div className="grid gap-6 md:grid-cols-2">
        <section aria-label="Recent activity">
          <GlassCard accent="violet" className="h-full p-6">
            <div className="mb-4">
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                Recent activity
              </h3>
              <p className="text-xs text-slate-500">
                Last {PROGRESS_OVERVIEW_LIMITS.MAX_ACTIVITY} snapshots, newest first
              </p>
            </div>
            {overview.activity.length > 0 ? (
              <ul className="space-y-3.5">
                {overview.activity.map((event) => (
                  <ActivityItem key={event.id} event={event} />
                ))}
              </ul>
            ) : (
              <p className="text-xs leading-relaxed text-slate-500">
                No snapshots yet — complete an interview, parse a resume or finish roadmap tasks.
              </p>
            )}
          </GlassCard>
        </section>

        <section aria-label="Roadmap milestones">
          <GlassCard accent="fuchsia" className="h-full p-6">
            <div className="mb-4">
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                Roadmap milestones
              </h3>
              <p className="text-xs text-slate-500">
                Target role progress and recently completed tasks
              </p>
            </div>
            <MilestoneBody milestones={overview.milestones} />
          </GlassCard>
        </section>
      </div>

      {/* Footer strip */}
      <GlassCard className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4">
        <p className="max-w-2xl text-xs leading-relaxed text-slate-500">
          Snapshots power these charts — they are recorded automatically when you complete
          interviews, parse resumes, submit voice answers and finish roadmap tasks.
        </p>
        <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <Clock aria-hidden="true" className="size-3.5" />
          Updated {fmtDate(overview.generatedAt, "MMM d, yyyy HH:mm")}
        </p>
      </GlassCard>
    </div>
  );
}
