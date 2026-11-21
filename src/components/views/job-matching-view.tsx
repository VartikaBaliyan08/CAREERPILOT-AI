"use client";

// ============================================================================
// CareerPilot AI — Job Matching & Skill Gap View (Phase 3, ACTIVE)
// ============================================================================
// REAL view backed by the jobs/matches endpoints: save job descriptions
// (demand-side skills extracted automatically), pick a parsed resume, run
// the lexical match engine and read the fit report — overall score, keyword/
// semantic sub-scores, matched vs. missing skill gap and prioritized
// improvement suggestions. Match history persists per resume/job pair.
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronRight,
  CircleSlash,
  FileText,
  Gauge,
  ListChecks,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  X,
  type LucideIcon,
} from "lucide-react";
import { ApiClientError, apiRequest } from "@/lib/http";
import {
  JOB_LIMITS,
  type JobDescriptionDto,
  type JobListDto,
  type JobSkillDemand,
  type MatchDto,
  type MatchListDto,
  type MatchRunDto,
} from "@/lib/services/jobs";
import {
  RESUME_STATUSES,
  type ResumeStatus,
  type ResumeSummaryDto,
} from "@/lib/services/resumes";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAppStore } from "@/stores/app-store";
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
import { Textarea } from "@/components/ui/textarea";

// ---------------------------------------------------------------------------
// Constants + helpers
// ---------------------------------------------------------------------------

const MATCH_STAGES = [
  "Reading both documents…",
  "Extracting demanded skills…",
  "Scoring keyword coverage…",
  "Computing text similarity…",
] as const;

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

type ScoreBand = "high" | "mid" | "low";

function scoreBand(score: number | null): ScoreBand {
  if (score === null) return "low";
  if (score >= 75) return "high";
  if (score >= 50) return "mid";
  return "low";
}

const BAND_CLASSES: Record<ScoreBand, { text: string; stroke: string; bg: string; border: string }> = {
  high: {
    text: "text-emerald-300",
    stroke: "stroke-emerald-400",
    bg: "bg-emerald-400/10",
    border: "border-emerald-400/25",
  },
  mid: {
    text: "text-amber-300",
    stroke: "stroke-amber-400",
    bg: "bg-amber-400/10",
    border: "border-amber-400/25",
  },
  low: {
    text: "text-rose-300",
    stroke: "stroke-rose-400",
    bg: "bg-rose-400/10",
    border: "border-rose-400/25",
  },
};

const RESUME_STATUS_CONFIG: Record<
  ResumeStatus,
  { label: string; dot: string; text: string; border: string; bg: string }
> = {
  PARSED: {
    label: "Parsed",
    dot: "bg-emerald-400",
    text: "text-emerald-300",
    border: "border-emerald-400/25",
    bg: "bg-emerald-400/10",
  },
  PARSING: {
    label: "Parsing",
    dot: "bg-amber-400 animate-pulse",
    text: "text-amber-300",
    border: "border-amber-400/25",
    bg: "bg-amber-400/10",
  },
  FAILED: {
    label: "Failed",
    dot: "bg-rose-400",
    text: "text-rose-300",
    border: "border-rose-400/25",
    bg: "bg-rose-400/10",
  },
  UPLOADED: {
    label: "Uploaded",
    dot: "bg-slate-400",
    text: "text-slate-300",
    border: "border-white/10",
    bg: "bg-white/[0.04]",
  },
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
      {heuristic ? "Lexical engine (dev fallback)" : "AI-assisted"}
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

function ScoreRing({ score }: { score: number | null }) {
  const band = scoreBand(score);
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score ?? 0));
  const offset = circumference * (1 - clamped / 100);
  return (
    <div className="relative size-[128px] shrink-0" role="img" aria-label={`Match score ${Math.round(clamped)} out of 100`}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          strokeWidth="10"
          className="stroke-white/10"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn(
            "transition-[stroke-dashoffset] duration-700 ease-out",
            BAND_CLASSES[band].stroke
          )}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn("text-2xl font-bold tabular-nums", BAND_CLASSES[band].text)}>
          {Math.round(clamped)}
        </span>
        <span className="text-[10px] uppercase tracking-wider text-slate-500">/ 100 fit</span>
      </div>
    </div>
  );
}

