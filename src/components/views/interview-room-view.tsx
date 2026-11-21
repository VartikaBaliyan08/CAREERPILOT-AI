"use client";

// ============================================================================
// CareerPilot AI — Interview Room View (Phase 5, ACTIVE)
// ============================================================================
// The adaptive text mock interview room. A closed loop with the AI service:
//
//   ask → answer → rubric evaluation (content/clarity/relevance/structure)
//       → adaptive next question (difficulty pacing + weak-skill probing)
//       → … → finish → session report (overall, verdict, skill breakdown)
//
// Sessions come from the Interview Setup or the Question Generator via the
// interview UI store; without one the room offers the resumable list.
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  Clock,
  FlaskConical,
  Gauge,
  ListChecks,
  Loader2,
  Mic,
  MessagesSquare,
  MinusCircle,
  RefreshCw,
  Send,
  Sparkles,
  Timer,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { ApiClientError, apiRequest } from "@/lib/http";
import {
  ANSWER_LIMITS,
  type InterviewAnswerDto,
  type InterviewDto,
  type InterviewListDto,
  type InterviewQuestionDto,
  type InterviewReportDto,
  type InterviewSpeechReportDto,
  type InterviewSummaryDto,
  type SpeechMetricsDto,
  type SubmitAnswerResultDto,
  type CompleteInterviewResultDto,
} from "@/lib/services/interviews";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAppStore } from "@/stores/app-store";
import { useInterviewUiStore } from "@/stores/interview-ui-store";
import { useQuestionSpeaker, type QuestionSpeakerApi } from "@/hooks/use-question-speaker";
import type { VoiceRecording } from "@/hooks/use-voice-recorder";
import { GlassCard } from "@/components/shared/glass-card";
import { SectionHeading } from "@/components/shared/section-heading";
import { VoiceAnswerComposer } from "@/components/views/interview-room/voice-answer-composer";
import { QuestionSpeakButton } from "@/components/views/interview-room/question-speak-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

// ---------------------------------------------------------------------------
// Constants + helpers
// ---------------------------------------------------------------------------

const SUBMIT_STAGES = [
  "Scoring against the rubric…",
  "Checking structure and clarity…",
  "Choosing the next question…",
] as const;

const DIFFICULTY_LABELS: Record<string, string> = {
  EASY: "Easy",
  MEDIUM: "Medium",
  HARD: "Hard",
  MIXED: "Mixed",
};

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

const DIFFICULTY_CLASS: Record<string, string> = {
  EASY: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
  MEDIUM: "border-amber-400/25 bg-amber-400/10 text-amber-300",
  HARD: "border-rose-400/25 bg-rose-400/10 text-rose-300",
};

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

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Presentational helpers
// ---------------------------------------------------------------------------

function ScoreRing({ score, size = 72 }: { score: number; size?: number }) {
  const radius = (size - 10) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(100, Math.max(0, score)) / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={6}
          className="stroke-white/10"
        />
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
            value >= 80 ? "bg-emerald-400/80" : value >= 65 ? "bg-violet-400/80" : value >= 50 ? "bg-amber-400/80" : "bg-rose-400/80"
          )}
          style={{ width: `${Math.min(100, Math.max(2, value))}%` }}
        />
      </div>
    </div>
  );
}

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

function QuestionBubble({
  question,
  number,
  total,
  speaker,
}: {
  question: InterviewQuestionDto;
  number: number;
  total: number;
  /** Present in voice sessions — adds the read-aloud control. */
  speaker?: QuestionSpeakerApi;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/15 to-blue-500/15">
        <BrainCircuit aria-hidden="true" className="size-4 text-violet-300" />
      </span>
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-white/[0.08] bg-white/[0.04] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Question {number} of {total}
          </span>
          {question.category ? (
            <Chip className={CATEGORY_CLASS[question.category]}>
              {CATEGORY_LABELS[question.category] ?? question.category}
            </Chip>
          ) : null}
          {question.difficulty ? (
            <Chip className={DIFFICULTY_CLASS[question.difficulty] ?? undefined}>
              {DIFFICULTY_LABELS[question.difficulty] ?? question.difficulty}
            </Chip>
          ) : null}
          {question.skillTag ? (
            <Chip>
              <Sparkles aria-hidden="true" className="size-3 text-violet-300" />
              {question.skillTag}
            </Chip>
          ) : null}
          {speaker ? (
            <QuestionSpeakButton text={question.text} speaker={speaker} />
          ) : null}
        </div>
        <p className="mt-2.5 text-sm leading-relaxed text-slate-100">{question.text}</p>
      </div>
    </div>
  );
}

