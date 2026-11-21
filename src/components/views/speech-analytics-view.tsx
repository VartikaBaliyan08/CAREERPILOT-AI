"use client";

// ============================================================================
// CareerPilot AI — Speech Analytics (Phase 6, ACTIVE)
// ============================================================================
// REAL view backed by the speech endpoints: cross-session delivery analytics
// for voice interviews (GET /api/speech/overview) plus per-session drill-down
// through GET /api/interviews/:id and GET /api/interviews/:id/speech.
//
// Shows aggregate KPIs (clarity, confidence, pacing, vocabulary, pace, fillers
// and pauses), per-answer trend charts with the 130–160 wpm sweet-spot band,
// the merged filler-word histogram, coach recommendations derived from the
// metrics, and a per-answer breakdown with authenticated audio replay.
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  Clock,
  Gauge,
  Loader2,
  Mic,
  RefreshCw,
  Sparkles,
  Timer,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { format } from "date-fns";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiClientError, apiRequest } from "@/lib/http";
import {
  type InterviewDetailDto,
  type InterviewSpeechReportDto,
} from "@/lib/services/interviews";
import {
  type SpeechFillerTotalDto,
  type SpeechOverviewDto,
  type SpeechTotalsDto,
} from "@/lib/services/speech";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAppStore } from "@/stores/app-store";
import { GlassCard } from "@/components/shared/glass-card";
import { SectionHeading } from "@/components/shared/section-heading";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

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

const TONE_TEXT: Record<ScoreTone, string> = {
  good: "text-emerald-300",
  ok: "text-violet-300",
  warn: "text-amber-300",
  bad: "text-rose-300",
};

const TONE_BAR: Record<ScoreTone, string> = {
  good: "bg-emerald-400/80",
  ok: "bg-violet-400/80",
  warn: "bg-amber-400/80",
  bad: "bg-rose-400/80",
};

const CHART_COLORS = {
  clarity: "#22d3ee",
  confidence: "#a78bfa",
  pacing: "#34d399",
  vocabulary: "#fbbf24",
  wpm: "#a78bfa",
  fillers: "#fb7185",
} as const;

function fmtNum(value: number | null | undefined): string {
  return typeof value === "number" ? String(Math.round(value)) : "—";
}

function fmtDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || seconds <= 0) return "—";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m}m ${s.toString().padStart(2, "0")}s` : `${s}s`;
}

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

interface KpiCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  bar?: number | null;
}

function KpiCard({ icon: Icon, label, value, unit, sub, bar }: KpiCardProps) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-slate-500">
        <Icon aria-hidden="true" className="size-3.5 text-cyan-300/80" />
        {label}
      </div>
      <p className="mt-2 flex items-baseline gap-1">
        <span className="text-xl font-semibold tabular-nums text-slate-100">{value}</span>
        {unit ? <span className="text-xs text-slate-500">{unit}</span> : null}
      </p>
      {typeof bar === "number" ? <ScoreBar value={bar} className="mt-2" /> : null}
      {sub ? <p className="mt-1.5 text-[11px] text-slate-500">{sub}</p> : null}
    </div>
  );
}

function MiniScoreCell({ label, value }: { label?: string; value: number | null }) {
  return (
    <div className={label ? "min-w-[52px]" : ""}>
      {label ? (
        <p className="text-[9px] uppercase tracking-wider text-slate-600">{label}</p>
      ) : null}
      <p
        className={cn(
          "text-xs font-semibold tabular-nums",
          typeof value === "number" ? TONE_TEXT[scoreTone(value)] : "text-slate-500"
        )}
      >
        {fmtNum(value)}
      </p>
    </div>
  );
}

interface ChartTooltipPayloadItem {
  name?: string | number;
  value?: number | string;
  color?: string;
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ChartTooltipPayloadItem[];
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0a0f1f]/95 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-medium text-slate-200">Answer {label}</p>
      <div className="space-y-0.5">
        {payload.map((item) => (
          <p key={String(item.name)} className="flex items-center gap-2 text-slate-400">
            <span
              aria-hidden="true"
              className="inline-block size-2 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            <span>{item.name}:</span>
            <span className="tabular-nums text-slate-200">
              {typeof item.value === "number" ? Math.round(item.value) : item.value}
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
      <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Coach recommendations derived from the aggregate metrics
// ---------------------------------------------------------------------------

interface CoachTip {
  tone: "good" | "info" | "warn";
  icon: LucideIcon;
  title: string;
  detail: string;
}

const TIP_STYLE = {
  good: { text: "text-emerald-300", border: "border-emerald-400/20 bg-emerald-500/[0.05]" },
  info: { text: "text-violet-300", border: "border-violet-400/20 bg-violet-500/[0.05]" },
  warn: { text: "text-amber-300", border: "border-amber-400/20 bg-amber-500/[0.05]" },
} as const;

function buildCoachTips(totals: SpeechTotalsDto, topFillers: SpeechFillerTotalDto[]): CoachTip[] {
  const tips: CoachTip[] = [];
  const answers = totals.voiceAnswerCount;
  if (answers === 0) return tips;

  const { avgWordsPerMinute: wpm, avgClarityScore: clarity, avgConfidenceScore: confidence, avgVocabularyRichness: vocab } = totals;
  const fillersPer = totals.totalFillers / answers;
  const pausesPer = totals.totalPauses / answers;
  const topFiller = topFillers[0];

  if (wpm !== null) {
    if (wpm < 120) {
      tips.push({
        tone: "warn",
        icon: Gauge,
        title: `Pace is slow — ${Math.round(wpm)} wpm`,
        detail:
          "Aim for 130–160 wpm. Rehearse with short timed answers and trim the long silences between points.",
      });
    } else if (wpm > 170) {
      tips.push({
        tone: "warn",
        icon: Gauge,
        title: `Pace is fast — ${Math.round(wpm)} wpm`,
        detail:
          "You are pushing past 170 wpm. Slow down on key points — interviewers need time to absorb technical detail.",
      });
    } else {
      tips.push({
        tone: "good",
        icon: Gauge,
        title: `Pacing is on target — ${Math.round(wpm)} wpm`,
        detail: "You sit inside the 130–160 wpm professional sweet spot. Keep it there under pressure.",
      });
    }
  }

  if (fillersPer >= 6) {
    tips.push({
      tone: "warn",
      icon: AlertTriangle,
      title: "Filler words are stacking up",
      detail: `${fillersPer.toFixed(1)} per answer${topFiller ? `, led by "${topFiller.word}" (${topFiller.count}×)` : ""}. Replace them with a deliberate one-second pause.`,
    });
  } else if (fillersPer >= 3) {
    tips.push({
      tone: "info",
      icon: Sparkles,
      title: "Watch the fillers",
      detail: `${fillersPer.toFixed(1)} filler words per answer. A short silence sounds more confident than "um".`,
    });
  } else {
    tips.push({
      tone: "good",
      icon: CheckCircle2,
      title: "Delivery is crisp",
      detail: `Only ${fillersPer.toFixed(1)} filler words per answer — noticeably clean.`,
    });
  }

  if (pausesPer > 12) {
    tips.push({
      tone: "warn",
      icon: Timer,
      title: "Frequent pauses detected",
      detail: `About ${Math.round(pausesPer)} pauses per answer. Rehearse transitions so sentences flow into each other.`,
    });
  }

  if (clarity !== null && clarity < 65) {
    tips.push({
      tone: "warn",
      icon: Activity,
      title: `Clarity averages ${Math.round(clarity)}`,
      detail:
        "Long, run-on sentences hurt clarity. Structure answers as situation → action → result, and land each point in a full stop.",
    });
  }

  if (confidence !== null && confidence < 65) {
    tips.push({
      tone: "info",
      icon: Sparkles,
      title: "Hedging weakens your authority",
      detail:
        'Words like "maybe", "probably" or "I guess" drag the confidence score down. State decisions directly.',
    });
  }

  if (vocab !== null && vocab < 60) {
    tips.push({
      tone: "info",
      icon: Sparkles,
      title: "Vocabulary is repetitive",
      detail:
        "Reusing the same words lowers richness. Vary your verbs and anchor answers with concrete numbers.",
    });
  }

  if (tips.length <= 1) {
    tips.push({
      tone: "good",
      icon: CheckCircle2,
      title: "Strong baseline across the board",
      detail: "Your delivery metrics are healthy. Keep recording sessions to extend the trend.",
    });
  }
  return tips.slice(0, 5);
}

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

export function SpeechAnalyticsView() {
  const { toast } = useToast();
  const setView = useAppStore((s) => s.setView);

  const [overview, setOverview] = useState<SpeechOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Session drill-down
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<InterviewDetailDto | null>(null);
  const [speech, setSpeech] = useState<InterviewSpeechReportDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const loadSession = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const [detailData, speechData] = await Promise.all([
        apiRequest<InterviewDetailDto>({ url: `/api/interviews/${id}`, method: "GET" }),
        apiRequest<InterviewSpeechReportDto>({ url: `/api/interviews/${id}/speech`, method: "GET" }),
      ]);
      setDetail(detailData);
      setSpeech(speechData);
    } catch (err) {
      setDetail(null);
      setSpeech(null);
      setDetailError(
        err instanceof ApiClientError ? err.message : "Could not load the session breakdown."
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<SpeechOverviewDto>({
        url: "/api/speech/overview",
        method: "GET",
      });
      setOverview(data);
      const first =
        data.sessions.find((s) => s.voiceAnswerCount > 0) ?? data.sessions[0] ?? null;
      if (first) {
        setSelectedId(first.interviewId);
        void loadSession(first.interviewId);
      } else {
        setSelectedId(null);
        setDetail(null);
        setSpeech(null);
      }
    } catch (err) {
      setOverview(null);
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not load your speech analytics. Try again."
      );
    } finally {
      setLoading(false);
    }
  }, [loadSession]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  function handleSelectSession(id: string) {
    setSelectedId(id);
    void loadSession(id);
  }

  // Chart data — chronological per-answer points across sessions.
  const trendData = useMemo(
    () =>
      (overview?.trend ?? []).map((point, index) => ({
        label: `#${index + 1}`,
        role: point.role,
        clarity: point.clarityScore,
        confidence: point.confidenceScore,
        pacing: point.pacingScore,
        vocabulary: point.vocabularyRichness,
        wpm: point.wordsPerMinute,
        fillers: point.fillerWordCount,
        recordedAt: point.recordedAt,
      })),
    [overview]
  );

  const paceDomain = useMemo<[number, number]>(() => {
    const values = trendData
      .map((d) => d.wpm)
      .filter((v): v is number => typeof v === "number");
    if (values.length === 0) return [0, 200];
    const min = Math.min(...values, 120);
    const max = Math.max(...values, 170);
    return [Math.max(0, Math.floor((min - 25) / 10) * 10), Math.ceil((max + 25) / 10) * 10];
  }, [trendData]);

  const fillerData = useMemo(
    () => trendData.filter((d) => typeof d.fillers === "number"),
    [trendData]
  );

  const engine = useMemo(
    () => overview?.trend.find((p) => p.engine)?.engine ?? null,
    [overview]
  );

  const tips = useMemo(
    () =>
      overview && overview.totals.voiceAnswerCount > 0
        ? buildCoachTips(overview.totals, overview.topFillers)
        : [],
    [overview]
  );

  // Joined per-answer rows for the selected session.
  const sessionRows = useMemo(() => {
    if (!speech) return [];
    const answers = detail?.interview.answers ?? [];
    return speech.metrics
      .filter((m) => m.answerId !== null)
      .map((metric, index) => ({
        metric,
        answer: answers.find((a) => a.id === metric.answerId) ?? null,
        index: index + 1,
      }));
  }, [speech, detail]);

  const selectedSession = overview?.sessions.find((s) => s.interviewId === selectedId) ?? null;

  // ---------------------------------------------------------------------------
  // States
  // ---------------------------------------------------------------------------

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-full" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="space-y-6">
        <SectionHeading
          eyebrow="Insights · Phase 6"
          title="Speech Analytics"
          description="How you sound across voice interviews — pace, fillers, pauses and clarity."
        />
        <Alert variant="destructive" className="border-rose-400/30 bg-rose-500/[0.06]">
          <AlertTriangle aria-hidden="true" className="size-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error ?? "Speech analytics could not be loaded."}</span>
            <Button size="sm" variant="outline" onClick={() => void loadOverview()}>
              <RefreshCw aria-hidden="true" className="size-3.5" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const totals = overview.totals;

  // Empty state — no analyzed voice answers yet.
  if (totals.voiceAnswerCount === 0) {
    return (
      <div className="space-y-6">
        <SectionHeading
          eyebrow="Insights · Phase 6"
          title="Speech Analytics"
          description="How you sound across voice interviews — pace, fillers, pauses and clarity."
        />
        <GlassCard accent="cyan" className="flex flex-col items-center justify-center gap-4 p-12 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl border border-cyan-400/25 bg-cyan-500/10">
            <AudioLines aria-hidden="true" className="size-7 text-cyan-300" />
          </span>
          <div className="max-w-md space-y-2">
            <h3 className="text-base font-semibold text-slate-100">No voice answers analyzed yet</h3>
            <p className="text-sm leading-relaxed text-slate-400">
              Start a <span className="text-slate-200">voice-mode</span> mock interview and answer
              with your microphone. Every spoken answer is automatically analyzed for words per
              minute, filler words, pauses, clarity, confidence and vocabulary richness — then your
              trends appear here.
            </p>
          </div>
          <Button
            onClick={() => setView("interview-setup")}
            className="mt-2 bg-cyan-500/90 text-slate-950 hover:bg-cyan-400"
          >
            <Mic aria-hidden="true" className="size-4" />
            Start a voice interview
          </Button>
        </GlassCard>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Main render
  // ---------------------------------------------------------------------------

  const answers = totals.voiceAnswerCount;
  const fillersPerAnswer = totals.totalFillers / answers;
  const pausesPerAnswer = totals.totalPauses / answers;
  const minutesSpoken = totals.totalSpeakSec / 60;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Insights · Phase 6"
        title="Speech Analytics"
        description="How you sound across voice interviews — pace, fillers, pauses and clarity."
        action={
          <>
            {engine ? (
              <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] uppercase tracking-wider text-slate-400 sm:inline-flex">
                {engine}
              </span>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadOverview()}
              disabled={loading}
              className="gap-1.5"
            >
              <RefreshCw aria-hidden="true" className={cn("size-3.5", loading && "animate-spin")} />
              Refresh
            </Button>
          </>
        }
      />

      {/* Summary strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Mic aria-hidden="true" className="size-3.5 text-cyan-300" />
          {answers} voice answer{answers === 1 ? "" : "s"} analyzed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <AudioLines aria-hidden="true" className="size-3.5 text-cyan-300" />
          {totals.sessionCount} session{totals.sessionCount === 1 ? "" : "s"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock aria-hidden="true" className="size-3.5 text-cyan-300" />
          {minutesSpoken >= 1 ? `${minutesSpoken.toFixed(1)} min` : `${Math.round(totals.totalSpeakSec)}s`} of
          analyzed speech
        </span>
      </div>

      {/* KPI grid */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          icon={Gauge}
          label="Speaking pace"
          value={fmtNum(totals.avgWordsPerMinute)}
          unit="wpm"
          sub="Sweet spot: 130–160"
        />
        <KpiCard
          icon={Volume2}
          label="Filler words"
          value={String(totals.totalFillers)}
          unit="total"
          sub={`${fillersPerAnswer.toFixed(1)} per answer`}
        />
        <KpiCard
          icon={Timer}
          label="Pauses"
          value={String(totals.totalPauses)}
          unit="total"
          sub={`${pausesPerAnswer.toFixed(1)} per answer`}
        />
        <KpiCard
          icon={Activity}
          label="Clarity"
          value={fmtNum(totals.avgClarityScore)}
          bar={totals.avgClarityScore}
          sub="Sentence structure + fillers"
        />
        <KpiCard
          icon={Sparkles}
          label="Confidence"
          value={fmtNum(totals.avgConfidenceScore)}
          bar={totals.avgConfidenceScore}
          sub="Hedging language penalty"
        />
        <KpiCard
          icon={AudioLines}
          label="Vocabulary"
          value={fmtNum(totals.avgVocabularyRichness)}
          bar={totals.avgVocabularyRichness}
          sub="Word-variety richness"
        />
      </div>

      {/* Trend charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard accent="cyan" className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                Delivery scores per answer
              </h3>
              <p className="text-xs text-slate-500">Clarity, confidence, pacing and vocabulary, oldest first</p>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <LegendDot color={CHART_COLORS.clarity} label="Clarity" />
              <LegendDot color={CHART_COLORS.confidence} label="Confidence" />
              <LegendDot color={CHART_COLORS.pacing} label="Pacing" />
              <LegendDot color={CHART_COLORS.vocabulary} label="Vocabulary" />
            </div>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid stroke="rgba(148,163,184,0.08)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "rgba(148,163,184,0.15)" }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<ChartTooltip />} />
                <Line
                  type="monotone"
                  dataKey="clarity"
                  name="Clarity"
                  stroke={CHART_COLORS.clarity}
                  strokeWidth={2}
                  dot={{ r: 2.5, strokeWidth: 0, fill: CHART_COLORS.clarity }}
                  activeDot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="confidence"
                  name="Confidence"
                  stroke={CHART_COLORS.confidence}
                  strokeWidth={2}
                  dot={{ r: 2.5, strokeWidth: 0, fill: CHART_COLORS.confidence }}
                  activeDot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="pacing"
                  name="Pacing"
                  stroke={CHART_COLORS.pacing}
                  strokeWidth={2}
                  dot={{ r: 2.5, strokeWidth: 0, fill: CHART_COLORS.pacing }}
                  activeDot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="vocabulary"
                  name="Vocabulary"
                  stroke={CHART_COLORS.vocabulary}
                  strokeWidth={2}
                  dot={{ r: 2.5, strokeWidth: 0, fill: CHART_COLORS.vocabulary }}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard accent="cyan" className="p-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold tracking-tight text-slate-100">Speaking pace</h3>
            <p className="text-xs text-slate-500">
              Words per minute — the shaded band marks the 130–160 professional sweet spot
            </p>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid stroke="rgba(148,163,184,0.08)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "rgba(148,163,184,0.15)" }}
                />
                <YAxis
                  domain={paceDomain}
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  unit=" wpm"
                  width={52}
                />
                <Tooltip content={<ChartTooltip />} />
                <ReferenceArea
                  y1={130}
                  y2={160}
                  fill="rgba(52,211,153,0.08)"
                  stroke="rgba(52,211,153,0.2)"
                  strokeDasharray="4 4"
                />
                <Line
                  type="monotone"
                  dataKey="wpm"
                  name="Pace"
                  stroke={CHART_COLORS.wpm}
                  strokeWidth={2}
                  dot={{ r: 3, strokeWidth: 0, fill: CHART_COLORS.wpm }}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard accent="cyan" className="p-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold tracking-tight text-slate-100">Filler words per answer</h3>
            <p className="text-xs text-slate-500">
              {totals.totalFillers} fillers across {answers} answers
            </p>
          </div>
          <div className="h-[220px] w-full">
            {fillerData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fillerData} margin={{ top: 4, right: 8, bottom: 0, left: -24 }}>
                  <CartesianGrid stroke="rgba(148,163,184,0.08)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#64748b", fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: "rgba(148,163,184,0.15)" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "#64748b", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(251,113,133,0.06)" }} />
                  <Bar
                    dataKey="fillers"
                    name="Fillers"
                    fill={CHART_COLORS.fillers}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="flex h-full items-center justify-center text-xs text-slate-500">
                No filler data recorded.
              </p>
            )}
          </div>
        </GlassCard>

        <GlassCard accent="cyan" className="p-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold tracking-tight text-slate-100">Most frequent fillers</h3>
            <p className="text-xs text-slate-500">Merged across every analyzed voice answer</p>
          </div>
          {overview.topFillers.length > 0 ? (
            <div className="space-y-2.5">
              {overview.topFillers.map((filler) => {
                const maxCount = overview.topFillers[0].count || 1;
                return (
                  <div key={filler.word} className="flex items-center gap-3">
                    <span className="w-24 shrink-0 truncate text-xs text-slate-300">"{filler.word}"</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-400/60 to-rose-400/90 transition-[width] duration-700"
                        style={{ width: `${Math.max(6, (filler.count / maxCount) * 100)}%` }}
                      />
                    </div>
                    <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-400">
                      {filler.count}×
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Zero filler words detected so far — exceptionally clean delivery.
            </p>
          )}
        </GlassCard>
      </div>

      {/* Coach recommendations */}
      {tips.length > 0 ? (
        <GlassCard accent="violet" className="p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
              <Sparkles aria-hidden="true" className="size-4 text-violet-300" />
            </span>
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">Delivery coach</h3>
              <p className="text-xs text-slate-500">Recommendations derived from your metrics</p>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {tips.map((tip) => {
              const style = TIP_STYLE[tip.tone];
              return (
                <div
                  key={tip.title}
                  className={cn("rounded-lg border p-3.5", style.border)}
                >
                  <p className={cn("flex items-center gap-2 text-xs font-semibold", style.text)}>
                    <tip.icon aria-hidden="true" className="size-3.5 shrink-0" />
                    {tip.title}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{tip.detail}</p>
                </div>
              );
            })}
          </div>
        </GlassCard>
      ) : null}

      {/* Session drill-down */}
      <GlassCard accent="cyan" className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-slate-100">Session breakdown</h3>
            <p className="text-xs text-slate-500">Per-answer delivery metrics with recording replay</p>
          </div>
          {overview.sessions.length > 0 ? (
            <Select value={selectedId ?? undefined} onValueChange={handleSelectSession}>
              <SelectTrigger className="w-[280px] border-white/10 bg-white/[0.03] text-xs text-slate-200">
                <SelectValue placeholder="Pick a voice session" />
              </SelectTrigger>
              <SelectContent className="border-white/10 bg-[#0a0f1f] text-slate-200">
                {overview.sessions.map((session) => (
                  <SelectItem key={session.interviewId} value={session.interviewId} className="text-xs">
                    {session.role} · {format(new Date(session.createdAt), "MMM d")} ·{" "}
                    {session.voiceAnswerCount} answer{session.voiceAnswerCount === 1 ? "" : "s"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>

        {detailLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : detailError ? (
          <Alert variant="destructive" className="border-rose-400/30 bg-rose-500/[0.06]">
            <AlertTriangle aria-hidden="true" className="size-4" />
            <AlertDescription>{detailError}</AlertDescription>
          </Alert>
        ) : selectedSession ? (
          <>
            {/* Session header + averages */}
            <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] pb-4">
              <span className="rounded-full border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
                {selectedSession.role}
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-slate-400">
                {selectedSession.difficulty}
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-slate-400">
                {selectedSession.status.replace("_", " ").toLowerCase()}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Clock aria-hidden="true" className="size-3" />
                {format(new Date(selectedSession.createdAt), "MMM d, yyyy · HH:mm")}
              </span>
              <span className="ml-auto inline-flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                <span>
                  Pace{" "}
                  <span className="tabular-nums text-slate-300">
                    {fmtNum(selectedSession.averages.wordsPerMinute)} wpm
                  </span>
                </span>
                <span>
                  Fillers{" "}
                  <span className="tabular-nums text-slate-300">
                    {fmtNum(selectedSession.averages.fillerWordCount)}/answer
                  </span>
                </span>
                <span>
                  Clarity{" "}
                  <span className="tabular-nums text-slate-300">
                    {fmtNum(selectedSession.averages.clarityScore)}
                  </span>
                </span>
                <span>
                  Confidence{" "}
                  <span className="tabular-nums text-slate-300">
                    {fmtNum(selectedSession.averages.confidenceScore)}
                  </span>
                </span>
              </span>
            </div>

            {sessionRows.length > 0 ? (
              <>
                {/* Mobile — compact answer cards */}
                <div className="custom-scrollbar mt-4 max-h-96 space-y-2.5 overflow-y-auto pr-1 md:hidden">
                  {sessionRows.map(({ metric, answer, index }) => (
                    <div
                      key={metric.answerId ?? index}
                      className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-wider text-slate-500">
                          Answer {index}
                        </span>
                        <span className="text-[10px] tabular-nums text-slate-500">
                          {fmtDuration(metric.totalSpeakSec ?? answer?.durationSec)} spoken
                          {answer?.evaluation ? ` · scored ${Math.round(answer.evaluation.overallScore)}` : ""}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-300">
                        {answer?.transcript || "—"}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                        <span>
                          Pace <span className="tabular-nums text-slate-300">{fmtNum(metric.wordsPerMinute)}</span>
                        </span>
                        <span>
                          Fillers <span className="tabular-nums text-slate-300">{fmtNum(metric.fillerWordCount)}</span>
                        </span>
                        <span>
                          Pauses <span className="tabular-nums text-slate-300">{fmtNum(metric.pauseCount)}</span>
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-4 gap-2">
                        <MiniScoreCell label="Clar." value={metric.clarityScore} />
                        <MiniScoreCell label="Conf." value={metric.confidenceScore} />
                        <MiniScoreCell label="Pace" value={metric.pacingScore} />
                        <MiniScoreCell label="Vocab" value={metric.vocabularyRichness} />
                      </div>
                      {answer?.audioUrl ? (
                        <audio
                          controls
                          preload="none"
                          src={answer.audioUrl}
                          className="mt-2.5 h-9 w-full"
                          aria-label={`Replay voice answer ${index}`}
                        />
                      ) : null}
                    </div>
                  ))}
                </div>

                {/* Desktop — full breakdown table */}
                <div className="custom-scrollbar mt-4 hidden max-h-96 overflow-auto pr-1 md:block">
                <Table className="min-w-[680px]">
                  <TableHeader>
                    <TableRow className="border-white/[0.06] hover:bg-transparent">
                      <TableHead className="w-8 text-[10px] uppercase tracking-wider text-slate-500">#</TableHead>
                      <TableHead className="min-w-[220px] text-[10px] uppercase tracking-wider text-slate-500">
                        Answer
                      </TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider text-slate-500">Pace</TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider text-slate-500">Fillers</TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider text-slate-500">Pauses</TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider text-slate-500">Clarity</TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider text-slate-500">Conf.</TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider text-slate-500">Vocab</TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider text-slate-500">Replay</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sessionRows.map(({ metric, answer, index }) => (
                      <TableRow key={metric.answerId ?? index} className="border-white/[0.06]">
                        <TableCell className="text-xs tabular-nums text-slate-500">{index}</TableCell>
                        <TableCell className="max-w-[280px]">
                          <p className="truncate text-xs text-slate-300">
                            {answer?.transcript?.slice(0, 120)}
                            {(answer?.transcript?.length ?? 0) > 120 ? "…" : ""}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-600">
                            {fmtDuration(metric.totalSpeakSec ?? answer?.durationSec)} spoken
                            {answer?.evaluation ? ` · scored ${Math.round(answer.evaluation.overallScore)}` : ""}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-slate-300">
                          {fmtNum(metric.wordsPerMinute)}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-slate-300">
                          {fmtNum(metric.fillerWordCount)}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-slate-300">
                          {fmtNum(metric.pauseCount)}
                        </TableCell>
                        <TableCell>
                          <MiniScoreCell label="" value={metric.clarityScore} />
                        </TableCell>
                        <TableCell>
                          <MiniScoreCell label="" value={metric.confidenceScore} />
                        </TableCell>
                        <TableCell>
                          <MiniScoreCell label="" value={metric.pacingScore} />
                        </TableCell>
                        <TableCell>
                          <MiniScoreCell label="" value={metric.vocabularyRichness} />
                        </TableCell>
                        <TableCell>
                          {answer?.audioUrl ? (
                            <audio
                              controls
                              preload="none"
                              src={answer.audioUrl}
                              className="h-8 w-28"
                              aria-label={`Replay voice answer ${index}`}
                            />
                          ) : (
                            <span className="text-xs text-slate-600">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                </div>
              </>
            ) : (
              <p className="mt-4 text-xs text-slate-500">
                This session has no analyzed voice answers yet — submit voice answers in the
                interview room to build its delivery profile.
              </p>
            )}

            {/* Filler breakdown for this session */}
            {(() => {
              const merged = new Map<string, number>();
              for (const metric of speech?.metrics ?? []) {
                for (const [word, count] of Object.entries(metric.fillerBreakdown)) {
                  merged.set(word, (merged.get(word) ?? 0) + count);
                }
              }
              const entries = [...merged.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
              if (entries.length === 0) return null;
              return (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-white/[0.06] pt-4">
                  <span className="text-[10px] uppercase tracking-wider text-slate-500">
                    Session fillers:
                  </span>
                  {entries.map(([word, count]) => (
                    <span
                      key={word}
                      className="rounded-full border border-rose-400/20 bg-rose-500/[0.08] px-2.5 py-0.5 text-[11px] text-rose-200"
                    >
                      {word} × {count}
                    </span>
                  ))}
                </div>
              );
            })()}
          </>
        ) : (
          <p className="mt-4 text-xs text-slate-500">Select a voice session to inspect its answers.</p>
        )}
      </GlassCard>
    </div>
  );
}