function SubScoreBar({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number | null;
  icon: LucideIcon;
}) {
  const clamped = Math.max(0, Math.min(100, value ?? 0));
  const band = scoreBand(value);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 text-slate-400">
          <Icon aria-hidden="true" className="size-3.5" />
          {label}
        </span>
        <span className={cn("font-semibold tabular-nums", BAND_CLASSES[band].text)}>
          {value === null ? "—" : `${Math.round(value)}%`}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-700 ease-out",
            band === "high" ? "bg-emerald-400/80" : band === "mid" ? "bg-amber-400/80" : "bg-rose-400/80"
          )}
          style={{ width: `${value === null ? 0 : clamped}%` }}
        />
      </div>
    </div>
  );
}

function SkillChip({
  name,
  variant,
}: {
  name: string;
  variant: "matched" | "missing" | "extra";
}) {
  const config = {
    matched: {
      icon: CheckCircle2,
      className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
    },
    missing: {
      icon: X,
      className: "border-rose-400/25 bg-rose-400/10 text-rose-300",
    },
    extra: {
      icon: CircleSlash,
      className: "border-white/10 bg-white/[0.04] text-slate-400",
    },
  }[variant];
  const Icon = config.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        config.className
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {name}
    </span>
  );
}

function ResumeStatusChip({ status, className }: { status: ResumeStatus; className?: string }) {
  const config = RESUME_STATUS_CONFIG[status];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        config.border,
        config.bg,
        config.text,
        className
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", config.dot)} />
      {config.label}
    </span>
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

export function JobMatchingView() {
  const { toast } = useToast();
  const setView = useAppStore((s) => s.setView);

  // Data
  const [resumes, setResumes] = useState<ResumeSummaryDto[]>([]);
  const [jobs, setJobs] = useState<JobDescriptionDto[]>([]);
  const [matches, setMatches] = useState<MatchDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Selections
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(null);

  // Create-job form
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [location, setLocation] = useState("");
  const [employmentType, setEmploymentType] = useState<string>("none");
  const [jobText, setJobText] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Matching
  const [matching, setMatching] = useState(false);
  const [matchStage, setMatchStage] = useState(0);
  const [result, setResult] = useState<(MatchRunDto & { suggestions: string[] }) | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);

  // Deletions
  const [jobDeleteTarget, setJobDeleteTarget] = useState<JobDescriptionDto | null>(null);
  const [deletingJob, setDeletingJob] = useState(false);
  const [matchDeleteTarget, setMatchDeleteTarget] = useState<MatchDto | null>(null);
  const [deletingMatch, setDeletingMatch] = useState(false);

  // -------------------------------------------------------------------------
  // Data fetching
  // -------------------------------------------------------------------------

  const fetchAll = useCallback(
    async (mode: "initial" | "refresh") => {
      if (mode === "initial") setLoading(true);
      else setRefreshing(true);
      try {
        const [resumeData, jobData, matchData] = await Promise.all([
          apiRequest<{ resumes: ResumeSummaryDto[] }>({ url: "/api/resumes", method: "GET" }),
          apiRequest<JobListDto>({ url: "/api/jobs", method: "GET" }),
          apiRequest<MatchListDto>({ url: "/api/matches", method: "GET" }),
        ]);
        setResumes(resumeData.resumes);
        setJobs(jobData.jobs);
        setMatches(matchData.matches);
      } catch (err) {
        toast({
          title: "Could not load matching data",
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

  // Cycle the staged copy while a match runs.
  useEffect(() => {
    if (!matching) {
      setMatchStage(0);
      return;
    }
    const id = setInterval(() => {
      setMatchStage((stage) => (stage + 1) % MATCH_STAGES.length);
    }, 1200);
    return () => clearInterval(id);
  }, [matching]);

  // -------------------------------------------------------------------------
  // Derived
  // -------------------------------------------------------------------------

  const parsedResumes = useMemo(
    () => resumes.filter((r) => r.status === "PARSED"),
    [resumes]
  );
  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) ?? null,
    [jobs, selectedJobId]
  );
  const selectedResume = useMemo(
    () => resumes.find((r) => r.id === selectedResumeId) ?? null,
    [resumes, selectedResumeId]
  );
  const canRunMatch = Boolean(selectedJob && selectedResume && selectedResume.status === "PARSED");

  // Auto-select the first parsed resume once loaded.
  useEffect(() => {
    if (!selectedResumeId && parsedResumes.length > 0) {
      setSelectedResumeId(parsedResumes[0].id);
    }
  }, [parsedResumes, selectedResumeId]);

  // -------------------------------------------------------------------------
  // Mutations
  // -------------------------------------------------------------------------

  const createJob = useCallback(async () => {
    setFormError(null);
    const trimmedTitle = title.trim();
    const trimmedText = jobText.trim();
    if (trimmedTitle.length < JOB_LIMITS.MIN_TITLE_LENGTH) {
      setFormError(`Job title must be at least ${JOB_LIMITS.MIN_TITLE_LENGTH} characters.`);
      return;
    }
    if (trimmedText.length < JOB_LIMITS.MIN_TEXT_LENGTH) {
      setFormError(
        `Job description must contain at least ${JOB_LIMITS.MIN_TEXT_LENGTH} characters — paste the full post for accurate matching.`
      );
      return;
    }
    if (trimmedText.length > JOB_LIMITS.MAX_TEXT_LENGTH) {
      setFormError(
        `Job description must not exceed ${JOB_LIMITS.MAX_TEXT_LENGTH.toLocaleString()} characters.`
      );
      return;
    }
    setCreating(true);
    try {
      const data = await apiRequest<{ job: JobDescriptionDto }>({
        url: "/api/jobs",
        method: "POST",
        data: {
          title: trimmedTitle,
          company: company.trim(),
          location: location.trim(),
          employmentType: employmentType === "none" ? undefined : employmentType,
          text: trimmedText,
        },
        timeout: 30000,
      });
      setJobs((prev) => [data.job, ...prev]);
      setSelectedJobId(data.job.id);
      setTitle("");
      setCompany("");
      setLocation("");
      setEmploymentType("none");
      setJobText("");
      setShowForm(false);
      toast({
        title: "Job description saved",
        description:
          data.job.skills && data.job.skills.length > 0
            ? `${data.job.skills.length} demanded skills extracted from the post.`
            : "No structured skills detected — matching still works on full text.",
      });
    } catch (err) {
      setFormError(errorMessage(err, "Could not save the job description."));
    } finally {
      setCreating(false);
    }
  }, [company, employmentType, jobText, location, title, toast]);

  const runMatch = useCallback(async () => {
    if (!selectedJob || !selectedResume) return;
    setMatchError(null);
    setMatching(true);
    try {
      const data = await apiRequest<
        MatchRunDto & { suggestions: string[] }
      >({
        url: `/api/jobs/${selectedJob.id}/match`,
        method: "POST",
        data: { resumeId: selectedResume.id },
        timeout: 60000,
      });
      setResult(data);
      toast({
        title: `Match report ready — ${Math.round(data.match.matchScore)}/100`,
        description: `${data.match.matchedSkills.length} matched · ${data.match.missingSkills.length} missing skills.`,
      });
      void fetchAll("refresh");
    } catch (err) {
      const message = errorMessage(err, "Could not run the match.");
      setMatchError(message);
      toast({ title: "Match failed", description: message, variant: "destructive" });
    } finally {
      setMatching(false);
    }
  }, [fetchAll, selectedJob, selectedResume, toast]);

  const confirmDeleteJob = useCallback(async () => {
    if (!jobDeleteTarget) return;
    setDeletingJob(true);
    try {
      await apiRequest({ url: `/api/jobs/${jobDeleteTarget.id}`, method: "DELETE" });
      setJobs((prev) => prev.filter((j) => j.id !== jobDeleteTarget.id));
      if (selectedJobId === jobDeleteTarget.id) {
        setSelectedJobId(null);
      }
      if (result?.match.jobId === jobDeleteTarget.id) {
        setResult(null);
      }
      setMatches((prev) => prev.filter((m) => m.jobId !== jobDeleteTarget.id));
      toast({ title: "Job description deleted" });
    } catch (err) {
      toast({
        title: "Could not delete the job",
        description: errorMessage(err, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setDeletingJob(false);
      setJobDeleteTarget(null);
    }
  }, [jobDeleteTarget, result, selectedJobId, toast]);

  const confirmDeleteMatch = useCallback(async () => {
    if (!matchDeleteTarget) return;
    setDeletingMatch(true);
    try {
      await apiRequest({ url: `/api/matches/${matchDeleteTarget.id}`, method: "DELETE" });
      setMatches((prev) => prev.filter((m) => m.id !== matchDeleteTarget.id));
      if (result?.match.id === matchDeleteTarget.id) {
        setResult(null);
      }
      toast({ title: "Match report deleted" });
    } catch (err) {
      toast({
        title: "Could not delete the match",
        description: errorMessage(err, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setDeletingMatch(false);
      setMatchDeleteTarget(null);
    }
  }, [matchDeleteTarget, result, toast]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="Resume Intelligence"
        title="Job Matching & Skill Gap"
        description="Save a job post, pick a parsed resume and get an instant fit report — overall score, keyword/semantic sub-scores, matched vs. missing skills and prioritized suggestions."
        action={
          <Button
            variant="outline"
            size="sm"
            className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
            onClick={() => void fetchAll("refresh")}
            disabled={refreshing}
            aria-label="Refresh jobs, resumes and matches"
          >
            <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
            Refresh
          </Button>
        }
      />

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-6 lg:col-span-2">
            <Skeleton className="h-64 w-full rounded-2xl bg-white/[0.04]" />
            <Skeleton className="h-48 w-full rounded-2xl bg-white/[0.04]" />
          </div>
          <div className="space-y-6 lg:col-span-3">
            <Skeleton className="h-40 w-full rounded-2xl bg-white/[0.04]" />
            <Skeleton className="h-72 w-full rounded-2xl bg-white/[0.04]" />
          </div>
        </div>
      ) : parsedResumes.length === 0 ? (
        <GlassCard className="p-6">
          <EmptyHint
            icon={FileText}
            title="No parsed resume yet"
            hint="Upload and parse a resume first — matching compares its extracted skills and text against the job post."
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
            {/* Add job card */}
            <GlassCard accent="violet" className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
                    <Briefcase aria-hidden="true" className="size-4 text-violet-300" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                      Job descriptions
                    </h3>
                    <p className="text-xs text-slate-500">
                      {jobs.length} saved{jobs.length === 1 ? "" : "s"} · paste the full post
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
                  onClick={() => setShowForm((v) => !v)}
                  aria-expanded={showForm}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {showForm ? "Close" : "Add job"}
                </Button>
              </div>

              {showForm ? (
                <div className="mt-5 space-y-4 border-t border-white/[0.06] pt-5">
                  <div className="space-y-1.5">
                    <Label htmlFor="job-title" className="text-xs text-slate-400">
                      Job title <span className="text-rose-400">*</span>
                    </Label>
                    <Input
                      id="job-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Senior Frontend Engineer"
                      maxLength={JOB_LIMITS.MAX_TITLE_LENGTH}
                      className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100 placeholder:text-slate-600"
                      disabled={creating}
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="job-company" className="text-xs text-slate-400">
                        Company
                      </Label>
                      <Input
                        id="job-company"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="Acme Inc."
                        maxLength={JOB_LIMITS.MAX_COMPANY_LENGTH}
                        className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100 placeholder:text-slate-600"
                        disabled={creating}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="job-location" className="text-xs text-slate-400">
                        Location
                      </Label>
                      <Input
                        id="job-location"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="Remote / Bengaluru"
                        maxLength={JOB_LIMITS.MAX_LOCATION_LENGTH}
                        className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100 placeholder:text-slate-600"
                        disabled={creating}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="job-type" className="text-xs text-slate-400">
                      Employment type
                    </Label>
                    <Select
                      value={employmentType}
                      onValueChange={setEmploymentType}
                      disabled={creating}
                    >
                      <SelectTrigger
                        id="job-type"
                        className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-100"
                        aria-label="Employment type"
                      >
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent className="border-white/10 bg-[#0B1120] text-slate-200">
                        <SelectItem value="none">Not specified</SelectItem>
                        <SelectItem value="FULL_TIME">Full-time</SelectItem>
                        <SelectItem value="PART_TIME">Part-time</SelectItem>
                        <SelectItem value="CONTRACT">Contract</SelectItem>
                        <SelectItem value="INTERNSHIP">Internship</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="job-text" className="text-xs text-slate-400">
                        Job description <span className="text-rose-400">*</span>
                      </Label>
                      <span
                        className={cn(
                          "text-[11px] tabular-nums",
                          jobText.trim().length >= JOB_LIMITS.MIN_TEXT_LENGTH
                            ? "text-slate-500"
                            : "text-amber-400"
                        )}
                      >
                        {jobText.trim().length}/{JOB_LIMITS.MIN_TEXT_LENGTH} min
                      </span>
                    </div>
                    <Textarea
                      id="job-text"
                      value={jobText}
                      onChange={(e) => setJobText(e.target.value)}
                      placeholder="Paste the complete job post — responsibilities, required skills, nice-to-haves. The more complete the post, the sharper the skill gap."
                      rows={7}
                      maxLength={JOB_LIMITS.MAX_TEXT_LENGTH}
                      className="custom-scrollbar border-white/10 bg-white/[0.04] text-slate-100 placeholder:text-slate-600"
                      disabled={creating}
                    />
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
                    className="min-h-[40px] w-full bg-violet-600 text-white hover:bg-violet-500"
                    onClick={() => void createJob()}
                    disabled={creating}
                  >
                    {creating ? (
                      <>
                        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                        Saving & extracting skills…
                      </>
                    ) : (
                      <>
                        <Plus aria-hidden="true" className="size-4" />
                        Save job description
                      </>
                    )}
                  </Button>
                </div>
              ) : null}
            </GlassCard>

            {/* Job list card */}
            <GlassCard className="p-6">
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                Saved jobs
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Select the job to match against.
              </p>
              <div className="custom-scrollbar mt-4 max-h-80 space-y-2 overflow-y-auto pr-1">
                {jobs.length === 0 ? (
                  <EmptyHint
                    icon={Briefcase}
                    title="No job descriptions saved"
                    hint="Add a job post above to start matching."
                  />
                ) : (
                  jobs.map((job) => {
                    const active = job.id === selectedJobId;
                    return (
                      <div
                        key={job.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={active}
                        onClick={() => setSelectedJobId(job.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedJobId(job.id);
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
                            {job.title}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            {job.company ? (
                              <span className="inline-flex items-center gap-1">
                                <Building2 aria-hidden="true" className="size-3" />
                                {job.company}
                              </span>
                            ) : null}
                            {job.location ? (
                              <span className="inline-flex items-center gap-1">
                                <MapPin aria-hidden="true" className="size-3" />
                                {job.location}
                              </span>
                            ) : null}
                            {job.skills ? (
                              <span className="inline-flex items-center gap-1">
                                <ListChecks aria-hidden="true" className="size-3" />
                                {job.skills.length} skills
                              </span>
                            ) : null}
                            <span>{formatRelative(job.createdAt)}</span>
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 shrink-0 text-slate-500 opacity-0 transition-opacity hover:bg-rose-400/10 hover:text-rose-300 focus-visible:opacity-100 group-hover:opacity-100"
                          onClick={(e) => {
                            e.stopPropagation();
                            setJobDeleteTarget(job);
                          }}
                          disabled={deletingJob}
                          aria-label={`Delete job ${job.title}`}
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            </GlassCard>

            {/* Resume picker card */}
            <GlassCard className="p-6">
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                Choose a resume
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Only parsed resumes can be matched.
              </p>
              <div className="custom-scrollbar mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
                {resumes.map((resume) => {
                  const matchable = resume.status === "PARSED";
                  const active = resume.id === selectedResumeId;
                  return (
                    <div
                      key={resume.id}
                      role="button"
                      tabIndex={matchable ? 0 : -1}
                      aria-pressed={active}
                      aria-disabled={!matchable}
                      onClick={() => {
                        if (matchable) setSelectedResumeId(resume.id);
                      }}
                      onKeyDown={(e) => {
                        if (matchable && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          setSelectedResumeId(resume.id);
                        }
                      }}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors",
                        active && matchable
                          ? "border-violet-400/40 bg-violet-500/10"
                          : "border-white/[0.06] bg-white/[0.02]",
                        matchable
                          ? "cursor-pointer hover:border-white/15 hover:bg-white/[0.05]"
                          : "cursor-not-allowed opacity-60"
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-200">
                          {resume.fileName}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {resume.skillCount} skills · {formatRelative(resume.createdAt)}
                        </p>
                      </div>
                      <ResumeStatusChip status={resume.status} />
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          </div>

          {/* ----------------------------------------------- right column ---- */}
          <div className="space-y-6 lg:col-span-3">
            {/* Match runner */}
            <GlassCard accent="violet" className="p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
                  <Target aria-hidden="true" className="size-4 text-violet-300" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                    Run a match
                  </h3>
                  <p className="text-xs text-slate-500">
                    Fit report: overall score, sub-scores and the skill gap.
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-slate-500">Job post</p>
                  <p className="mt-1 truncate text-sm font-medium text-slate-200">
                    {selectedJob ? selectedJob.title : "—"}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {selectedJob?.company ?? "Select a saved job"}
                  </p>
                </div>
                <div className="min-w-0 sm:border-l sm:border-white/[0.06] sm:pl-3">
                  <p className="text-[11px] uppercase tracking-wider text-slate-500">Resume</p>
                  <p className="mt-1 truncate text-sm font-medium text-slate-200">
                    {selectedResume ? selectedResume.fileName : "—"}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {selectedResume
                      ? `${selectedResume.skillCount} extracted skills`
                      : "Select a parsed resume"}
                  </p>
                </div>
              </div>

              {matchError ? (
                <Alert variant="destructive" className="mt-4 border-rose-400/25 bg-rose-400/10">
                  <AlertTriangle aria-hidden="true" className="size-4 text-rose-300" />
                  <AlertTitle className="text-sm text-rose-200">Match failed</AlertTitle>
                  <AlertDescription className="text-xs text-rose-200/80">
                    {matchError}
                  </AlertDescription>
                </Alert>
              ) : null}

              {matching ? (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-violet-400/25 bg-violet-500/10 p-4">
                  <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin text-violet-300" />
                  <div>
                    <p className="text-sm font-medium text-violet-200">
                      Scoring fit for {selectedJob?.title ?? "job"}…
                    </p>
                    <p className="text-xs text-violet-300/70">{MATCH_STAGES[matchStage]}</p>
                  </div>
                </div>
              ) : (
                <Button
                  className="mt-4 min-h-[44px] w-full bg-violet-600 text-white hover:bg-violet-500"
                  onClick={() => void runMatch()}
                  disabled={!canRunMatch}
                >
                  <Gauge aria-hidden="true" className="size-4" />
                  {canRunMatch
                    ? `Match “${selectedResume?.fileName}” against “${selectedJob?.title}”`
                    : "Select a job and a parsed resume"}
                </Button>
              )}
            </GlassCard>

            {/* Fit report */}
            {result ? (
              <>
                <GlassCard className="p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                      Fit report
                    </h3>
                    <EngineBadge engine={result.engine} />
                  </div>
                  <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
                    <ScoreRing score={result.match.matchScore} />
                    <div className="w-full flex-1 space-y-4">
                      <SubScoreBar
                        label="Keyword coverage"
                        value={result.match.keywordScore}
                        icon={ListChecks}
                      />
                      <SubScoreBar
                        label="Text similarity (TF-IDF)"
                        value={result.match.semanticScore}
                        icon={TrendingUp}
                      />
                      <p className="text-xs text-slate-500">
                        Matched {formatDate(result.match.createdAt)} ·{" "}
                        <span className="text-slate-400">{result.match.job.title}</span>
                        {result.match.job.company ? ` @ ${result.match.job.company}` : ""}
                      </p>
                    </div>
                  </div>
                  {result.match.summary ? (
                    <p className="mt-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-sm leading-relaxed text-slate-300">
                      {result.match.summary}
                    </p>
                  ) : null}
                </GlassCard>

                <GlassCard className="p-6">
                  <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                    Skill gap breakdown
                  </h3>
                  <div className="mt-4 space-y-5">
                    <div>
                      <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-emerald-300/80">
                        <BadgeCheck aria-hidden="true" className="size-3.5" />
                        Matched ({result.match.matchedSkills.length})
                      </p>
                      {result.match.matchedSkills.length === 0 ? (
                        <p className="mt-2 text-xs text-slate-500">
                          No demanded skills were found in your resume.
                        </p>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {result.match.matchedSkills.map((name) => (
                            <SkillChip key={name} name={name} variant="matched" />
                          ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-rose-300/80">
                        <AlertTriangle aria-hidden="true" className="size-3.5" />
                        Missing ({result.match.missingSkills.length})
                      </p>
                      {result.match.missingSkills.length === 0 ? (
                        <p className="mt-2 text-xs text-slate-500">
                          Every detected job skill is covered — nice.
                        </p>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {result.match.missingSkills.map((name) => (
                            <SkillChip key={name} name={name} variant="missing" />
                          ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-400">
                        <CircleSlash aria-hidden="true" className="size-3.5" />
                        Additional strengths ({result.match.extraSkills.length})
                      </p>
                      {result.match.extraSkills.length === 0 ? (
                        <p className="mt-2 text-xs text-slate-500">
                          No extra skills beyond the job&apos;s demands.
                        </p>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {result.match.extraSkills.map((name) => (
                            <SkillChip key={name} name={name} variant="extra" />
                          ))}
                        </div>
                      )}
                    </div>

                    {result.suggestions.length > 0 ? (
                      <div className="border-t border-white/[0.06] pt-5">
                        <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-violet-300/80">
                          <Sparkles aria-hidden="true" className="size-3.5" />
                          Prioritized improvements
                        </p>
                        <ul className="mt-3 space-y-2.5">
                          {result.suggestions.map((suggestion, index) => (
                            <li
                              key={index}
                              className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-300"
                            >
                              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-violet-400/25 bg-violet-500/10 text-[11px] font-semibold text-violet-300">
                                {index + 1}
                              </span>
                              {suggestion}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                </GlassCard>
              </>
            ) : null}

            {/* Match history */}
            <GlassCard className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]">
                    <Gauge aria-hidden="true" className="size-4 text-slate-300" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                      Match history
                    </h3>
                    <p className="text-xs text-slate-500">
                      {matches.length} report{matches.length === 1 ? "" : "s"} · one per resume/job pair
                    </p>
                  </div>
                </div>
              </div>
              <div className="custom-scrollbar mt-4 max-h-96 space-y-2 overflow-y-auto pr-1">
                {matches.length === 0 ? (
                  <EmptyHint
                    icon={Target}
                    title="No matches yet"
                    hint="Run your first match above — reports are saved here for quick comparison."
                  />
                ) : (
                  matches.map((match) => {
                    const band = scoreBand(match.matchScore);
                    return (
                      <div
                        key={match.id}
                        className={cn(
                          "group flex items-center justify-between gap-3 rounded-xl border p-3",
                          result?.match.id === match.id
                            ? "border-violet-400/40 bg-violet-500/10"
                            : "border-white/[0.06] bg-white/[0.02]"
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 text-sm font-medium text-slate-200">
                            <span className="truncate">
                              {match.job.title}
                              {match.job.company ? ` @ ${match.job.company}` : ""}
                            </span>
                            <span className="text-slate-600">→</span>
                            <span className="truncate text-slate-400">{match.resume.fileName}</span>
                          </p>
                          <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                            <span className={cn("font-semibold tabular-nums", BAND_CLASSES[band].text)}>
                              {Math.round(match.matchScore)}/100
                            </span>
                            <span>·</span>
                            <span>
                              {match.matchedSkills.length} matched / {match.missingSkills.length} missing
                            </span>
                            <span>·</span>
                            <span>{formatRelative(match.createdAt)}</span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            className="min-h-[32px] border-white/10 bg-white/[0.04] px-2.5 text-xs text-slate-300 hover:text-slate-100"
                            onClick={() => {
                              setSelectedJobId(match.jobId);
                              setSelectedResumeId(match.resumeId);
                              void runMatch();
                            }}
                            disabled={matching}
                            aria-label={`Re-run match for ${match.job.title}`}
                          >
                            <RefreshCw aria-hidden="true" className="size-3.5" />
                            Re-run
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"
                            onClick={() => setMatchDeleteTarget(match)}
                            disabled={deletingMatch}
                            aria-label={`Delete match report for ${match.job.title}`}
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

      {/* Delete job confirm */}
      <AlertDialog
        open={jobDeleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setJobDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="border-white/10 bg-[#0B1120] text-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this job description?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-400">
              “{jobDeleteTarget?.title}” and its match reports will be removed. Your
              resumes and extracted skills are not affected.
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
                void confirmDeleteJob();
              }}
              disabled={deletingJob}
            >
              {deletingJob ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Trash2 aria-hidden="true" className="size-4" />
              )}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete match confirm */}
      <AlertDialog
        open={matchDeleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setMatchDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="border-white/10 bg-[#0B1120] text-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this match report?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-400">
              The report for “{matchDeleteTarget?.job.title}” × “
              {matchDeleteTarget?.resume.fileName}” will be removed. You can always
              re-run the match.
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
                void confirmDeleteMatch();
              }}
              disabled={deletingMatch}
            >
              {deletingMatch ? (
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