function AnswerBubble({ answer }: { answer: InterviewAnswerDto }) {
  const isVoice = answer.answerMode === "VOICE";
  return (
    <div className="flex items-start justify-end gap-3">
      <div className="min-w-0 max-w-[92%] flex-1 rounded-2xl rounded-tr-md border border-blue-400/20 bg-blue-500/[0.08] p-4">
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
          {answer.transcript}
        </p>
        {isVoice && answer.audioUrl ? (
          <audio
            controls
            preload="none"
            src={answer.audioUrl}
            className="mt-2.5 h-9 w-full max-w-xs"
            aria-label="Play back your recorded answer"
          />
        ) : null}
        <div className="mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-[11px] text-slate-500">
          {isVoice ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 text-violet-300">
              <Mic aria-hidden="true" className="size-3" />
              Voice answer
            </span>
          ) : null}
          {answer.durationSec !== null && answer.durationSec > 0 ? (
            <span className="inline-flex items-center gap-1">
              <Clock aria-hidden="true" className="size-3" />
              {formatClock(answer.durationSec)}
            </span>
          ) : null}
          <span>
            {new Date(answer.submittedAt).toLocaleTimeString(undefined, {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        </div>
      </div>
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-blue-400/25 bg-blue-500/10 text-xs font-semibold text-blue-200"
      >
        You
      </span>
    </div>
  );
}

function FeedbackCard({ answer }: { answer: InterviewAnswerDto }) {
  const [open, setOpen] = useState(false);
  const evaluation = answer.evaluation;
  if (!evaluation) return null;
  return (
    <div className="ml-12 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-center gap-4">
        <ScoreRing score={evaluation.overallScore} />
        <div className="grid min-w-[220px] flex-1 gap-2.5 sm:grid-cols-2">
          <ScoreBar label="Content" value={evaluation.contentScore} />
          <ScoreBar label="Clarity" value={evaluation.clarityScore} />
          <ScoreBar label="Relevance" value={evaluation.relevanceScore} />
          <ScoreBar label="Structure" value={evaluation.structureScore} />
        </div>
      </div>

      {evaluation.feedbackText ? (
        <p className="mt-3 text-xs leading-relaxed text-slate-300">{evaluation.feedbackText}</p>
      ) : null}

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {evaluation.strengths.length > 0 ? (
          <div className="rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              Strengths
            </p>
            <ul className="mt-2 space-y-1.5">
              {evaluation.strengths.map((strength, index) => (
                <li key={index} className="text-xs leading-relaxed text-slate-300">
                  {strength}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {evaluation.improvements.length > 0 ? (
          <div className="rounded-lg border border-amber-400/15 bg-amber-400/[0.05] p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <TrendingUp aria-hidden="true" className="size-3.5" />
              Improvements
            </p>
            <ul className="mt-2 space-y-1.5">
              {evaluation.improvements.map((improvement, index) => (
                <li key={index} className="text-xs leading-relaxed text-slate-300">
                  {improvement}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {evaluation.suggestedAnswer ? (
        <Collapsible open={open} onOpenChange={setOpen} className="mt-3">
          <CollapsibleTrigger className="group flex items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-slate-200">
            <ChevronDown
              aria-hidden="true"
              className={cn("size-3.5 transition-transform", open && "rotate-180")}
            />
            What a strong answer covers
          </CollapsibleTrigger>
          <CollapsibleContent>
            <p className="custom-scrollbar mt-2.5 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-violet-400/15 bg-violet-500/[0.05] p-3 text-xs leading-relaxed text-slate-300">
              {evaluation.suggestedAnswer}
            </p>
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      {evaluation.model ? (
        <p className="mt-3 text-[10px] uppercase tracking-wider text-slate-600">
          Evaluated by {evaluation.model}
        </p>
      ) : null}
    </div>
  );
}

function AdaptationBanner({
  reason,
  source,
}: {
  reason: string;
  source: "planned" | "adaptive";
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-xl border p-3",
        source === "adaptive"
          ? "border-violet-400/25 bg-violet-500/[0.08]"
          : "border-white/[0.06] bg-white/[0.02]"
      )}
      role="status"
    >
      <TrendingUp
        aria-hidden="true"
        className={cn("mt-0.5 size-4 shrink-0", source === "adaptive" ? "text-violet-300" : "text-slate-500")}
      />
      <div>
        <p
          className={cn(
            "text-[11px] font-semibold uppercase tracking-wider",
            source === "adaptive" ? "text-violet-300" : "text-slate-500"
          )}
        >
          {source === "adaptive" ? "Adaptive question" : "On plan"}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{reason}</p>
      </div>
    </div>
  );
}

function ReportPanel({
  report,
  role,
}: {
  report: InterviewReportDto;
  role: string;
}) {
  return (
    <GlassCard accent="cyan" className="p-6">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-500/10">
          <Trophy aria-hidden="true" className="size-4 text-cyan-300" />
        </span>
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-slate-100">Session report</h3>
          <p className="text-xs text-slate-500">{role} · completed</p>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-5 border-t border-white/[0.06] pt-5">
        <ScoreRing score={report.overallScore} size={92} />
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Overall score</p>
          <p className="mt-1 text-sm leading-relaxed text-slate-200">{report.verdict}</p>
          <p className="mt-1 text-xs text-slate-500">
            {report.answeredCount}/{report.totalQuestions} answers scored
          </p>
        </div>
      </div>

      {report.skillBreakdown.length > 0 ? (
        <div className="mt-5 space-y-2.5 border-t border-white/[0.06] pt-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Skill breakdown — weakest first
          </p>
          {report.skillBreakdown.map((entry) => (
            <ScoreBar key={entry.skill} label={`${entry.skill} (${entry.answered})`} value={entry.score} />
          ))}
        </div>
      ) : null}

      {report.strengths.length > 0 ? (
        <div className="mt-5 border-t border-white/[0.06] pt-5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            Strengths
          </p>
          <ul className="mt-2 space-y-1.5">
            {report.strengths.map((strength, index) => (
              <li key={index} className="text-xs leading-relaxed text-slate-300">
                {strength}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {report.improvements.length > 0 ? (
        <div className="mt-4">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            <TrendingUp aria-hidden="true" className="size-3.5" />
            Focus next
          </p>
          <ul className="mt-2 space-y-1.5">
            {report.improvements.map((improvement, index) => (
              <li key={index} className="text-xs leading-relaxed text-slate-300">
                {improvement}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </GlassCard>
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
      {hint ? <p className="max-w-xs text-xs leading-relaxed text-slate-500">{hint}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Delivery metrics (voice sessions) — per-answer + session averages
// ---------------------------------------------------------------------------

function mergeSpeechMetric(
  prev: InterviewSpeechReportDto | null,
  next: SpeechMetricsDto
): InterviewSpeechReportDto {
  const metrics = [...(prev?.metrics ?? []).filter((m) => m.answerId !== next.answerId), next];
  const avg = (values: (number | null)[]): number | null => {
    const filled = values.filter((v): v is number => typeof v === "number");
    if (filled.length === 0) return null;
    return Math.round((filled.reduce((sum, v) => sum + v, 0) / filled.length) * 10) / 10;
  };
  return {
    metrics,
    averages: {
      answerCount: metrics.length,
      clarityScore: avg(metrics.map((m) => m.clarityScore)),
      confidenceScore: avg(metrics.map((m) => m.confidenceScore)),
      pacingScore: avg(metrics.map((m) => m.pacingScore)),
      vocabularyRichness: avg(metrics.map((m) => m.vocabularyRichness)),
      wordsPerMinute: avg(metrics.map((m) => m.wordsPerMinute)),
      fillerWordCount: avg(metrics.map((m) => m.fillerWordCount)),
    },
  };
}

function DeliveryMetricsCard({ report }: { report: InterviewSpeechReportDto | null }) {
  const perAnswer = report?.metrics.filter((m) => m.answerId !== null) ?? [];
  const averages = report?.averages;
  return (
    <GlassCard accent="violet" className="p-6">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
          <Activity aria-hidden="true" className="size-4 text-violet-300" />
        </span>
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-slate-100">Delivery metrics</h3>
          <p className="text-xs text-slate-500">How you sound — pacing, fillers, clarity</p>
        </div>
      </div>

      {averages && averages.answerCount > 0 ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-4 text-xs">
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Speaking pace</p>
              <p className="mt-1 font-semibold tabular-nums text-slate-200">
                {averages.wordsPerMinute !== null ? `${Math.round(averages.wordsPerMinute)} wpm` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Filler words</p>
              <p className="mt-1 font-semibold tabular-nums text-slate-200">
                {averages.fillerWordCount !== null
                  ? `${Math.round(averages.fillerWordCount)} per answer`
                  : "—"}
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-2.5 border-t border-white/[0.06] pt-4">
            {averages.clarityScore !== null ? <ScoreBar label="Clarity" value={averages.clarityScore} /> : null}
            {averages.confidenceScore !== null ? (
              <ScoreBar label="Confidence" value={averages.confidenceScore} />
            ) : null}
            {averages.pacingScore !== null ? <ScoreBar label="Pacing" value={averages.pacingScore} /> : null}
            {averages.vocabularyRichness !== null ? (
              <ScoreBar label="Vocabulary richness" value={averages.vocabularyRichness} />
            ) : null}
          </div>
        </>
      ) : (
        <p className="mt-4 border-t border-white/[0.06] pt-4 text-xs leading-relaxed text-slate-500">
          Submit your first voice answer and your pacing, filler-word and clarity metrics will
          appear here.
        </p>
      )}

      {perAnswer.length > 0 ? (
        <div className="custom-scrollbar mt-4 max-h-56 space-y-2 overflow-y-auto border-t border-white/[0.06] pr-1 pt-4">
          {perAnswer.map((entry) => (
            <div
              key={entry.answerId ?? entry.recordedAt}
              className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px]"
            >
              <span className="inline-flex min-w-0 items-center gap-1.5 text-slate-400">
                <AudioLines aria-hidden="true" className="size-3 shrink-0 text-violet-300" />
                <span className="truncate">
                  {entry.wordsPerMinute !== null ? `${Math.round(entry.wordsPerMinute)} wpm` : "—"}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-slate-500">
                {entry.fillerWordCount ?? 0} fillers · {entry.pauseCount ?? 0} pauses
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {report?.metrics.some((m) => m.engine) ? (
        <p className="mt-3 text-[10px] uppercase tracking-wider text-slate-600">
          Analyzed by {report.metrics.find((m) => m.engine)?.engine}
        </p>
      ) : null}
    </GlassCard>
  );
}

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

export function InterviewRoomView() {
  const { toast } = useToast();
  const setView = useAppStore((s) => s.setView);
  const activeInterviewId = useInterviewUiStore((s) => s.activeInterviewId);
  const setActiveInterviewId = useInterviewUiStore((s) => s.setActiveInterviewId);

  // Session data
  const [interview, setInterview] = useState<InterviewDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Picker (when no active session id)
  const [sessions, setSessions] = useState<InterviewSummaryDto[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  // Composer
  const [answerText, setAnswerText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitStage, setSubmitStage] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [nextAdaptation, setNextAdaptation] = useState<
    { reason: string; source: "planned" | "adaptive" } | null
  >(null);

  // Voice room (Phase 6)
  const speaker = useQuestionSpeaker();
  const [speechReport, setSpeechReport] = useState<InterviewSpeechReportDto | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const hasInteractedRef = useRef(false);
  const autoReadRef = useRef<string | null>(null);

  // Generate (CREATED session without questions)
  const [generating, setGenerating] = useState(false);

  // Finish flow
  const [finishOpen, setFinishOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [report, setReport] = useState<InterviewReportDto | null>(null);

  const transcriptRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const isVoice = interview?.mode === "VOICE";

  // -------------------------------------------------------------------------
  // Derived transcript
  // -------------------------------------------------------------------------

  const orderedQuestions = useMemo(
    () =>
      interview
        ? [...interview.questions].sort((a, b) => a.orderIndex - b.orderIndex)
        : [],
    [interview]
  );

  const answersByQuestion = useMemo(() => {
    const map = new Map<string, InterviewAnswerDto>();
    for (const answer of interview?.answers ?? []) {
      map.set(answer.questionId, answer);
    }
    return map;
  }, [interview]);

  const currentQuestion = useMemo(() => {
    if (!interview) return null;
    if (interview.status === "COMPLETED" || interview.status === "ABANDONED") return null;
    const current = orderedQuestions.find((q) => q.id === interview.currentQuestionId);
    return current ?? null;
  }, [interview, orderedQuestions]);

  const answeredCount = interview?.answers.length ?? 0;
  const totalCount = orderedQuestions.length;
  const averageScore = useMemo(() => {
    const scores = (interview?.answers ?? [])
      .map((a) => a.evaluation?.overallScore)
      .filter((s): s is number => typeof s === "number");
    if (scores.length === 0) return null;
    return scores.reduce((sum, s) => sum + s, 0) / scores.length;
  }, [interview]);

  const allAnswered = totalCount > 0 && answeredCount >= totalCount;
  const completed = interview?.status === "COMPLETED";

  /** The interview reveals one question at a time: answered questions plus
   *  the current one. After completion the full set is shown for review. */
  const visibleQuestions = useMemo(() => {
    const sorted = orderedQuestions;
    if (!interview || completed || !currentQuestion) return sorted;
    const currentIndex = sorted.findIndex((q) => q.id === currentQuestion.id);
    return currentIndex >= 0 ? sorted.slice(0, currentIndex + 1) : sorted;
  }, [interview, orderedQuestions, currentQuestion, completed]);
  const canFinish = interview && interview.status !== "COMPLETED" && interview.status !== "ABANDONED" && answeredCount > 0;
  const canSubmit =
    !!currentQuestion && answerText.trim().length >= ANSWER_LIMITS.MIN_LENGTH && !submitting;

  const completedStatus = interview?.status === "COMPLETED";

  // -------------------------------------------------------------------------
  // Data loading
  // -------------------------------------------------------------------------

  const loadDetail = useCallback(
    async (id: string, mode: "initial" | "silent" = "initial") => {
      if (mode === "initial") {
        setDetailLoading(true);
        setReport(null);
        setNextAdaptation(null);
        setSpeechReport(null);
        autoReadRef.current = null;
      }
      setDetailError(null);
      try {
        const data = await apiRequest<{ interview: InterviewDto }>({
          url: `/api/interviews/${id}`,
          method: "GET",
        });
        setInterview(data.interview);
        if (data.interview.status === "COMPLETED") {
          // Completed sessions carry the stored report in their config.
          const completed = await apiRequest<CompleteInterviewResultDto>({
            url: `/api/interviews/${id}/complete`,
            method: "POST",
          });
          setReport(completed.report);
        }
        // Voice sessions also load their delivery analytics.
        if (data.interview.mode === "VOICE") {
          try {
            const speech = await apiRequest<InterviewSpeechReportDto>({
              url: `/api/interviews/${id}/speech`,
              method: "GET",
            });
            setSpeechReport(speech);
          } catch {
            setSpeechReport(null);
          }
        }
        setAnswerText("");
        setElapsed(0);
        setNextAdaptation(null);
      } catch (err) {
        if (mode === "initial") {
          const message = errorMessage(err, "Could not load the session.");
          setDetailError(message);
          setInterview(null);
          setActiveInterviewId(null);
        }
      } finally {
        setDetailLoading(false);
      }
    },
    [setActiveInterviewId]
  );

  const loadPicker = useCallback(async () => {
    setPickerLoading(true);
    try {
      const data = await apiRequest<InterviewListDto>({ url: "/api/interviews", method: "GET" });
      setSessions(data.interviews);
    } catch {
      setSessions([]);
    } finally {
      setPickerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeInterviewId) {
      void loadDetail(activeInterviewId);
    } else {
      setInterview(null);
      void loadPicker();
    }
  }, [activeInterviewId, loadDetail, loadPicker]);

  // Cycle the staged copy while submitting.
  useEffect(() => {
    if (!submitting) {
      setSubmitStage(0);
      return;
    }
    const id = setInterval(() => {
      setSubmitStage((stage) => (stage + 1) % SUBMIT_STAGES.length);
    }, 1100);
    return () => clearInterval(id);
  }, [submitting]);

  // Per-question timer (resets whenever the current question changes).
  const currentQuestionId = currentQuestion?.id ?? null;
  useEffect(() => {
    if (!currentQuestionId) return;
    setElapsed(0);
    const startedAt = Date.now();
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    const focusId = setTimeout(() => composerRef.current?.focus(), 80);
    return () => {
      clearInterval(id);
      clearTimeout(focusId);
    };
  }, [currentQuestionId]);

  // Track the first interaction so the interviewer may auto-read questions
  // (browsers block audio playback before a user gesture).
  useEffect(() => {
    const markInteracted = () => {
      hasInteractedRef.current = true;
    };
    window.addEventListener("pointerdown", markInteracted, { once: true });
    window.addEventListener("keydown", markInteracted, { once: true });
    return () => {
      window.removeEventListener("pointerdown", markInteracted);
      window.removeEventListener("keydown", markInteracted);
    };
  }, []);

  // Voice rooms: auto-read the current question once the user has interacted.
  const currentQuestionText = currentQuestion?.text ?? null;
  useEffect(() => {
    if (!isVoice || !currentQuestionId || !currentQuestionText) return;
    if (!hasInteractedRef.current) return;
    if (autoReadRef.current === currentQuestionId) return;
    autoReadRef.current = currentQuestionId;
    void speaker.speak(currentQuestionText);
  }, [isVoice, currentQuestionId, currentQuestionText, speaker]);

  // Auto-scroll the transcript as the conversation grows.
  useEffect(() => {
    const node = transcriptRef.current;
    if (node) {
      node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
    }
  }, [answeredCount, currentQuestion?.id, interview?.status]);

  // -------------------------------------------------------------------------
  // Mutations
  // -------------------------------------------------------------------------

  /** Persist the raw capture as a replayable recording (non-fatal on failure). */
  const uploadRecording = useCallback(
    async (interviewId: string, answerId: string, capture: VoiceRecording) => {
      setUploadingAudio(true);
      try {
        const extension = capture.mimeType.includes("mp4")
          ? "m4a"
          : capture.mimeType.includes("wav")
            ? "wav"
            : capture.mimeType.includes("ogg")
              ? "ogg"
              : capture.mimeType.includes("mpeg")
                ? "mp3"
                : "webm";
        const form = new FormData();
        form.append("audio", capture.blob, `answer.${extension}`);
        form.append("durationSec", String(capture.durationSec));
        const stored = await apiRequest<{ audioUrl: string; durationSec: number | null }>({
          url: `/api/interviews/${interviewId}/answers/${answerId}/audio`,
          method: "POST",
          data: form,
          timeout: 60000,
        });
        setInterview((prev) =>
          prev
            ? {
                ...prev,
                answers: prev.answers.map((answer) =>
                  answer.id === answerId
                    ? {
                        ...answer,
                        audioUrl: stored.audioUrl,
                        durationSec: stored.durationSec ?? answer.durationSec,
                      }
                    : answer
                ),
              }
            : prev
        );
      } catch {
        toast({
          title: "Recording not saved",
          description: "The scored answer is kept, but the audio replay could not be stored.",
          variant: "destructive",
        });
      } finally {
        setUploadingAudio(false);
      }
    },
    [toast]
  );

  interface VoiceSubmitInput {
    transcript: string;
    durationSec: number;
    getRecording: () => VoiceRecording | null;
  }

  const submitAnswer = useCallback(
    async (voiceInput?: VoiceSubmitInput): Promise<boolean> => {
      if (!interview || !currentQuestion) return false;
      const answerTextFinal = voiceInput?.transcript ?? answerText.trim();
      const durationFinal = voiceInput
        ? Math.max(0, Math.round(voiceInput.durationSec))
        : Math.min(elapsed, 7200);
      if (answerTextFinal.length < ANSWER_LIMITS.MIN_LENGTH) return false;
      setSubmitError(null);
      setSubmitting(true);
      try {
        const data = await apiRequest<SubmitAnswerResultDto>({
          url: `/api/interviews/${interview.id}/answers`,
          method: "POST",
          data: {
            questionId: currentQuestion.id,
            answerText: answerTextFinal,
            durationSec: durationFinal,
          },
          timeout: 90000,
        });

        // Fold the result into the local session state.
        setInterview((prev) => {
          if (!prev) return prev;
          const answers = [...prev.answers, data.answer];
          const answeredIds = new Set(prev.answers.map((a) => a.questionId));
          const existingIds = new Set(prev.questions.map((q) => q.id));
          const questions = [...prev.questions];
          if (data.nextQuestion && !existingIds.has(data.nextQuestion.id)) {
            // Adaptive replacement: drop the displaced planned question the
            // server deleted (it was never asked), then append the new one.
            const displaced = [...prev.questions]
              .sort((a, b) => a.orderIndex - b.orderIndex)
              .find(
                (q) => q.id !== data.answer.questionId && !answeredIds.has(q.id)
              );
            if (displaced && displaced.id !== data.nextQuestion.id) {
              const idx = questions.findIndex((q) => q.id === displaced.id);
              if (idx >= 0) questions.splice(idx, 1);
            }
            questions.push(data.nextQuestion);
          }
          const adaptations =
            data.adaptation && data.adaptation.source === "adaptive"
              ? [
                  ...prev.adaptations,
                  {
                    afterQuestionId: data.answer.questionId,
                    reason: data.adaptation.reason,
                    source: data.adaptation.source,
                    difficulty: data.adaptation.difficulty,
                    createdAt: new Date().toISOString(),
                  },
                ]
              : prev.adaptations;
          return {
            ...prev,
            answers,
            questions,
            adaptations,
            status: "IN_PROGRESS",
            currentQuestionId: data.nextQuestion?.id ?? null,
          };
        });

        if (data.adaptation && data.nextQuestion) {
          setNextAdaptation({ reason: data.adaptation.reason, source: data.adaptation.source });
        } else {
          setNextAdaptation(null);
        }
        setAnswerText("");
        setElapsed(0);

        // Voice session extras: delivery metrics + audio replay storage.
        if (data.speech) setSpeechReport((prev) => mergeSpeechMetric(prev, data.speech!));
        if (voiceInput && data.answer.id) {
          const capture = voiceInput.getRecording();
          if (capture) {
            void uploadRecording(interview.id, data.answer.id, capture);
          }
        }

        if (data.nextQuestion) {
          toast({
            title: `Scored ${Math.round(data.answer.evaluation?.overallScore ?? 0)}/100`,
            description: data.adaptation
              ? "The interviewer adjusted the next question."
              : data.speech
                ? "Next question is up — delivery metrics are in the side panel."
                : "Next question is up.",
          });
        } else {
          toast({
            title: `Scored ${Math.round(data.answer.evaluation?.overallScore ?? 0)}/100`,
            description: "That was the last question — finish for your report.",
          });
        }
        return true;
      } catch (err) {
        const message = errorMessage(err, "Could not submit the answer.");
        setSubmitError(message);
        if (err instanceof ApiClientError && (err.status === 409 || err.status === 404)) {
          // Stale room state — reload the session to re-sync.
          toast({
            title: "Session state changed",
            description: "Reloading the latest interview state.",
            variant: "destructive",
          });
          void loadDetail(interview.id, "silent");
        }
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [answerText, currentQuestion, elapsed, interview, loadDetail, toast, uploadRecording]
  );

  const generateSet = useCallback(async () => {
    if (!interview) return;
    setGenerating(true);
    try {
      const data = await apiRequest<{ interview: InterviewDto; engine: string }>({
        url: `/api/interviews/${interview.id}/questions/generate`,
        method: "POST",
        timeout: 60000,
      });
      setInterview(data.interview);
      toast({ title: "Question set ready", description: "The interviewer can start." });
    } catch (err) {
      toast({
        title: "Generation failed",
        description: errorMessage(err, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setGenerating(false);
    }
  }, [interview, toast]);

  const finishInterview = useCallback(async () => {
    if (!interview) return;
    setCompleting(true);
    try {
      const data = await apiRequest<CompleteInterviewResultDto>({
        url: `/api/interviews/${interview.id}/complete`,
        method: "POST",
        timeout: 30000,
      });
      setInterview(data.interview);
      setReport(data.report);
      setFinishOpen(false);
      toast({
        title: `Interview complete — ${Math.round(data.report.overallScore)}/100`,
        description: data.report.verdict,
      });
    } catch (err) {
      setFinishOpen(false);
      toast({
        title: "Could not finish the interview",
        description: errorMessage(err, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setCompleting(false);
    }
  }, [interview, toast]);

  const leaveRoom = useCallback(() => {
    speaker.stop();
    setActiveInterviewId(null);
    setInterview(null);
    setReport(null);
    setSpeechReport(null);
  }, [setActiveInterviewId, speaker]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  // -- Picker state: no active session --
  if (!activeInterviewId && !interview) {
    const resumable = sessions.filter(
      (s) =>
        (s.status === "IN_PROGRESS" && s.generatedCount > 0) ||
        s.status === "COMPLETED"
    );
    const ready = sessions.filter((s) => s.status === "CREATED" && s.generatedCount > 0);
    return (
      <div className="space-y-8">
        <SectionHeading
          eyebrow="Interview Studio"
          title="Interview Room"
          description="Pick a session to continue — or configure a new one in Interview Setup."
        />
        <GlassCard className="p-6">
          {pickerLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl bg-white/[0.04]" />
              ))}
            </div>
          ) : sessions.length === 0 ? (
            <EmptyHint
              icon={MessagesSquare}
              title="No interview sessions yet"
              hint="Create one in Interview Setup — questions are personalized from your parsed resume."
            />
          ) : (
            <div className="space-y-4">
              {ready.length > 0 ? (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Ready to start
                  </p>
                  <div className="mt-2 space-y-2">
                    {ready.map((session) => (
                      <SessionRow key={session.id} session={session} onOpen={() => setActiveInterviewId(session.id)} />
                    ))}
                  </div>
                </div>
              ) : null}
              {resumable.length > 0 ? (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {ready.length > 0 ? "In progress / completed" : "Your sessions"}
                  </p>
                  <div className="mt-2 space-y-2">
                    {resumable.map((session) => (
                      <SessionRow key={session.id} session={session} onOpen={() => setActiveInterviewId(session.id)} />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
          <div className="mt-6 border-t border-white/[0.06] pt-4">
            <Button
              size="sm"
              className="min-h-[40px] bg-blue-600 text-white hover:bg-blue-500"
              onClick={() => setView("interview-setup")}
            >
              <MessagesSquare aria-hidden="true" className="size-4" />
              New interview session
            </Button>
          </div>
        </GlassCard>
      </div>
    );
  }

  // -- Loading / error states --
  if (detailLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-72 rounded-xl bg-white/[0.04]" />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Skeleton className="h-[420px] w-full rounded-2xl bg-white/[0.04]" />
            <Skeleton className="h-44 w-full rounded-2xl bg-white/[0.04]" />
          </div>
          <Skeleton className="h-72 w-full rounded-2xl bg-white/[0.04]" />
        </div>
      </div>
    );
  }

  if (detailError || !interview) {
    return (
      <div className="space-y-6">
        <SectionHeading eyebrow="Interview Studio" title="Interview Room" />
        <GlassCard className="p-6">
          <Alert variant="destructive" className="border-rose-400/25 bg-rose-400/10">
            <AlertTriangle aria-hidden="true" className="size-4 text-rose-300" />
            <AlertTitle className="text-sm text-rose-200">Could not open the room</AlertTitle>
            <AlertDescription className="text-xs text-rose-200/80">
              {detailError ?? "Session not found."}
            </AlertDescription>
          </Alert>
          <div className="mt-4 flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
              onClick={leaveRoom}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to sessions
            </Button>
          </div>
        </GlassCard>
      </div>
    );
  }

  const isCompleted = interview.status === "COMPLETED";

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Interview Studio"
        title={interview.role}
        description={`${isVoice ? "Adaptive voice interview" : "Adaptive text interview"} · ${
          DIFFICULTY_LABELS[interview.difficulty] ?? interview.difficulty
        } start · ${interview.seniority ?? "unspecified"} seniority${
          interview.jobTitle ? ` · targeting ${interview.jobTitle}` : ""
        }`}
        action={
          <div className="flex items-center gap-2">
            {!isCompleted && canFinish ? (
              <Button
                variant="outline"
                size="sm"
                className="min-h-[36px] border-rose-400/25 bg-rose-400/10 text-rose-300 hover:bg-rose-400/20 hover:text-rose-200"
                onClick={() => setFinishOpen(true)}
              >
                <MinusCircle aria-hidden="true" className="size-4" />
                Finish interview
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
              onClick={leaveRoom}
              aria-label="Leave the room"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Sessions
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        {/* ------------------------------------------ transcript column ---- */}
        <div className="space-y-4 lg:col-span-2">
          {/* Progress strip */}
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
            <div className="min-w-[160px] flex-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  {answeredCount} of {totalCount || interview.questionCount} answered
                </span>
                {averageScore !== null ? (
                  <span className={cn("font-medium tabular-nums", scoreBandClass(averageScore))}>
                    avg {Math.round(averageScore)}/100
                  </span>
                ) : null}
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 to-blue-500 transition-[width] duration-500"
                  style={{
                    width: `${
                      totalCount > 0 ? Math.min(100, (answeredCount / totalCount) * 100) : 0
                    }%`,
                  }}
                />
              </div>
            </div>
            {currentQuestion ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs tabular-nums text-slate-300">
                <Timer aria-hidden="true" className="size-3.5 text-slate-500" />
                {formatClock(elapsed)}
              </span>
            ) : null}
          </div>

          {/* Transcript */}
          <GlassCard className="p-0">
            <div
              ref={transcriptRef}
              aria-live="polite"
              aria-label="Interview transcript"
              className="custom-scrollbar max-h-[520px] min-h-[320px] space-y-5 overflow-y-auto p-5"
            >
              {visibleQuestions.length === 0 ? (
                <EmptyHint
                  icon={ListChecks}
                  title="No questions generated yet"
                  hint="Generate the personalized set to begin — the interviewer personalizes from your resume and role."
                />
              ) : (
                <>
                  {visibleQuestions.map((question) => {
                    const answer = answersByQuestion.get(question.id);
                    return (
                      <div key={question.id} className="space-y-3">
                        <QuestionBubble
                          question={question}
                          number={question.orderIndex + 1}
                          total={totalCount}
                          speaker={isVoice ? speaker : undefined}
                        />
                        {answer ? (
                          <>
                            <AnswerBubble answer={answer} />
                            <FeedbackCard answer={answer} />
                          </>
                        ) : null}
                      </div>
                    );
                  })}

                  {/* Current question composer */}
                  {currentQuestion ? (
                    <div className="space-y-3">
                      {nextAdaptation ? (
                        <AdaptationBanner
                          reason={nextAdaptation.reason}
                          source={nextAdaptation.source}
                        />
                      ) : null}
                      {submitting ? (
                        <div className="flex items-center gap-3 rounded-xl border border-violet-400/25 bg-violet-500/[0.08] p-4">
                          <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin text-violet-300" />
                          <div>
                            <p className="text-sm font-medium text-violet-200">
                              Evaluating your answer…
                            </p>
                            <p className="text-xs text-violet-300/70">{SUBMIT_STAGES[submitStage]}</p>
                          </div>
                        </div>
                      ) : isVoice ? (
                        <VoiceAnswerComposer
                          disabled={submitting || uploadingAudio}
                          onSubmit={async (transcript, durationSec, getRecording) =>
                            submitAnswer({ transcript, durationSec, getRecording })
                          }
                        />
                      ) : (
                        <div className="rounded-xl border border-blue-400/20 bg-blue-500/[0.05] p-4">
                          <div className="flex items-center justify-between gap-2">
                            <Label
                              htmlFor="answer-input"
                              className="text-xs font-medium text-slate-300"
                            >
                              Your answer
                            </Label>
                            <span
                              className={cn(
                                "text-[11px] tabular-nums",
                                answerText.trim().length >= ANSWER_LIMITS.MIN_LENGTH
                                  ? "text-slate-500"
                                  : "text-amber-300"
                              )}
                            >
                              {answerText.trim().length}/{ANSWER_LIMITS.MAX_LENGTH} · min{" "}
                              {ANSWER_LIMITS.MIN_LENGTH}
                            </span>
                          </div>
                          <Textarea
                            id="answer-input"
                            ref={composerRef}
                            value={answerText}
                            onChange={(e) => setAnswerText(e.target.value)}
                            onKeyDown={(e) => {
                              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSubmit) {
                                e.preventDefault();
                                void submitAnswer();
                              }
                            }}
                            placeholder="Answer as you would in the real room — context, actions, results. Ctrl/⌘ + Enter to submit."
                            className="mt-2 min-h-[120px] resize-y border-white/10 bg-white/[0.04] text-sm leading-relaxed text-slate-100 placeholder:text-slate-600"
                            maxLength={ANSWER_LIMITS.MAX_LENGTH}
                            disabled={submitting}
                            aria-describedby="answer-input-hint"
                          />
                          <p id="answer-input-hint" className="sr-only">
                            Write your interview answer; press Control or Command plus Enter to
                            submit.
                          </p>
                          {submitError ? (
                            <Alert variant="destructive" className="mt-3 border-rose-400/25 bg-rose-400/10">
                              <AlertTriangle aria-hidden="true" className="size-4 text-rose-300" />
                              <AlertDescription className="text-xs text-rose-200">
                                {submitError}
                              </AlertDescription>
                            </Alert>
                          ) : null}
                          <div className="mt-3 flex items-center justify-between gap-3">
                            <p className="text-[11px] text-slate-500">
                              Draft is kept if scoring fails — retry without losing text.
                            </p>
                            <Button
                              className="min-h-[44px] bg-blue-600 text-white shadow-lg shadow-blue-600/20 hover:bg-blue-500"
                              onClick={() => void submitAnswer()}
                              disabled={!canSubmit}
                            >
                              <Send aria-hidden="true" className="size-4" />
                              Submit answer
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* Wrap-up prompt */}
                  {!currentQuestion && visibleQuestions.length > 0 ? (
                    <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 text-center">
                      {isCompleted ? (
                        <>
                          <Trophy aria-hidden="true" className="mx-auto size-6 text-cyan-300" />
                          <p className="mt-2 text-sm font-medium text-slate-200">
                            Interview completed
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            The full report is in the side panel.
                          </p>
                        </>
                      ) : allAnswered ? (
                        <>
                          <FlaskConical aria-hidden="true" className="mx-auto size-6 text-violet-300" />
                          <p className="mt-2 text-sm font-medium text-slate-200">
                            That&apos;s a wrap — every question is answered.
                          </p>
                          <Button
                            className="mt-3 min-h-[44px] bg-violet-600 text-white hover:bg-violet-500"
                            onClick={() => setFinishOpen(true)}
                          >
                            <Trophy aria-hidden="true" className="size-4" />
                            Finish & get report
                          </Button>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </GlassCard>

          {/* Generate CTA for question-less sessions */}
          {visibleQuestions.length === 0 && !completedStatus ? (
            <div className="flex justify-center">
              <Button
                className="min-h-[44px] bg-violet-600 text-white hover:bg-violet-500"
                onClick={() => void generateSet()}
                disabled={generating}
              >
                {generating ? (
                  <>
                    <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                    Generating…
                  </>
                ) : (
                  <>
                    <Sparkles aria-hidden="true" className="size-4" />
                    Generate question set
                  </>
                )}
              </Button>
            </div>
          ) : null}
        </div>

        {/* --------------------------------------------- side column ------- */}
        <div className="space-y-6">
          {/* Session card */}
          <GlassCard accent="violet" className="p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
                <Gauge aria-hidden="true" className="size-4 text-violet-300" />
              </span>
              <div>
                <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                  Session
                </h3>
                <p className="text-xs text-slate-500">
                  {isCompleted
                    ? "Completed"
                    : currentQuestion
                      ? `Question ${(currentQuestion.orderIndex ?? 0) + 1} in progress`
                      : "Awaiting questions"}
                </p>
              </div>
            </div>
            <dl className="mt-4 space-y-2.5 border-t border-white/[0.06] pt-4 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Resume source</dt>
                <dd className="truncate font-medium text-slate-200">
                  {interview.resumeFileName ?? "None"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Job targeting</dt>
                <dd className="truncate font-medium text-slate-200">
                  {interview.jobTitle ?? "None"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Started</dt>
                <dd className="font-medium text-slate-200">
                  {interview.startedAt
                    ? new Date(interview.startedAt).toLocaleTimeString(undefined, {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "—"}
                </dd>
              </div>
              {averageScore !== null ? (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Running average</dt>
                  <dd className={cn("font-medium tabular-nums", scoreBandClass(averageScore))}>
                    {Math.round(averageScore)}/100
                  </dd>
                </div>
              ) : null}
            </dl>
            {!isCompleted ? (
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  "mt-4 min-h-[40px] w-full border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100",
                  !canFinish && "opacity-50"
                )}
                onClick={() => setFinishOpen(true)}
                disabled={!canFinish || completing}
              >
                <Trophy aria-hidden="true" className="size-4" />
                Finish & get report
              </Button>
            ) : (
              <Button
                size="sm"
                className="mt-4 min-h-[40px] w-full bg-blue-600 text-white hover:bg-blue-500"
                onClick={() => setView("interview-setup")}
              >
                <MessagesSquare aria-hidden="true" className="size-4" />
                New session
              </Button>
            )}
          </GlassCard>

          {/* Delivery metrics — voice sessions only */}
          {isVoice ? <DeliveryMetricsCard report={speechReport} /> : null}

          {/* Adaptation log */}
          {interview.adaptations.length > 0 ? (
            <GlassCard className="p-6">
              <h3 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-100">
                <TrendingUp aria-hidden="true" className="size-4 text-violet-300" />
                Adaptation log
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Why the interviewer changed course
              </p>
              <div className="custom-scrollbar mt-4 max-h-64 space-y-3 overflow-y-auto pr-1">
                {[...interview.adaptations].reverse().map((entry, index) => (
                  <div
                    key={`${entry.afterQuestionId}-${index}`}
                    className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3"
                  >
                    <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-violet-300">
                      <Sparkles aria-hidden="true" className="size-3" />
                      {entry.difficulty ? DIFFICULTY_LABELS[entry.difficulty] ?? entry.difficulty : "Adaptive"}
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{entry.reason}</p>
                  </div>
                ))}
              </div>
            </GlassCard>
          ) : null}

          {/* Report */}
          {isCompleted && report ? (
            <ReportPanel report={report} role={interview.role} />
          ) : null}
        </div>
      </div>

      {/* Finish confirm */}
      <AlertDialog open={finishOpen} onOpenChange={setFinishOpen}>
        <AlertDialogContent className="border-white/10 bg-[#0B1120] text-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle>Finish the interview?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-400">
              {allAnswered
                ? "All questions are answered. We'll aggregate your evaluations into the session report."
                : `${answeredCount} of ${totalCount} questions answered. Unanswered questions won't be scored, and the report reflects what you completed.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-white/10 bg-transparent text-slate-300 hover:bg-white/[0.06] hover:text-slate-100">
              Keep answering
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-violet-600 text-white hover:bg-violet-500"
              onClick={(e) => {
                e.preventDefault();
                void finishInterview();
              }}
              disabled={completing}
            >
              {completing ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Trophy aria-hidden="true" className="size-4" />
              )}
              Finish & get report
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Picker row
// ---------------------------------------------------------------------------

function SessionRow({
  session,
  onOpen,
}: {
  session: InterviewSummaryDto;
  onOpen: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition-colors hover:border-blue-400/30 hover:bg-blue-500/[0.06]"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-200">{session.role}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
              session.mode === "VOICE"
                ? "border-violet-400/25 bg-violet-500/10 text-violet-300"
                : "border-white/10 bg-white/[0.04] text-slate-400"
            )}
          >
            {session.mode === "VOICE" ? (
              <Mic aria-hidden="true" className="size-2.5" />
            ) : (
              <MessagesSquare aria-hidden="true" className="size-2.5" />
            )}
            {session.mode === "VOICE" ? "Voice" : "Text"}
          </span>
          <span>{DIFFICULTY_LABELS[session.difficulty] ?? session.difficulty}</span>
          <span>·</span>
          <span>
            {session.generatedCount}/{session.questionCount} questions
          </span>
          <span>·</span>
          <span className="capitalize">{session.status.toLowerCase().replace("_", " ")}</span>
        </p>
      </div>
      <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-slate-500" />
    </div>
  );
}
