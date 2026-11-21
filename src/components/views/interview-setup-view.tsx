"use client";

// ============================================================================
// CareerPilot AI — Interview Setup View (Phase 5, ACTIVE)
// ============================================================================
// REAL view backed by the interviews endpoints: configure the adaptive text
// interview (role, seniority, difficulty, count + personalization sources),
// create the session, generate its personalized question set and jump
// straight into the Interview Room. Existing sessions can be resumed,
// reviewed or reported from here too.
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  FileText,
  Gauge,
  Info,
  ListChecks,
  Loader2,
  MessagesSquare,
  Mic,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { ApiClientError, apiRequest } from "@/lib/http";
import {
  INTERVIEW_DIFFICULTIES,
  INTERVIEW_LIMITS,
  SENIORITY_LEVELS,
  type InterviewDto,
  type InterviewListDto,
  type InterviewMode,
  type InterviewStatus,
  type InterviewSummaryDto,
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
import { Alert, AlertDescription } from "@/components/ui/alert";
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

const STATUS_BADGE: Record<InterviewStatus, { label: string; className: string }> = {
  CREATED: { label: "Ready", className: "border-slate-400/25 bg-slate-400/10 text-slate-300" },
  IN_PROGRESS: { label: "In progress", className: "border-amber-400/25 bg-amber-400/10 text-amber-300" },
  COMPLETED: { label: "Completed", className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300" },
  ABANDONED: { label: "Abandoned", className: "border-rose-400/25 bg-rose-400/10 text-rose-300" },
};

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return "just now";
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const ROOM_STEPS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: MessagesSquare,
    title: "Answer one question at a time",
    text: "The interviewer asks in session order — type your answer at your own pace; a timer tracks it for your own reference.",
  },
  {
    icon: Gauge,
    title: "Every answer is scored",
    text: "Content, clarity, relevance and structure are scored against the question's rubric, with strengths and improvements.",
  },
  {
    icon: TrendingUp,
    title: "The interviewer adapts",
    text: "Strong answers raise the difficulty; struggling spots trigger focused follow-up questions on the weak skill.",
  },
  {
    icon: Target,
    title: "Finish for a full report",
    text: "Overall score, verdict, per-skill breakdown and the complete transcript with per-answer feedback.",
  },
];

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

const START_STAGES = [
  "Creating the session…",
  "Generating personalized questions…",
  "Attaching scoring rubrics…",
] as const;

