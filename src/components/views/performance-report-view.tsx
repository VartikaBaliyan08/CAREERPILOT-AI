"use client";

// ============================================================================
// CareerPilot AI — Evaluation Lab (Phase 6, ACTIVE)
// ============================================================================
// REAL view backed by the /api/evaluations endpoints: score any question +
// answer pair against an optional custom rubric via the AI service
// (content / clarity / relevance / structure + overall), review strengths,
// concrete improvements and a rubric-derived suggested-answer outline, then
// browse the practice history and the recent Interview Room answer
// evaluations — with cross-session averages and best/latest scores.
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  FlaskConical,
  ListChecks,
  Loader2,
  MessagesSquare,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
  type LucideIcon,
} from "lucide-react";
import { ApiClientError, apiRequest } from "@/lib/http";
import {
  EVALUATION_DIFFICULTIES,
  EVALUATION_LIMITS,
  type EvaluationSummaryDto,
  type InterviewAnswerEvaluationItemDto,
  type PracticeEvaluationDto,
} from "@/lib/services/evaluations";
import type { CandidateProfileDto } from "@/lib/services/profiles";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { GlassCard } from "@/components/shared/glass-card";
import { SectionHeading } from "@/components/shared/section-heading";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

// ---------------------------------------------------------------------------
// Constants + helpers
// ---------------------------------------------------------------------------

const EVALUATION_STAGES = [
  "Reading the rubric…",
  "Scoring content coverage…",
  "Checking clarity and structure…",
  "Drafting actionable feedback…",
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  TECHNICAL: "Technical",
  BEHAVIORAL: "Behavioral",
  SYSTEM_DESIGN: "System design",
  SITUATIONAL: "Situational",
  HR: "HR",
};

const CATEGORY_CLASS: Record<string, string> = {
  TECHNICAL: "border-violet-400/25 bg-violet-500/10 text-violet-300",
  BEHAVIORAL: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
  SYSTEM_DESIGN: "border-cyan-400/25 bg-cyan-400/10 text-cyan-300",
  SITUATIONAL: "border-amber-400/25 bg-amber-400/10 text-amber-300",
  HR: "border-fuchsia-400/25 bg-fuchsia-400/10 text-fuchsia-300",
};

const DIFFICULTY_LABELS: Record<string, string> = {
  EASY: "Easy",
  MEDIUM: "Medium",
  HARD: "Hard",
};

const DIFFICULTY_CLASS: Record<string, string> = {
  EASY: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
  MEDIUM: "border-amber-400/25 bg-amber-400/10 text-amber-300",
  HARD: "border-rose-400/25 bg-rose-400/10 text-rose-300",
};

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function scoreBandClass(score: number): string {
  if (score >= 80) return "text-emerald-300";
  if (score >= 65) return "text-violet-300";
  if (score >= 50) return "text-amber-300";
  return "text-rose-300";
}

function scoreStrokeClass(score: number): string {
  if (score >= 80) return "stroke-emerald-400";
  if (score >= 65) return "stroke-violet-400";
  if (score >= 50) return "stroke-amber-400";
  return "stroke-rose-400";
}

function scoreChipClass(score: number): string {
  if (score >= 80) return "border-emerald-400/25 bg-emerald-400/10 text-emerald-300";
  if (score >= 65) return "border-violet-400/25 bg-violet-500/10 text-violet-300";
  if (score >= 50) return "border-amber-400/25 bg-amber-400/10 text-amber-300";
  return "border-rose-400/25 bg-rose-400/10 text-rose-300";
}

function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return "just now";
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

// ---------------------------------------------------------------------------
// Presentational helpers
// ---------------------------------------------------------------------------

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        className ?? "border-white/10 bg-white/[0.04] text-slate-300"
      )}
    >
      {children}
    </span>
  );
}

function EngineBadge({ engine }: { engine: string | null }) {
  if (!engine) return null;
  const heuristic = engine.startsWith("heuristic") || engine.startsWith("lexical");
  return (
    <Chip
      className={
        heuristic
          ? "border-amber-400/25 bg-amber-400/10 text-amber-300"
          : "border-emerald-400/25 bg-emerald-400/10 text-emerald-300"
      }
    >
      <Sparkles aria-hidden="true" className="size-3" />
      {heuristic ? "Template engine (dev fallback)" : "AI-assisted"}
    </Chip>
  );
}

