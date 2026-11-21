"use client";

// ============================================================================
// CareerPilot AI — Question Generator View (Phase 4, ACTIVE)
// ============================================================================
// REAL view backed by the interviews/questions endpoints: configure a session
// (resume + optional job targeting, role, seniority, mode, difficulty, count),
// generate the personalized question set via the AI service and review every
// question with its category, difficulty, probed skill and scoring rubric.
// Sessions persist for later reuse in the Interview Room.
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  Briefcase,
  ChevronDown,
  FileText,
  Gauge,
  ListChecks,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { ApiClientError, apiRequest } from "@/lib/http";
import {
  INTERVIEW_DIFFICULTIES,
  INTERVIEW_LIMITS,
  INTERVIEW_MODES,
  SENIORITY_LEVELS,
  type InterviewDto,
  type InterviewListDto,
  type InterviewSummaryDto,
  type InterviewQuestionDto,
} from "@/lib/services/interviews";
import type { JobDescriptionDto, JobListDto } from "@/lib/services/jobs";
import type { CandidateProfileDto } from "@/lib/services/profiles";
import type { ResumeSummaryDto } from "@/lib/services/resumes";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAppStore } from "@/stores/app-store";
import { useInterviewUiStore } from "@/stores/interview-ui-store";
import { GlassCard } from "@/components/shared/glass-card";
import { SectionHeading } from "@/components/shared/section-heading";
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

// ---------------------------------------------------------------------------
// Constants + helpers
// ---------------------------------------------------------------------------

const GENERATION_STAGES = [
  "Reading your resume…",
  "Selecting probe skills…",
  "Drafting questions…",
  "Attaching scoring rubrics…",
] as const;

const COUNT_OPTIONS = [4, 6, 8, 10, 12] as const;

const SENIORITY_LABELS: Record<string, string> = {
  STUDENT: "Student",
  JUNIOR: "Junior",
  MID: "Mid-level",
  SENIOR: "Senior",
  LEAD: "Lead",
};

const DIFFICULTY_LABELS: Record<string, string> = {
  EASY: "Easy",
  MEDIUM: "Medium",
  HARD: "Hard",
  MIXED: "Mixed",
};

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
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
  return formatDate(iso);
}

const CATEGORY_CONFIG: Record<string, { label: string; className: string; icon: LucideIcon }> = {
  TECHNICAL: {
    label: "Technical",
    className: "border-violet-400/25 bg-violet-500/10 text-violet-300",
    icon: BrainCircuit,
  },
  BEHAVIORAL: {
    label: "Behavioral",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
    icon: ListChecks,
  },
  SYSTEM_DESIGN: {
    label: "System design",
    className: "border-cyan-400/25 bg-cyan-400/10 text-cyan-300",
    icon: Gauge,
  },
  SITUATIONAL: {
    label: "Situational",
    className: "border-amber-400/25 bg-amber-400/10 text-amber-300",
    icon: AlertTriangle,
  },
  HR: {
    label: "HR",
    className: "border-fuchsia-400/25 bg-fuchsia-400/10 text-fuchsia-300",
    icon: Sparkles,
  },
};

const DIFFICULTY_BADGE: Record<string, string> = {
  EASY: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
  MEDIUM: "border-amber-400/25 bg-amber-400/10 text-amber-300",
  HARD: "border-rose-400/25 bg-rose-400/10 text-rose-300",
};

// ---------------------------------------------------------------------------
// Presentational helpers
// ---------------------------------------------------------------------------

function EngineBadge({ engine }: { engine: string | null }) {
  if (!engine) return null;
  const heuristic = engine.startsWith("heuristic") || engine.startsWith("lexical");
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        heuristic
          ? "border-amber-400/25 bg-amber-400/10 text-amber-300"
          : "border-emerald-400/25 bg-emerald-400/10 text-emerald-300"
      )}
    >
      <Sparkles aria-hidden="true" className="size-3" />
      {heuristic ? "Template engine (dev fallback)" : "AI-assisted"}
    </span>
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

function CategoryBadge({ category }: { category: string | null }) {
  const config = (category && CATEGORY_CONFIG[category]) || CATEGORY_CONFIG.HR;
  const Icon = config.icon;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        config.className
      )}
    >
      <Icon aria-hidden="true" className="size-3" />
      {config.label}
    </span>
  );
}