export function InterviewSetupView() {
  const { toast } = useToast();
  const setView = useAppStore((s) => s.setView);
  const setActiveInterviewId = useInterviewUiStore((s) => s.setActiveInterviewId);

  // Data
  const [resumes, setResumes] = useState<ResumeSummaryDto[]>([]);
  const [jobs, setJobs] = useState<JobDescriptionDto[]>([]);
  const [sessions, setSessions] = useState<InterviewSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Setup form
  const [role, setRole] = useState("");
  const [seniority, setSeniority] = useState<string>("MID");
  const [difficulty, setDifficulty] = useState<string>("MIXED");
  const [mode, setMode] = useState<InterviewMode>("TEXT");
  const [count, setCount] = useState<number>(INTERVIEW_LIMITS.DEFAULT_QUESTIONS);
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string>("none");

  // Creation flow
  const [starting, setStarting] = useState(false);
  const [startStage, setStartStage] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  // Deletion
  const [deleteTarget, setDeleteTarget] = useState<InterviewSummaryDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  // -------------------------------------------------------------------------
  // Data fetching
  // -------------------------------------------------------------------------

  const fetchAll = useCallback(
    async (mode: "initial" | "refresh") => {
      if (mode === "initial") setLoading(true);
      else setRefreshing(true);
      try {
        const [resumeData, jobData, interviewData] = await Promise.all([
          apiRequest<{ resumes: ResumeSummaryDto[] }>({ url: "/api/resumes", method: "GET" }),
          apiRequest<JobListDto>({ url: "/api/jobs", method: "GET" }),
          apiRequest<InterviewListDto>({ url: "/api/interviews", method: "GET" }),
        ]);
        setResumes(resumeData.resumes);
        setJobs(jobData.jobs);
        setSessions(interviewData.interviews);
      } catch (err) {
        toast({
          title: "Could not load setup data",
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

  // Auto-select the first parsed resume.
  useEffect(() => {
    if (!selectedResumeId) {
      const firstParsed = resumes.find((r) => r.status === "PARSED");
      if (firstParsed) setSelectedResumeId(firstParsed.id);
    }
  }, [resumes, selectedResumeId]);

  // Cycle the staged copy while starting.
  useEffect(() => {
    if (!starting) {
      setStartStage(0);
      return;
    }
    const id = setInterval(() => {
      setStartStage((stage) => (stage + 1) % START_STAGES.length);
    }, 1400);
    return () => clearInterval(id);
  }, [starting]);

  // -------------------------------------------------------------------------
  // Derived
  // -------------------------------------------------------------------------

  const parsedResumes = useMemo(
    () => resumes.filter((r) => r.status === "PARSED"),
    [resumes]
  );
  const canStart =
    role.trim().length >= INTERVIEW_LIMITS.MIN_ROLE_LENGTH && selectedResumeId !== null;

  const liveSessions = useMemo(
    () => sessions.filter((s) => s.status !== "ABANDONED"),
    [sessions]
  );

  // -------------------------------------------------------------------------
  // Mutations
  // -------------------------------------------------------------------------

  const enterRoom = useCallback(
    (interviewId: string) => {
      setActiveInterviewId(interviewId);
      setView("interview-room");
    },
    [setActiveInterviewId, setView]
  );

  const createAndEnterRoom = useCallback(async () => {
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
    setStarting(true);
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
      // Generate the personalized question set before entering the room.
      await apiRequest<{ interview: InterviewDto; engine: string }>({
        url: `/api/interviews/${created.interview.id}/questions/generate`,
        method: "POST",
        timeout: 60000,
      });
      toast({
        title: "Session ready",
        description: "Question set generated — the interviewer is waiting for you.",
      });
      void fetchAll("refresh");
      enterRoom(created.interview.id);
    } catch (err) {
      const message = errorMessage(err, "Could not start the session.");
      setFormError(message);
      toast({ title: "Session setup failed", description: message, variant: "destructive" });
    } finally {
      setStarting(false);
    }
  }, [count, difficulty, enterRoom, fetchAll, mode, role, selectedJobId, selectedResumeId, seniority, toast]);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest({ url: `/api/interviews/${deleteTarget.id}`, method: "DELETE" });
      setSessions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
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
  }, [deleteTarget, toast]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="Interview Studio"
        title="Interview Setup"
        description="Configure an adaptive interview — text or voice. Questions are personalized from your resume, and the interviewer adjusts difficulty and focus as you answer."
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
            <Skeleton className="h-96 w-full rounded-2xl bg-white/[0.04]" />
          </div>
          <div className="space-y-6 lg:col-span-3">
            <Skeleton className="h-40 w-full rounded-2xl bg-white/[0.04]" />
            <Skeleton className="h-64 w-full rounded-2xl bg-white/[0.04]" />
          </div>
        </div>
      ) : parsedResumes.length === 0 ? (
        <GlassCard className="p-6">
          <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-white/10 px-6 py-8 text-center">
            <FileText aria-hidden="true" className="size-6 text-slate-600" />
            <p className="text-sm font-medium text-slate-300">No parsed resume yet</p>
            <p className="max-w-xs text-xs leading-relaxed text-slate-500">
              The interviewer personalizes questions from your resume&apos;s skills and
              experience — parse one first.
            </p>
          </div>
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
            <GlassCard accent="blue" className="p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-blue-400/25 bg-blue-500/10">
                  <MessagesSquare aria-hidden="true" className="size-4 text-blue-300" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                    New interview session
                  </h3>
                  <p className="text-xs text-slate-500">
                    Text mode · adaptive difficulty · rubric scoring
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-4 border-t border-white/[0.06] pt-5">
                <div className="space-y-1.5">
                  <Label htmlFor="interview-role" className="text-xs text-slate-400">
                    Target role <span className="text-rose-400">*</span>
                  </Label>
                  <Input
                    id="interview-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="Frontend Engineer"
                    maxLength={INTERVIEW_LIMITS.MAX_ROLE_LENGTH}
                    className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100 placeholder:text-slate-600"
                    disabled={starting}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="interview-seniority" className="text-xs text-slate-400">
                      Seniority
                    </Label>
                    <Select value={seniority} onValueChange={setSeniority} disabled={starting}>
                      <SelectTrigger
                        id="interview-seniority"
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
                    <Label htmlFor="interview-difficulty" className="text-xs text-slate-400">
                      Starting difficulty
                    </Label>
                    <Select value={difficulty} onValueChange={setDifficulty} disabled={starting}>
                      <SelectTrigger
                        id="interview-difficulty"
                        className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100"
                        aria-label="Starting difficulty"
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
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="interview-count" className="text-xs text-slate-400">
                    Questions
                  </Label>
                  <Select
                    value={String(count)}
                    onValueChange={(value) => setCount(Number(value))}
                    disabled={starting}
                  >
                    <SelectTrigger
                      id="interview-count"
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

                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-400">Interview mode</Label>
                  <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Interview mode">
                    {(
                      [
                        {
                          value: "TEXT" as InterviewMode,
                          icon: MessagesSquare,
                          title: "Text",
                          hint: "Type your answers",
                        },
                        {
                          value: "VOICE" as InterviewMode,
                          icon: Mic,
                          title: "Voice",
                          hint: "Speak, get transcribed + scored",
                        },
                      ] as const
                    ).map((option) => {
                      const Icon = option.icon;
                      const selected = mode === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setMode(option.value)}
                          disabled={starting}
                          className={cn(
                            "flex min-h-[64px] flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors",
                            selected
                              ? "border-violet-400/40 bg-violet-500/[0.10]"
                              : "border-white/[0.08] bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]"
                          )}
                        >
                          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                            <Icon
                              aria-hidden="true"
                              className={cn("size-3.5", selected ? "text-violet-300" : "text-slate-500")}
                            />
                            {option.title}
                          </span>
                          <span className="text-[11px] leading-snug text-slate-500">{option.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                  {mode === "VOICE" ? (
                    <p className="flex items-start gap-2 text-[11px] leading-relaxed text-violet-300/80">
                      <Mic aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
                      Voice sessions record your microphone, transcribe each answer, score it and
                      analyze your delivery. You can always fall back to typing inside the room.
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="interview-resume" className="text-xs text-slate-400">
                    Resume <span className="text-rose-400">*</span>
                  </Label>
                  <Select
                    value={selectedResumeId ?? undefined}
                    onValueChange={setSelectedResumeId}
                    disabled={starting}
                  >
                    <SelectTrigger
                      id="interview-resume"
                      className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100"
                      aria-label="Resume source"
                    >
                      <SelectValue placeholder="Select a parsed resume" />
                    </SelectTrigger>
                    <SelectContent className="border-white/10 bg-[#0B1120] text-slate-200">
                      {parsedResumes.map((resume) => (
                        <SelectItem key={resume.id} value={resume.id}>
                          {resume.fileName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="interview-job" className="text-xs text-slate-400">
                    Target a job post <span className="text-slate-600">(optional)</span>
                  </Label>
                  <Select
                    value={selectedJobId}
                    onValueChange={setSelectedJobId}
                    disabled={starting || jobs.length === 0}
                  >
                    <SelectTrigger
                      id="interview-job"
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
                  className="min-h-[44px] w-full bg-blue-600 text-white shadow-lg shadow-blue-600/20 hover:bg-blue-500"
                  onClick={() => void createAndEnterRoom()}
                  disabled={starting || !canStart}
                >
                  {starting ? (
                    <>
                      <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                      Preparing…
                    </>
                  ) : (
                    <>
                      <MessagesSquare aria-hidden="true" className="size-4" />
                      Create session & enter room
                    </>
                  )}
                </Button>

                <p className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-500">
                  <Info aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
                  Questions are generated from your parsed resume — the room evaluates every answer
                  against its rubric and adapts the next question.
                </p>
              </div>
            </GlassCard>
          </div>

          {/* ----------------------------------------------- right column ---- */}
          <div className="space-y-6 lg:col-span-3">
            {/* How the room works */}
            <GlassCard accent="violet" className="p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
                  <BrainCircuit aria-hidden="true" className="size-4 text-violet-300" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                    How the adaptive room works
                  </h3>
                  <p className="text-xs text-slate-500">
                    A closed loop between your answers and the interviewer&apos;s next move
                  </p>
                </div>
              </div>
              <div className="mt-5 grid gap-4 border-t border-white/[0.06] pt-5 sm:grid-cols-2">
                {ROOM_STEPS.map((step) => {
                  const Icon = step.icon;
                  return (
                    <div
                      key={step.title}
                      className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4"
                    >
                      <div className="flex items-center gap-2">
                        <Icon aria-hidden="true" className="size-4 text-violet-300" />
                        <p className="text-sm font-medium text-slate-200">{step.title}</p>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-500">{step.text}</p>
                    </div>
                  );
                })}
              </div>
            </GlassCard>

            {/* Sessions list */}
            <GlassCard className="p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                    Your sessions
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {liveSessions.length} saved · resume, review or open the report
                  </p>
                </div>
              </div>
              <div className="custom-scrollbar mt-4 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {liveSessions.length === 0 ? (
                  <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-white/10 px-6 py-8 text-center">
                    <ListChecks aria-hidden="true" className="size-6 text-slate-600" />
                    <p className="text-sm font-medium text-slate-300">No sessions yet</p>
                    <p className="max-w-xs text-xs leading-relaxed text-slate-500">
                      Configure the setup on the left and enter your first interview room.
                    </p>
                  </div>
                ) : (
                  liveSessions.map((session) => {
                    const badge = STATUS_BADGE[session.status];
                    const actionable =
                      (session.status === "CREATED" || session.status === "IN_PROGRESS") &&
                      session.generatedCount > 0;
                    return (
                      <div
                        key={session.id}
                        className="group flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition-colors hover:border-white/15 hover:bg-white/[0.05]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-medium text-slate-200">
                              {session.role}
                            </p>
                            <span
                              className={cn(
                                "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
                                badge.className
                              )}
                            >
                              {badge.label}
                            </span>
                          </div>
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
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            size="sm"
                            className={cn(
                              "min-h-[36px]",
                              actionable
                                ? "bg-blue-600 text-white hover:bg-blue-500"
                                : "border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
                            )}
                            variant={actionable ? "default" : "outline"}
                            onClick={() => enterRoom(session.id)}
                            aria-label={`Open ${session.role} in the interview room`}
                          >
                            {session.status === "COMPLETED" ? (
                              "View report"
                            ) : actionable ? (
                              <>
                                {session.status === "CREATED" ? "Start interview" : "Resume"}
                                <ArrowRight aria-hidden="true" className="size-3.5" />
                              </>
                            ) : (
                              "Open"
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 shrink-0 text-slate-500 opacity-0 transition-opacity hover:bg-rose-400/10 hover:text-rose-300 focus-visible:opacity-100 group-hover:opacity-100"
                            onClick={() => setDeleteTarget(session)}
                            disabled={deleting}
                            aria-label={`Delete session ${session.role}`}
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })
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