function EmptyHint({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-white/10 px-6 py-8 text-center">
      <Icon aria-hidden="true" className="size-6 text-slate-600" />
      <p className="text-sm font-medium text-slate-300">{title}</p>
      {hint ? (
        <p className="max-w-xs text-xs leading-relaxed text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

function ScoreRing({ score, size = 72 }: { score: number; size?: number }) {
  const radius = (size - 10) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(100, Math.max(0, score)) / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={6} className="stroke-white/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className={cn("transition-[stroke-dashoffset] duration-700", scoreStrokeClass(score))}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className={cn("text-sm font-semibold tabular-nums", scoreBandClass(score))}>
          {Math.round(score)}
        </span>
      </div>
    </div>
  );
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="tabular-nums text-slate-300">{Math.round(value)}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-700",
            value >= 80
              ? "bg-emerald-400/80"
              : value >= 65
                ? "bg-violet-400/80"
                : value >= 50
                  ? "bg-amber-400/80"
                  : "bg-rose-400/80"
          )}
          style={{ width: `${Math.min(100, Math.max(2, value))}%` }}
        />
      </div>
    </div>
  );
}

/** Score ring + dimension bars + narrative feedback, shared by every card. */
function EvaluationDetails({
  scores,
  strengths,
  improvements,
  feedbackText,
  suggestedAnswer,
  engine,
}: {
  scores: PracticeEvaluationDto["scores"];
  strengths: string[];
  improvements: string[];
  feedbackText: string | null;
  suggestedAnswer: string | null;
  engine: string | null;
}) {
  const [outlineOpen, setOutlineOpen] = useState(false);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <ScoreRing score={scores.overall} />
        <div className="grid min-w-[220px] flex-1 gap-2.5 sm:grid-cols-2">
          <ScoreBar label="Content" value={scores.content} />
          <ScoreBar label="Clarity" value={scores.clarity} />
          <ScoreBar label="Relevance" value={scores.relevance} />
          <ScoreBar label="Structure" value={scores.structure} />
        </div>
      </div>

      {feedbackText ? (
        <p className="mt-3 text-xs leading-relaxed text-slate-300">{feedbackText}</p>
      ) : null}

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {strengths.length > 0 ? (
          <div className="rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              Strengths
            </p>
            <ul className="mt-2 space-y-1.5">
              {strengths.map((strength, index) => (
                <li key={index} className="text-xs leading-relaxed text-slate-300">
                  {strength}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {improvements.length > 0 ? (
          <div className="rounded-lg border border-amber-400/15 bg-amber-400/[0.05] p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <TrendingUp aria-hidden="true" className="size-3.5" />
              Improvements
            </p>
            <ul className="mt-2 space-y-1.5">
              {improvements.map((improvement, index) => (
                <li key={index} className="text-xs leading-relaxed text-slate-300">
                  {improvement}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {suggestedAnswer ? (
        <Collapsible open={outlineOpen} onOpenChange={setOutlineOpen} className="mt-3">
          <CollapsibleTrigger className="group flex items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-slate-200">
            <ChevronDown
              aria-hidden="true"
              className={cn("size-3.5 transition-transform", outlineOpen && "rotate-180")}
            />
            Suggested answer outline
          </CollapsibleTrigger>
          <CollapsibleContent>
            <p className="mt-2.5 whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-xs leading-relaxed text-slate-300">
              {suggestedAnswer}
            </p>
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      <div className="mt-3 flex items-center gap-2">
        <EngineBadge engine={engine} />
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  accent,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  accent: "violet" | "blue" | "cyan" | "fuchsia";
}) {
  const iconClass: Record<typeof accent, string> = {
    violet: "border-violet-400/25 bg-violet-500/10 text-violet-300",
    blue: "border-blue-400/25 bg-blue-500/10 text-blue-300",
    cyan: "border-cyan-400/25 bg-cyan-500/10 text-cyan-300",
    fuchsia: "border-fuchsia-400/25 bg-fuchsia-500/10 text-fuchsia-300",
  };
  return (
    <GlassCard accent={accent} className="p-4">
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-lg border",
            iconClass[accent]
          )}
        >
          <Icon aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
          <p className="truncate text-xl font-semibold tabular-nums text-slate-100">{value}</p>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">{hint}</p>
    </GlassCard>
  );
}

// ---------------------------------------------------------------------------
// History cards
// ---------------------------------------------------------------------------

function PracticeEvaluationCard({
  item,
  onDelete,
}: {
  item: PracticeEvaluationDto;
  onDelete: (item: PracticeEvaluationDto) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-xl border border-white/[0.06] bg-white/[0.02]"
    >
      <div className="flex items-start gap-2 p-4">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-500/10">
          <FlaskConical aria-hidden="true" className="size-4 text-cyan-300" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm leading-snug text-slate-100">{item.questionText}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Chip className={scoreChipClass(item.scores.overall)}>
              <Award aria-hidden="true" className="size-3" />
              {Math.round(item.scores.overall)}/100
            </Chip>
            {item.category ? (
              <Chip className={CATEGORY_CLASS[item.category]}>
                {CATEGORY_LABELS[item.category] ?? item.category}
              </Chip>
            ) : null}
            {item.difficulty ? (
              <Chip className={DIFFICULTY_CLASS[item.difficulty]}>
                {DIFFICULTY_LABELS[item.difficulty] ?? item.difficulty}
              </Chip>
            ) : null}
            {item.skillTag ? (
              <Chip>
                <Sparkles aria-hidden="true" className="size-3 text-violet-300" />
                {item.skillTag}
              </Chip>
            ) : null}
            <span className="text-[11px] text-slate-500">{formatRelative(item.createdAt)}</span>
          </div>
        </div>
        <CollapsibleTrigger
          className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/[0.04] hover:text-slate-200"
          aria-label={open ? "Collapse evaluation" : "Expand evaluation"}
        >
          <ChevronDown
            aria-hidden="true"
            className={cn("size-4 transition-transform", open && "rotate-180")}
          />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <div className="space-y-3 border-t border-white/[0.06] p-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Question
            </p>
            <p className="mt-1 text-sm leading-relaxed text-slate-200">{item.questionText}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Your answer
            </p>
            <p className="mt-1 whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-xs leading-relaxed text-slate-300">
              {item.answerText}
            </p>
          </div>
          <EvaluationDetails
            scores={item.scores}
            strengths={item.strengths}
            improvements={item.improvements}
            feedbackText={item.feedbackText}
            suggestedAnswer={item.suggestedAnswer}
            engine={item.engine}
          />
          {item.rubricPoints.length > 0 ? (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Custom rubric ({item.rubricPoints.length})
              </p>
              <ul className="mt-1.5 space-y-1 border-l border-cyan-400/20 pl-3">
                {item.rubricPoints.map((point, index) => (
                  <li key={index} className="text-xs leading-relaxed text-slate-400">
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              className="min-h-[36px] border-rose-400/20 bg-rose-400/[0.06] text-rose-300 hover:bg-rose-400/10 hover:text-rose-200"
              onClick={() => onDelete(item)}
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
              Delete
            </Button>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function InterviewEvaluationCard({ item }: { item: InterviewAnswerEvaluationItemDto }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-xl border border-white/[0.06] bg-white/[0.02]"
    >
      <div className="flex items-start gap-2 p-4">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-blue-400/25 bg-blue-500/10">
          <MessagesSquare aria-hidden="true" className="size-4 text-blue-300" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm leading-snug text-slate-100">{item.questionText}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Chip className={scoreChipClass(item.scores.overall)}>
              <Award aria-hidden="true" className="size-3" />
              {Math.round(item.scores.overall)}/100
            </Chip>
            <Chip>
              {item.interviewRole}
            </Chip>
            {item.category ? (
              <Chip className={CATEGORY_CLASS[item.category]}>
                {CATEGORY_LABELS[item.category] ?? item.category}
              </Chip>
            ) : null}
            {item.skillTag ? (
              <Chip>
                <Sparkles aria-hidden="true" className="size-3 text-violet-300" />
                {item.skillTag}
              </Chip>
            ) : null}
            <span className="text-[11px] text-slate-500">{formatRelative(item.submittedAt)}</span>
          </div>
        </div>
        <CollapsibleTrigger
          className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/[0.04] hover:text-slate-200"
          aria-label={open ? "Collapse evaluation" : "Expand evaluation"}
        >
          <ChevronDown
            aria-hidden="true"
            className={cn("size-4 transition-transform", open && "rotate-180")}
          />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <div className="space-y-3 border-t border-white/[0.06] p-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Question
            </p>
            <p className="mt-1 text-sm leading-relaxed text-slate-200">{item.questionText}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Your answer
            </p>
            <p className="mt-1 whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-xs leading-relaxed text-slate-300">
              {item.answerExcerpt}
            </p>
          </div>
          <EvaluationDetails
            scores={item.scores}
            strengths={item.strengths}
            improvements={item.improvements}
            feedbackText={null}
            suggestedAnswer={null}
            engine={item.engine}
          />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function SkeletonList({ rows }: { rows: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-xl bg-white/[0.04]" />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rubric points editor
// ---------------------------------------------------------------------------

function RubricPointsEditor({
  points,
  onChange,
  disabled,
}: {
  points: string[];
  onChange: (points: string[]) => void;
  disabled: boolean;
}) {
  const canAdd = points.length < EVALUATION_LIMITS.MAX_RUBRIC_POINTS;
  return (
    <div className="space-y-2">
      {points.map((point, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            value={point}
            onChange={(e) => {
              const next = [...points];
              next[index] = e.target.value;
              onChange(next);
            }}
            placeholder={`Rubric point ${index + 1} — e.g. "Quantifies the outcome"`}
            maxLength={EVALUATION_LIMITS.MAX_RUBRIC_POINT_LENGTH}
            className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100 placeholder:text-slate-600"
            disabled={disabled}
            aria-label={`Rubric point ${index + 1}`}
          />
          <Button
            variant="outline"
            size="icon"
            className="size-10 shrink-0 border-white/10 bg-white/[0.04] text-slate-400 hover:text-slate-200"
            onClick={() => onChange(points.filter((_, i) => i !== index))}
            disabled={disabled}
            aria-label={`Remove rubric point ${index + 1}`}
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>
      ))}
      {canAdd ? (
        <Button
          variant="outline"
          size="sm"
          className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
          onClick={() => onChange([...points, ""])}
          disabled={disabled}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add rubric point ({points.length}/{EVALUATION_LIMITS.MAX_RUBRIC_POINTS})
        </Button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

export function PerformanceReportView() {
  const { toast } = useToast();

  // Data
  const [summary, setSummary] = useState<EvaluationSummaryDto | null>(null);
  const [practice, setPractice] = useState<PracticeEvaluationDto[]>([]);
  const [interviewEvals, setInterviewEvals] = useState<InterviewAnswerEvaluationItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Form
  const [questionText, setQuestionText] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [role, setRole] = useState("");
  const [category, setCategory] = useState<string>("auto");
  const [difficulty, setDifficulty] = useState<string>("none");
  const [skillTag, setSkillTag] = useState("");
  const [rubricPoints, setRubricPoints] = useState<string[]>([]);

  // Run
  const [result, setResult] = useState<PracticeEvaluationDto | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalStage, setEvalStage] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  // Deletion
  const [deleteTarget, setDeleteTarget] = useState<PracticeEvaluationDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  // -------------------------------------------------------------------------
  // Data fetching
  // -------------------------------------------------------------------------

  const fetchSummary = useCallback(async () => {
    const data = await apiRequest<EvaluationSummaryDto>({
      url: "/api/evaluations/summary",
      method: "GET",
    });
    setSummary(data);
  }, []);

  const fetchAll = useCallback(
    async (mode: "initial" | "refresh") => {
      if (mode === "initial") setLoading(true);
      else setRefreshing(true);
      try {
        const [practiceData, summaryData, interviewData] = await Promise.all([
          apiRequest<{ evaluations: PracticeEvaluationDto[] }>({
            url: "/api/evaluations",
            method: "GET",
          }),
          apiRequest<EvaluationSummaryDto>({
            url: "/api/evaluations/summary",
            method: "GET",
          }),
          apiRequest<{ evaluations: InterviewAnswerEvaluationItemDto[] }>({
            url: "/api/evaluations/interview-answers",
            method: "GET",
          }),
        ]);
        setPractice(practiceData.evaluations);
        setSummary(summaryData);
        setInterviewEvals(interviewData.evaluations);
      } catch (err) {
        toast({
          title: "Could not load evaluation data",
          description: errorMessage(err, "Please try again."),
          variant: "destructive",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    void fetchAll("initial");
  }, [fetchAll]);

  // Default the role from the candidate profile's target role.
  useEffect(() => {
    let cancelled = false;
    apiRequest<{ profile: CandidateProfileDto }>({ url: "/api/profiles/me", method: "GET" })
      .then((data) => {
        const target = data.profile?.targetRole;
        if (!cancelled && target) {
          setRole((current) => current || target);
        }
      })
      .catch(() => undefined); // profile may not exist yet — role stays manual
    return () => {
      cancelled = true;
    };
  }, []);

  // Cycle the staged copy while evaluating.
  useEffect(() => {
    if (!evaluating) {
      setEvalStage(0);
      return;
    }
    const id = setInterval(() => {
      setEvalStage((stage) => (stage + 1) % EVALUATION_STAGES.length);
    }, 1200);
    return () => clearInterval(id);
  }, [evaluating]);

  // -------------------------------------------------------------------------
  // Derived
  // -------------------------------------------------------------------------

  const answerWords = useMemo(() => countWords(answerText), [answerText]);
  const trimmedQuestion = questionText.trim();
  const trimmedAnswer = answerText.trim();
  const canEvaluate =
    trimmedQuestion.length >= EVALUATION_LIMITS.MIN_QUESTION_LENGTH &&
    trimmedAnswer.length >= EVALUATION_LIMITS.MIN_ANSWER_LENGTH;

  const dimensionAverages = useMemo(
    () =>
      summary && summary.totalEvaluations > 0
        ? [
            { label: "Content", value: summary.avgContent ?? 0 },
            { label: "Clarity", value: summary.avgClarity ?? 0 },
            { label: "Relevance", value: summary.avgRelevance ?? 0 },
            { label: "Structure", value: summary.avgStructure ?? 0 },
          ]
        : null,
    [summary]
  );

  // -------------------------------------------------------------------------
  // Mutations
  // -------------------------------------------------------------------------

  const runEvaluation = useCallback(async () => {
    setFormError(null);
    if (trimmedQuestion.length < EVALUATION_LIMITS.MIN_QUESTION_LENGTH) {
      setFormError("Enter the interview question (at least 5 characters).");
      return;
    }
    if (trimmedAnswer.length < EVALUATION_LIMITS.MIN_ANSWER_LENGTH) {
      setFormError(
        `Write the answer you want scored (at least ${EVALUATION_LIMITS.MIN_ANSWER_LENGTH} characters).`
      );
      return;
    }
    setEvaluating(true);
    try {
      const cleanedRubric = rubricPoints.map((p) => p.trim()).filter((p) => p.length > 0);
      const data = await apiRequest<{ evaluation: PracticeEvaluationDto; engine: string }>({
        url: "/api/evaluations",
        method: "POST",
        data: {
          questionText: trimmedQuestion,
          answerText: trimmedAnswer,
          ...(role.trim() ? { role: role.trim() } : {}),
          ...(category !== "auto" ? { category } : {}),
          ...(difficulty !== "none" ? { difficulty } : {}),
          ...(skillTag.trim() ? { skillTag: skillTag.trim() } : {}),
          ...(cleanedRubric.length > 0 ? { rubricPoints: cleanedRubric } : {}),
        },
        timeout: 60000,
      });
      setResult(data.evaluation);
      setPractice((prev) => [data.evaluation, ...prev]);
      void fetchSummary().catch(() => undefined);
      toast({
        title: `Scored ${Math.round(data.evaluation.scores.overall)}/100`,
        description: "The evaluation was saved to your history.",
      });
    } catch (err) {
      const message = errorMessage(err, "Could not evaluate the answer.");
      setFormError(message);
      toast({ title: "Evaluation failed", description: message, variant: "destructive" });
    } finally {
      setEvaluating(false);
    }
  }, [answerText.length, category, difficulty, fetchSummary, questionText.length, role, rubricPoints, skillTag, toast, trimmedAnswer, trimmedQuestion]);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest<{ deleted: boolean }>({
        url: `/api/evaluations/${deleteTarget.id}`,
        method: "DELETE",
      });
      setPractice((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      setResult((current) => (current?.id === deleteTarget.id ? null : current));
      void fetchSummary().catch(() => undefined);
      toast({ title: "Evaluation deleted" });
    } catch (err) {
      toast({
        title: "Could not delete the evaluation",
        description: errorMessage(err, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }, [deleteTarget, fetchSummary, toast]);

  const clearForm = useCallback(() => {
    setQuestionText("");
    setAnswerText("");
    setCategory("auto");
    setDifficulty("none");
    setSkillTag("");
    setRubricPoints([]);
    setFormError(null);
  }, []);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Insights · Phase 6"
        title="Evaluation Lab"
        description="Score any interview answer against its rubric — content, clarity, relevance and structure — then track what to fix next."
        action={
          <Button
            variant="outline"
            size="sm"
            className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
            onClick={() => void fetchAll("refresh")}
            disabled={refreshing}
            aria-label="Refresh evaluations"
          >
            <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
            Refresh
          </Button>
        }
      />

      {/* ------------------------------------------------------ stats ---- */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl bg-white/[0.04]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatCard
            icon={ListChecks}
            label="Total evaluations"
            value={String(summary?.totalEvaluations ?? 0)}
            hint="Practice runs + interview answers scored"
            accent="cyan"
          />
          <StatCard
            icon={BarChart3}
            label="Avg overall"
            value={summary?.avgOverall !== null && summary?.avgOverall !== undefined ? `${Math.round(summary.avgOverall)}/100` : "—"}
            hint="Across every evaluated answer"
            accent="violet"
          />
          <StatCard
            icon={Award}
            label="Best overall"
            value={summary?.bestOverall !== null && summary?.bestOverall !== undefined ? `${Math.round(summary.bestOverall)}/100` : "—"}
            hint="Your score to beat"
            accent="blue"
          />
          <StatCard
            icon={FlaskConical}
            label="Practice runs"
            value={String(summary?.practiceCount ?? 0)}
            hint="Evaluation Lab submissions"
            accent="fuchsia"
          />
        </div>
      )}

      {/* ------------------------------------------- evaluator + result ---- */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:items-start">
        {/* ------------------------------------------------ form ---- */}
        <GlassCard accent="cyan" className="p-6">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-500/10">
              <FlaskConical aria-hidden="true" className="size-4 text-cyan-300" />
            </span>
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                Evaluate an answer
              </h3>
              <p className="text-xs text-slate-500">
                Paste a real or practice question and the answer you would give
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4 border-t border-white/[0.06] pt-5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="eval-question" className="text-xs text-slate-400">
                  Question <span className="text-rose-400">*</span>
                </Label>
                <span className="text-[11px] tabular-nums text-slate-600">
                  {trimmedQuestion.length}/{EVALUATION_LIMITS.MAX_QUESTION_LENGTH}
                </span>
              </div>
              <Textarea
                id="eval-question"
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder="e.g. Tell me about a time you had to deliver under a tight deadline."
                maxLength={EVALUATION_LIMITS.MAX_QUESTION_LENGTH}
                rows={3}
                className="border-white/10 bg-white/[0.04] text-sm text-slate-100 placeholder:text-slate-600"
                disabled={evaluating}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="eval-category" className="text-xs text-slate-400">
                  Category
                </Label>
                <Select
                  value={category}
                  onValueChange={setCategory}
                  disabled={evaluating}
                >
                  <SelectTrigger
                    id="eval-category"
                    className="min-h-[40px] w-full border-white/10 bg-white/[0.04] text-slate-100"
                  >
                    <SelectValue placeholder="Auto-detect" />
                  </SelectTrigger>
                  <SelectContent className="border-white/10 bg-[#0a1020] text-slate-200">
                    <SelectItem value="auto">Auto-detect</SelectItem>
                    {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="eval-role" className="text-xs text-slate-400">
                  Target role (optional)
                </Label>
                <Input
                  id="eval-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Frontend Engineer"
                  maxLength={EVALUATION_LIMITS.MAX_ROLE_LENGTH}
                  className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100 placeholder:text-slate-600"
                  disabled={evaluating}
                />
              </div>
            </div>

            <Collapsible className="rounded-xl border border-white/[0.06] bg-white/[0.02]">
              <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 px-4 py-3 text-xs font-medium text-slate-300 transition-colors hover:text-slate-100">
                <span className="flex items-center gap-1.5">
                  <ListChecks aria-hidden="true" className="size-3.5 text-cyan-300" />
                  Advanced: custom rubric, difficulty and skill tag
                </span>
                <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-data-[state=open]:rotate-180" />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="space-y-4 border-t border-white/[0.06] p-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-slate-400">
                      Rubric points (optional — engine default applies when empty)
                    </Label>
                    <RubricPointsEditor
                      points={rubricPoints}
                      onChange={setRubricPoints}
                      disabled={evaluating}
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="eval-difficulty" className="text-xs text-slate-400">
                        Difficulty label
                      </Label>
                      <Select
                        value={difficulty}
                        onValueChange={setDifficulty}
                        disabled={evaluating}
                      >
                        <SelectTrigger
                          id="eval-difficulty"
                          className="min-h-[40px] w-full border-white/10 bg-white/[0.04] text-slate-100"
                        >
                          <SelectValue placeholder="None" />
                        </SelectTrigger>
                        <SelectContent className="border-white/10 bg-[#0a1020] text-slate-200">
                          <SelectItem value="none">None</SelectItem>
                          {EVALUATION_DIFFICULTIES.map((value) => (
                            <SelectItem key={value} value={value}>
                              {DIFFICULTY_LABELS[value]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="eval-skill" className="text-xs text-slate-400">
                        Skill focus (optional)
                      </Label>
                      <Input
                        id="eval-skill"
                        value={skillTag}
                        onChange={(e) => setSkillTag(e.target.value)}
                        placeholder="e.g. Error handling"
                        maxLength={EVALUATION_LIMITS.MAX_SKILL_TAG_LENGTH}
                        className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100 placeholder:text-slate-600"
                        disabled={evaluating}
                      />
                    </div>
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="eval-answer" className="text-xs text-slate-400">
                  Your answer <span className="text-rose-400">*</span>
                </Label>
                <span className="text-[11px] tabular-nums text-slate-600">
                  {answerWords} words · {trimmedAnswer.length}/{EVALUATION_LIMITS.MAX_ANSWER_LENGTH}
                </span>
              </div>
              <Textarea
                id="eval-answer"
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                placeholder="Write or paste the answer exactly as you would deliver it — the engine scores what it reads."
                maxLength={EVALUATION_LIMITS.MAX_ANSWER_LENGTH}
                rows={10}
                className="border-white/10 bg-white/[0.04] text-sm leading-relaxed text-slate-100 placeholder:text-slate-600"
                disabled={evaluating}
              />
            </div>

            {formError ? (
              <div className="flex items-start gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] p-3">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-rose-300" />
                <p className="text-xs leading-relaxed text-rose-200">{formError}</p>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                className="min-h-[40px] bg-cyan-600 text-white hover:bg-cyan-500"
                onClick={() => void runEvaluation()}
                disabled={evaluating || !canEvaluate}
              >
                {evaluating ? (
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <Sparkles aria-hidden="true" className="size-4" />
                )}
                {evaluating ? "Evaluating…" : "Evaluate answer"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
                onClick={clearForm}
                disabled={evaluating}
              >
                Clear
              </Button>
              {!canEvaluate && !evaluating ? (
                <span className="text-[11px] text-slate-500">
                  Needs a question ({EVALUATION_LIMITS.MIN_QUESTION_LENGTH}+ chars) and an answer (
                  {EVALUATION_LIMITS.MIN_ANSWER_LENGTH}+ chars).
                </span>
              ) : null}
            </div>
          </div>
        </GlassCard>

        {/* ---------------------------------------------- result ---- */}
        <GlassCard accent="violet" className="p-6">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
              <BarChart3 aria-hidden="true" className="size-4 text-violet-300" />
            </span>
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                {result ? "Latest evaluation" : "Evaluation results"}
              </h3>
              <p className="text-xs text-slate-500">
                {result
                  ? `Scored ${formatRelative(result.createdAt)} — saved to your history`
                  : "Scores, strengths and concrete improvements"}
              </p>
            </div>
          </div>

          <div className="mt-5 border-t border-white/[0.06] pt-5">
            {evaluating ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <Loader2 aria-hidden="true" className="size-6 animate-spin text-cyan-300" />
                <p className="text-sm font-medium text-slate-200">
                  {EVALUATION_STAGES[evalStage]}
                </p>
                <p className="text-xs text-slate-500">
                  Scoring against the rubric — this takes a few seconds.
                </p>
              </div>
            ) : result ? (
              <div className="space-y-4">
                {result.role ? (
                  <Chip>
                    Target role: {result.role}
                  </Chip>
                ) : null}
                <EvaluationDetails
                  scores={result.scores}
                  strengths={result.strengths}
                  improvements={result.improvements}
                  feedbackText={result.feedbackText}
                  suggestedAnswer={result.suggestedAnswer}
                  engine={result.engine}
                />
              </div>
            ) : dimensionAverages ? (
              <div className="space-y-4">
                <p className="text-xs leading-relaxed text-slate-400">
                  Cross-session averages across your {summary?.totalEvaluations ?? 0} evaluated
                  answers. Run an evaluation to see the full breakdown for a single answer.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {dimensionAverages.map((dimension) => (
                    <ScoreBar
                      key={dimension.label}
                      label={`Avg ${dimension.label}`}
                      value={dimension.value}
                    />
                  ))}
                </div>
                {summary?.latestOverall !== null && summary?.latestOverall !== undefined ? (
                  <p className="text-xs text-slate-500">
                    Latest score:{" "}
                    <span className={cn("font-medium tabular-nums", scoreBandClass(summary.latestOverall))}>
                      {Math.round(summary.latestOverall)}/100
                    </span>
                  </p>
                ) : null}
              </div>
            ) : (
              <EmptyHint
                icon={FlaskConical}
                title="No evaluations yet"
                hint="Score your first answer on the left — you will get a 4-dimension breakdown, strengths and concrete improvements."
              />
            )}
          </div>
        </GlassCard>
      </div>

      {/* -------------------------------------------------- history ---- */}
      <GlassCard className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-slate-100">History</h3>
            <p className="text-xs text-slate-500">
              Practice runs and recent interview answer evaluations, newest first
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <Chip>
              <FlaskConical aria-hidden="true" className="size-3 text-cyan-300" />
              {practice.length} practice
            </Chip>
            <Chip>
              <MessagesSquare aria-hidden="true" className="size-3 text-blue-300" />
              {interviewEvals.length} interview
            </Chip>
          </div>
        </div>

        <Tabs defaultValue="practice" className="mt-4 gap-4">
          <TabsList className="h-9 w-fit border border-white/10 bg-white/[0.04] p-1">
            <TabsTrigger
              value="practice"
              className="min-h-[32px] border-transparent px-3 text-xs text-slate-400 data-[state=active]:border-white/10 data-[state=active]:bg-white/[0.08] data-[state=active]:text-slate-100"
            >
              Practice runs
            </TabsTrigger>
            <TabsTrigger
              value="interviews"
              className="min-h-[32px] border-transparent px-3 text-xs text-slate-400 data-[state=active]:border-white/10 data-[state=active]:bg-white/[0.08] data-[state=active]:text-slate-100"
            >
              Interview answers
            </TabsTrigger>
          </TabsList>

          <TabsContent value="practice">
            {loading ? (
              <SkeletonList rows={3} />
            ) : practice.length === 0 ? (
              <EmptyHint
                icon={FlaskConical}
                title="No practice evaluations yet"
                hint="Run your first evaluation above — every run is saved here with its full score breakdown."
              />
            ) : (
              <div className="custom-scrollbar max-h-[460px] space-y-2 overflow-y-auto pr-1">
                {practice.map((item) => (
                  <PracticeEvaluationCard
                    key={item.id}
                    item={item}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="interviews">
            {loading ? (
              <SkeletonList rows={3} />
            ) : interviewEvals.length === 0 ? (
              <EmptyHint
                icon={MessagesSquare}
                title="No interview answer evaluations yet"
                hint="Complete a mock interview in the Interview Room — every scored answer shows up here."
              />
            ) : (
              <div className="custom-scrollbar max-h-[460px] space-y-2 overflow-y-auto pr-1">
                {interviewEvals.map((item) => (
                  <InterviewEvaluationCard key={item.evaluationId} item={item} />
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </GlassCard>

      {/* ------------------------------------------------ delete confirm ---- */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="border-white/10 bg-[#0a1020] text-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-100">Delete this evaluation?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-400">
              This permanently removes the practice evaluation and its scores. Interview Room
              evaluations are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              className="border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
              disabled={deleting}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-500"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