function DifficultyBadge({ difficulty }: { difficulty: string | null }) {
  if (!difficulty) return null;
  const className = DIFFICULTY_BADGE[difficulty] ?? "border-white/10 bg-white/[0.04] text-slate-400";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        className
      )}
    >
      {DIFFICULTY_LABELS[difficulty] ?? difficulty}
    </span>
  );
}

function QuestionCard({ question }: { question: InterviewQuestionDto }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-[11px] font-semibold text-slate-300">
          {question.orderIndex + 1}
        </span>
        <CategoryBadge category={question.category} />
        <DifficultyBadge difficulty={question.difficulty} />
        {question.skillTag ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
            <Sparkles aria-hidden="true" className="size-3 text-violet-300" />
            {question.skillTag}
          </span>
        ) : null}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-slate-100">{question.text}</p>
      {question.rubricPoints.length > 0 ? (
        <Collapsible open={open} onOpenChange={setOpen} className="mt-3">
          <CollapsibleTrigger className="group flex items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-slate-200">
            <ChevronDown
              aria-hidden="true"
              className={cn("size-3.5 transition-transform", open && "rotate-180")}
            />
            Scoring rubric ({question.rubricPoints.length} points)
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-2.5 space-y-1.5 border-l border-violet-400/20 pl-3">
              {question.rubricPoints.map((point, index) => (
                <li key={index} className="text-xs leading-relaxed text-slate-400">
                  {point}
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}

function SkeletonList({ rows }: { rows: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-xl bg-white/[0.04]" />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

export function QuestionGeneratorView() {
  const { toast } = useToast();
  const setView = useAppStore((s) => s.setView);
  const setRoomSessionId = useInterviewUiStore((s) => s.setActiveInterviewId);

  // Data
  const [resumes, setResumes] = useState<ResumeSummaryDto[]>([]);
  const [jobs, setJobs] = useState<JobDescriptionDto[]>([]);
  const [sessions, setSessions] = useState<InterviewSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Setup form
  const [role, setRole] = useState("");
  const [seniority, setSeniority] = useState<string>("MID");
  const [mode, setMode] = useState<string>("TEXT");
  const [difficulty, setDifficulty] = useState<string>("MIXED");
  const [count, setCount] = useState<number>(INTERVIEW_LIMITS.DEFAULT_QUESTIONS);
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string>("none");

  // Active session + generation
  const [activeInterviewId, setActiveInterviewId] = useState<string | null>(null);
  const [activeInterview, setActiveInterview] = useState<InterviewDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genStage, setGenStage] = useState(0);
  const [genError, setGenError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Deletion
  const [deleteTarget, setDeleteTarget] = useState<InterviewSummaryDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  // -------------------------------------------------------------------------
  // Data fetching
  // -------------------------------------------------------------------------

  const fetchSessions = useCallback(async () => {
    const data = await apiRequest<InterviewListDto>({ url: "/api/interviews", method: "GET" });
    setSessions(data.interviews);
    return data.interviews;
  }, []);

  const fetchAll = useCallback(
    async (mode: "initial" | "refresh") => {
      if (mode === "initial") setLoading(true);
      else setRefreshing(true);
      try {
        const [resumeData, jobData] = await Promise.all([
          apiRequest<{ resumes: ResumeSummaryDto[] }>({ url: "/api/resumes", method: "GET" }),
          apiRequest<JobListDto>({ url: "/api/jobs", method: "GET" }),
        ]);
        setResumes(resumeData.resumes);
        setJobs(jobData.jobs);
        await fetchSessions();
      } catch (err) {
        toast({
          title: "Could not load generator data",
          description: errorMessage(err, "Please try again."),
          variant: "destructive",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchSessions, toast]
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

  // Auto-select the first parsed resume.
  useEffect(() => {
    if (!selectedResumeId) {
      const firstParsed = resumes.find((r) => r.status === "PARSED");
      if (firstParsed) setSelectedResumeId(firstParsed.id);
    }
  }, [resumes, selectedResumeId]);

  // Cycle the staged copy while generating.
  useEffect(() => {
    if (!generating) {
      setGenStage(0);
      return;
    }
    const id = setInterval(() => {
      setGenStage((stage) => (stage + 1) % GENERATION_STAGES.length);
    }, 1200);
    return () => clearInterval(id);
  }, [generating]);

  // -------------------------------------------------------------------------
  // Derived
  // -------------------------------------------------------------------------

  const parsedResumes = useMemo(
    () => resumes.filter((r) => r.status === "PARSED"),
    [resumes]
  );
  const selectedResume = resumes.find((r) => r.id === selectedResumeId) ?? null;
  const selectedSession = sessions.find((s) => s.id === activeInterviewId) ?? null;
  const canGenerate =
    role.trim().length >= INTERVIEW_LIMITS.MIN_ROLE_LENGTH && selectedResumeId !== null;

  // -------------------------------------------------------------------------
  // Mutations
  // -------------------------------------------------------------------------

  const openSession = useCallback(
    async (id: string) => {
      setActiveInterviewId(id);
      setDetailLoading(true);
      setGenError(null);
      try {
        const data = await apiRequest<{ interview: InterviewDto }>({
          url: `/api/interviews/${id}`,
          method: "GET",
        });
        setActiveInterview(data.interview);
      } catch (err) {
        toast({
          title: "Could not load the session",
          description: errorMessage(err, "Please try again."),
          variant: "destructive",
        });
        setActiveInterview(null);
        setActiveInterviewId(null);
      } finally {
        setDetailLoading(false);
      }
    },
    [toast]
  );

  const generateFor = useCallback(
    async (interviewId: string) => {
      setGenError(null);
      setGenerating(true);
      try {
        const data = await apiRequest<{ interview: InterviewDto; engine: string }>({
          url: `/api/interviews/${interviewId}/questions/generate`,
          method: "POST",
          timeout: 60000,
        });
        setActiveInterview(data.interview);
        setActiveInterviewId(interviewId);
        toast({
          title: `${data.interview.questions.length} questions generated`,
          description: "Each question carries its scoring rubric.",
        });
        void fetchSessions();
      } catch (err) {
        const message = errorMessage(err, "Could not generate questions.");
        setGenError(message);
        toast({ title: "Generation failed", description: message, variant: "destructive" });
      } finally {
        setGenerating(false);
      }
    },
    [fetchSessions, toast]
  );

  const createAndGenerate = useCallback(async () => {
    setFormError(null);
    const trimmedRole = role.trim();
    if (trimmedRole.length < INTERVIEW_LIMITS.MIN_ROLE_LENGTH) {
      setFormError("Enter a target role (at least 2 characters).");
      return;
    }
    if (!selectedResumeId) {
      setFormError("Select a parsed resume — questions are personalized from its skills.");
      return;
    }
    setGenerating(true);
    try {
      const created = await apiRequest<{ interview: InterviewSummaryDto }>({
        url: "/api/interviews",
        method: "POST",
        data: {
          role: trimmedRole,
          seniority: seniority === "none" ? undefined : seniority,
          mode,
          difficulty,
          questionCount: count,
          resumeId: selectedResumeId,
          ...(selectedJobId !== "none" ? { jobId: selectedJobId } : {}),
        },
        timeout: 30000,
      });
      await generateFor(created.interview.id);
      setSessions((prev) => [
        { ...created.interview, generatedCount: created.interview.questionCount },
        ...prev,
      ]);
    } catch (err) {
      const message = errorMessage(err, "Could not create the session.");
      setFormError(message);
      toast({ title: "Session setup failed", description: message, variant: "destructive" });
    } finally {
      setGenerating(false);
    }
  }, [
    count,
    difficulty,
    generateFor,
    mode,
    role,
    selectedJobId,
    selectedResumeId,
    seniority,
    toast,
  ]);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest({ url: `/api/interviews/${deleteTarget.id}`, method: "DELETE" });
      setSessions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      if (activeInterviewId === deleteTarget.id) {
        setActiveInterview(null);
        setActiveInterviewId(null);
      }
      toast({ title: "Session deleted" });
    } catch (err) {
      toast({
        title: "Could not delete the session",
        description: errorMessage(err, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }, [activeInterviewId, deleteTarget, toast]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="Interview Studio"
        title="Question Generator"
        description="Configure a session — questions are personalized from your resume's skills, the target role and optional job targeting, each with a scoring rubric."
        action={
          <Button
            variant="outline"
            size="sm"
            className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
            onClick={() => void fetchAll("refresh")}
            disabled={refreshing}
            aria-label="Refresh sessions"
          >
            <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
            Refresh
          </Button>
        }
      />

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-6 lg:col-span-2">
            <Skeleton className="h-80 w-full rounded-2xl bg-white/[0.04]" />
            <Skeleton className="h-40 w-full rounded-2xl bg-white/[0.04]" />
          </div>
          <div className="space-y-6 lg:col-span-3">
            <Skeleton className="h-24 w-full rounded-2xl bg-white/[0.04]" />
            <Skeleton className="h-96 w-full rounded-2xl bg-white/[0.04]" />
          </div>
        </div>
      ) : parsedResumes.length === 0 ? (
        <GlassCard className="p-6">
          <EmptyHint
            icon={FileText}
            title="No parsed resume yet"
            hint="Questions are personalized from your resume's skills and experience — parse one first."
          />
          <div className="mt-4 flex justify-center">
            <Button
              size="sm"
              className="min-h-[40px] bg-violet-600 text-white hover:bg-violet-500"
              onClick={() => setView("resume-analyzer")}
            >
              <FileText aria-hidden="true" className="size-4" />
              Go to Resume Analyzer
            </Button>
          </div>
        </GlassCard>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5 lg:items-start">
          {/* ------------------------------------------------ left column ---- */}
          <div className="space-y-6 lg:col-span-2">
            {/* Session setup */}
            <GlassCard accent="violet" className="p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
                  <ListChecks aria-hidden="true" className="size-4 text-violet-300" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                    Session setup
                  </h3>
                  <p className="text-xs text-slate-500">
                    Personalization sources and calibration
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-4 border-t border-white/[0.06] pt-5">
                <div className="space-y-1.5">
                  <Label htmlFor="session-role" className="text-xs text-slate-400">
                    Target role <span className="text-rose-400">*</span>
                  </Label>
                  <Input
                    id="session-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="Frontend Engineer"
                    maxLength={INTERVIEW_LIMITS.MAX_ROLE_LENGTH}
                    className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100 placeholder:text-slate-600"
                    disabled={generating}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="session-seniority" className="text-xs text-slate-400">
                      Seniority
                    </Label>
                    <Select value={seniority} onValueChange={setSeniority} disabled={generating}>
                      <SelectTrigger
                        id="session-seniority"
                        className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100"
                        aria-label="Seniority level"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-white/10 bg-[#0B1120] text-slate-200">
                        {SENIORITY_LEVELS.map((level) => (
                          <SelectItem key={level} value={level}>
                            {SENIORITY_LABELS[level]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="session-mode" className="text-xs text-slate-400">
                      Practice mode
                    </Label>
                    <Select value={mode} onValueChange={setMode} disabled={generating}>
                      <SelectTrigger
                        id="session-mode"
                        className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100"
                        aria-label="Practice mode"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-white/10 bg-[#0B1120] text-slate-200">
                        {INTERVIEW_MODES.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m === "TEXT" ? "Text" : "Voice"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="session-difficulty" className="text-xs text-slate-400">
                      Difficulty
                    </Label>
                    <Select value={difficulty} onValueChange={setDifficulty} disabled={generating}>
                      <SelectTrigger
                        id="session-difficulty"
                        className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100"
                        aria-label="Difficulty"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-white/10 bg-[#0B1120] text-slate-200">
                        {INTERVIEW_DIFFICULTIES.map((d) => (
                          <SelectItem key={d} value={d}>
                            {DIFFICULTY_LABELS[d]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="session-count" className="text-xs text-slate-400">
                      Questions
                    </Label>
                    <Select
                      value={String(count)}
                      onValueChange={(value) => setCount(Number(value))}
                      disabled={generating}
                    >
                      <SelectTrigger
                        id="session-count"
                        className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100"
                        aria-label="Question count"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-white/10 bg-[#0B1120] text-slate-200">
                        {COUNT_OPTIONS.map((option) => (
                          <SelectItem key={option} value={String(option)}>
                            {option} questions
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="session-resume" className="text-xs text-slate-400">
                    Resume <span className="text-rose-400">*</span>
                  </Label>
                  <Select
                    value={selectedResumeId ?? undefined}
                    onValueChange={setSelectedResumeId}
                    disabled={generating}
                  >
                    <SelectTrigger
                      id="session-resume"
                      className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100"
                      aria-label="Resume source"
                    >
                      <SelectValue placeholder="Select a parsed resume" />
                    </SelectTrigger>
                    <SelectContent className="border-white/10 bg-[#0B1120] text-slate-200">
                      {parsedResumes.map((resume) => (
                        <SelectItem key={resume.id} value={resume.id}>
                          {resume.fileName} · {resume.skillCount} skills
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="session-job" className="text-xs text-slate-400">
                    Target a job post <span className="text-slate-600">(optional)</span>
                  </Label>
                  <Select
                    value={selectedJobId}
                    onValueChange={setSelectedJobId}
                    disabled={generating || jobs.length === 0}
                  >
                    <SelectTrigger
                      id="session-job"
                      className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100"
                      aria-label="Target job post"
                    >
                      <SelectValue placeholder={jobs.length === 0 ? "No saved jobs" : "No job targeting"} />
                    </SelectTrigger>
                    <SelectContent className="border-white/10 bg-[#0B1120] text-slate-200">
                      <SelectItem value="none">No job targeting</SelectItem>
                      {jobs.map((job) => (
                        <SelectItem key={job.id} value={job.id}>
                          {job.title}
                          {job.company ? ` @ ${job.company}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {formError ? (
                  <Alert variant="destructive" className="border-rose-400/25 bg-rose-400/10">
                    <AlertTriangle aria-hidden="true" className="size-4 text-rose-300" />
                    <AlertDescription className="text-xs text-rose-200">
                      {formError}
                    </AlertDescription>
                  </Alert>
                ) : null}

                <Button
                  className="min-h-[44px] w-full bg-violet-600 text-white hover:bg-violet-500"
                  onClick={() => void createAndGenerate()}
                  disabled={generating || !canGenerate}
                >
                  {generating ? (
                    <>
                      <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                      Generating…
                    </>
                  ) : (
                    <>
                      <Sparkles aria-hidden="true" className="size-4" />
                      Create session & generate
                    </>
                  )}
                </Button>
              </div>
            </GlassCard>

            {/* Sessions list */}
            <GlassCard className="p-6">
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">Sessions</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {sessions.length} saved · reused later in the Interview Room
              </p>
              <div className="custom-scrollbar mt-4 max-h-96 space-y-2 overflow-y-auto pr-1">
                {sessions.length === 0 ? (
                  <EmptyHint
                    icon={ListChecks}
                    title="No sessions yet"
                    hint="Configure the setup above and generate your first question set."
                  />
                ) : (
                  sessions.map((session) => {
                    const active = session.id === activeInterviewId;
                    return (
                      <div
                        key={session.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={active}
                        onClick={() => void openSession(session.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            void openSession(session.id);
                          }
                        }}
                        className={cn(
                          "group flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3 transition-colors",
                          active
                            ? "border-violet-400/40 bg-violet-500/10"
                            : "border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.05]"
                        )}
                      >
                        <div className="min-w-0">
                          <p
                            className={cn(
                              "truncate text-sm font-medium",
                              active ? "text-violet-200" : "text-slate-200"
                            )}
                          >
                            {session.role}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span>{DIFFICULTY_LABELS[session.difficulty] ?? session.difficulty}</span>
                            <span>·</span>
                            <span>
                              {session.generatedCount}/{session.questionCount} questions
                            </span>
                            <span>·</span>
                            <span>{formatRelative(session.createdAt)}</span>
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 shrink-0 text-slate-500 opacity-0 transition-opacity hover:bg-rose-400/10 hover:text-rose-300 focus-visible:opacity-100 group-hover:opacity-100"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(session);
                          }}
                          disabled={deleting}
                          aria-label={`Delete session ${session.role}`}
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            </GlassCard>
          </div>

          {/* ----------------------------------------------- right column ---- */}
          <div className="space-y-6 lg:col-span-3">
            {/* Active session panel */}
            <GlassCard accent="violet" className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
                    <BrainCircuit aria-hidden="true" className="size-4 text-violet-300" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                      {activeInterview ? activeInterview.role : "Question set"}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {activeInterview
                        ? `${DIFFICULTY_LABELS[activeInterview.difficulty] ?? activeInterview.difficulty} · ${activeInterview.mode === "VOICE" ? "Voice" : "Text"} · ${activeInterview.questions.length} questions`
                        : "Create a session to see its personalized set"}
                    </p>
                  </div>
                </div>
                {activeInterview ? (
                  <div className="flex items-center gap-2">
                    <EngineBadge engine={activeInterview.questions[0]?.generationModel ?? null} />
                    {activeInterview.status === "COMPLETED" ? (
                      <Button
                        size="sm"
                        className="min-h-[36px] bg-blue-600 text-white hover:bg-blue-500"
                        onClick={() => {
                          setRoomSessionId(activeInterview.id);
                          setView("interview-room");
                        }}
                      >
                        View report
                        <ArrowRight aria-hidden="true" className="size-3.5" />
                      </Button>
                    ) : activeInterview.questions.length > 0 ? (
                      <Button
                        size="sm"
                        className="min-h-[36px] bg-blue-600 text-white hover:bg-blue-500"
                        onClick={() => {
                          setRoomSessionId(activeInterview.id);
                          setView("interview-room");
                        }}
                        aria-label="Start the interview in the room"
                      >
                        Start interview
                        <ArrowRight aria-hidden="true" className="size-3.5" />
                      </Button>
                    ) : null}
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
                      onClick={() => void generateFor(activeInterview.id)}
                      disabled={
                        generating ||
                        activeInterview.status === "IN_PROGRESS" ||
                        activeInterview.status === "COMPLETED"
                      }
                      aria-label="Regenerate question set"
                    >
                      <RefreshCw className={cn("size-4", generating && "animate-spin")} />
                      Regenerate
                    </Button>
                  </div>
                ) : null}
              </div>

              {activeInterview ? (
                <div className="mt-4 grid gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-slate-500">
                      Resume source
                    </p>
                    <p className="mt-1 truncate text-sm font-medium text-slate-200">
                      {activeInterview.resumeFileName ?? "None"}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {selectedSession
                        ? `${selectedSession.generatedCount} generated`
                        : `${activeInterview.questions.length} generated`}
                    </p>
                  </div>
                  <div className="min-w-0 sm:border-l sm:border-white/[0.06] sm:pl-3">
                    <p className="text-[11px] uppercase tracking-wider text-slate-500">
                      Job targeting
                    </p>
                    <p className="mt-1 truncate text-sm font-medium text-slate-200">
                      {activeInterview.jobTitle ?? "None"}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {activeInterview.seniority
                        ? `${SENIORITY_LABELS[activeInterview.seniority] ?? activeInterview.seniority} level`
                        : "Seniority not set"}
                    </p>
                  </div>
                </div>
              ) : null}

              {genError ? (
                <Alert variant="destructive" className="mt-4 border-rose-400/25 bg-rose-400/10">
                  <AlertTriangle aria-hidden="true" className="size-4 text-rose-300" />
                  <AlertTitle className="text-sm text-rose-200">Generation failed</AlertTitle>
                  <AlertDescription className="text-xs text-rose-200/80">
                    {genError}
                  </AlertDescription>
                </Alert>
              ) : null}

              {generating ? (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-violet-400/25 bg-violet-500/10 p-4">
                  <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin text-violet-300" />
                  <div>
                    <p className="text-sm font-medium text-violet-200">
                      Building your question set…
                    </p>
                    <p className="text-xs text-violet-300/70">{GENERATION_STAGES[genStage]}</p>
                  </div>
                </div>
              ) : null}
            </GlassCard>

            {/* Question set */}
            <GlassCard className="p-6">
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                Question set
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Expand a question to see the rubric a strong answer should hit.
              </p>
              <div className="custom-scrollbar mt-4 max-h-[560px] space-y-3 overflow-y-auto pr-1">
                {detailLoading ? (
                  <SkeletonList rows={4} />
                ) : activeInterview && activeInterview.questions.length > 0 ? (
                  activeInterview.questions.map((question) => (
                    <QuestionCard key={question.id} question={question} />
                  ))
                ) : (
                  <EmptyHint
                    icon={ListChecks}
                    title={activeInterview ? "No questions generated yet" : "No session selected"}
                    hint={
                      activeInterview
                        ? "Use Regenerate above to build the set."
                        : "Pick a session on the left or create a new one."
                    }
                  />
                )}
              </div>
            </GlassCard>
          </div>
        </div>
      )}

      {/* Delete session confirm */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="border-white/10 bg-[#0B1120] text-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this session?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-400">
              “{deleteTarget?.role}” and its {deleteTarget?.generatedCount ?? 0} generated
              questions will be removed. This does not affect your resumes or job posts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-white/10 bg-transparent text-slate-300 hover:bg-white/[0.06] hover:text-slate-100">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-500"
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              disabled={deleting}
            >
              {deleting ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Trash2 aria-hidden="true" className="size-4" />
              )}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
