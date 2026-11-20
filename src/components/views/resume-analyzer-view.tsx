"use client";

// ============================================================================
// CareerPilot AI — Resume Analyzer View (Phase 3, ACTIVE)
// ============================================================================
// REAL view backed by the resume endpoints: upload (file or pasted text),
// parse status tracking, structured breakdown (overview / skills / experience
// / education / projects) and NLP skill extraction via /api/skills/mine.
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Award,
  Briefcase,
  ChevronDown,
  Clock3,
  Code2,
  ExternalLink,
  Eye,
  FileSearch,
  FileText,
  FileUp,
  Github,
  GraduationCap,
  Globe,
  Linkedin,
  Loader2,
  Mail,
  MapPin,
  MousePointerClick,
  Phone,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { ApiClientError, apiRequest } from "@/lib/http";
import {
  RESUME_UPLOAD,
  type CandidateSkillDto,
  type CandidateSkillsDto,
  type ResumeDto,
  type ResumeListDto,
  type ResumeStatus,
  type ResumeSummaryDto,
} from "@/lib/services/resumes";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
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
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

// ---------------------------------------------------------------------------
// Constants + helpers
// ---------------------------------------------------------------------------

const UPLOAD_STAGES = [
  "Extracting text…",
  "Parsing structure…",
  "Extracting skills…",
] as const;

const MAX_SIZE_LABEL = `${Math.round(RESUME_UPLOAD.MAX_FILE_SIZE / (1024 * 1024))} MB`;

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function formatFileSize(bytes: number | null): string {
  if (bytes === null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 10 ? Math.round(kb) : kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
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

function formatYears(years: number | null): string {
  return years === null ? "—" : `≈ ${years.toFixed(1)} yrs`;
}

function formatYearsRange(start: number | null, end: number | null): string {
  return `${start ?? "?"} – ${end ?? "?"}`;
}

function formatPeriod(
  start: string | null,
  end: string | null,
  current: boolean
): string {
  return `${start ?? "?"} — ${current ? "Present" : (end ?? "Present")}`;
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : word))
    .join(" ");
}

function ensureUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function getFileExtension(name: string): string {
  const index = name.lastIndexOf(".");
  return index === -1 ? "" : name.slice(index).toLowerCase();
}

function validateFile(file: File): string | null {
  const allowed = RESUME_UPLOAD.ACCEPTED_EXTENSIONS as readonly string[];
  if (!allowed.includes(getFileExtension(file.name))) {
    return `Unsupported file type. Accepted: ${allowed.join(", ")}`;
  }
  if (file.size > RESUME_UPLOAD.MAX_FILE_SIZE) {
    return `File is too large (${formatFileSize(file.size)}). Maximum size is ${MAX_SIZE_LABEL}.`;
  }
  return null;
}

function toSummary(dto: ResumeDto): ResumeSummaryDto {
  return {
    id: dto.id,
    userId: dto.userId,
    fileName: dto.fileName,
    mimeType: dto.mimeType,
    fileSize: dto.fileSize,
    wordCount: dto.wordCount,
    status: dto.status,
    atsScore: dto.atsScore,
    parseEngine: dto.parseEngine,
    parseError: dto.parseError,
    skillCount: dto.skillCount,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Presentational helpers
// ---------------------------------------------------------------------------

const STATUS_CONFIG: Record<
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

function ResumeStatusChip({
  status,
  className,
}: {
  status: ResumeStatus;
  className?: string;
}) {
  const config = STATUS_CONFIG[status];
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

function EngineBadge({ engine }: { engine: string | null }) {
  if (!engine) return null;
  const heuristic = engine.startsWith("heuristic");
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
      {heuristic ? "Heuristic NLP (dev fallback)" : "AI-assisted"}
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

function StatTile({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-slate-500">
        <Icon aria-hidden="true" className="size-3.5 text-violet-300/80" />
        {label}
      </div>
      <p className="mt-1.5 text-lg font-semibold tracking-tight text-slate-100">
        {value}
      </p>
    </div>
  );
}

function ContactItem({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  href?: string;
}) {
  const inner = (
    <>
      <div className="flex items-center gap-2">
        <Icon aria-hidden="true" className="size-3.5 shrink-0 text-violet-300/80" />
        <span className="text-[10px] font-medium uppercase tracking-widest text-slate-500">
          {label}
        </span>
      </div>
      <p className="mt-1 truncate text-xs text-slate-300" title={value}>
        {value}
      </p>
    </>
  );
  const className =
    "block min-w-0 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5";
  if (!href) return <div className={className}>{inner}</div>;
  return (
    <a
      href={href}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel={href.startsWith("http") ? "noreferrer noopener" : undefined}
      title={value}
      className={cn(
        className,
        "transition-colors hover:border-violet-400/30 hover:bg-white/[0.06]"
      )}
    >
      {inner}
    </a>
  );
}

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

export function ResumeAnalyzerView() {
  const { toast } = useToast();

  // List state
  const [resumes, setResumes] = useState<ResumeSummaryDto[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Detail state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ResumeDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [rawTextOpen, setRawTextOpen] = useState(false);

  // Skills state (candidate skill graph from /api/skills/mine)
  const [skills, setSkills] = useState<CandidateSkillDto[]>([]);
  const [skillsLoading, setSkillsLoading] = useState(false);

  // Upload state
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState(0);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState("");

  // Mutation state
  const [deleteTarget, setDeleteTarget] = useState<ResumeSummaryDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reparsingId, setReparsingId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  // -------------------------------------------------------------------------
  // Data fetching
  // -------------------------------------------------------------------------

  const fetchSkills = useCallback(async () => {
    setSkillsLoading(true);
    try {
      const data = await apiRequest<CandidateSkillsDto>({
        url: "/api/skills/mine",
        method: "GET",
      });
      setSkills(data.skills);
    } catch (err) {
      toast({
        title: "Could not load skills",
        description: errorMessage(err, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setSkillsLoading(false);
    }
  }, [toast]);

  const fetchList = useCallback(
    async (mode: "initial" | "refresh") => {
      if (mode === "initial") setListLoading(true);
      else setRefreshing(true);
      try {
        const data = await apiRequest<ResumeListDto>({
          url: "/api/resumes",
          method: "GET",
        });
        setResumes(data.resumes);
        setListError(null);
      } catch (err) {
        const message = errorMessage(err, "Could not load your resumes.");
        setListError(message);
        toast({
          title: mode === "refresh" ? "Refresh failed" : "Could not load resumes",
          description: message,
          variant: "destructive",
        });
      } finally {
        setListLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  const openResume = useCallback(
    async (id: string) => {
      setSelectedId(id);
      setRawTextOpen(false);
      setDetailLoading(true);
      try {
        const data = await apiRequest<{ resume: ResumeDto }>({
          url: `/api/resumes/${id}`,
          method: "GET",
        });
        setDetail(data.resume);
      } catch (err) {
        toast({
          title: "Could not load resume",
          description: errorMessage(err, "Please try again."),
          variant: "destructive",
        });
        setDetail(null);
        setSelectedId(null);
      } finally {
        setDetailLoading(false);
      }
      void fetchSkills();
    },
    [fetchSkills, toast]
  );

  useEffect(() => {
    void fetchList("initial");
  }, [fetchList]);

  // Cycle the staged upload copy while an upload is in flight.
  useEffect(() => {
    if (!uploading) {
      setUploadStage(0);
      return;
    }
    const id = setInterval(() => {
      setUploadStage((stage) => (stage + 1) % UPLOAD_STAGES.length);
    }, 1500);
    return () => clearInterval(id);
  }, [uploading]);

  // -------------------------------------------------------------------------
  // Mutations
  // -------------------------------------------------------------------------

  const uploadPayload = useCallback(
    async (form: FormData, label: string) => {
      setUploading(true);
      try {
        const data = await apiRequest<{ resume: ResumeDto }>({
          url: "/api/resumes",
          method: "POST",
          data: form,
          timeout: 60000,
        });
        const resume = data.resume;
        setFile(null);
        setPasteText("");
        setPasteMode(false);
        setRawTextOpen(false);
        setSelectedId(resume.id);
        setDetail(resume);
        toast({
          title:
            resume.status === "FAILED"
              ? "Resume uploaded — parsing failed"
              : "Resume parsed",
          description:
            resume.status === "FAILED"
              ? `Text was extracted from ${resume.fileName}, but structured parsing failed. Try re-parsing.`
              : `${label} — ${resume.skillCount} skill${resume.skillCount === 1 ? "" : "s"} extracted.`,
        });
        await Promise.all([fetchList("refresh"), fetchSkills()]);
      } catch (err) {
        toast({
          title: "Upload failed",
          description: errorMessage(err, "The upload could not be completed."),
          variant: "destructive",
        });
      } finally {
        setUploading(false);
      }
    },
    [fetchList, fetchSkills, toast]
  );

  const handleFileChosen = useCallback(
    (chosen: File) => {
      const problem = validateFile(chosen);
      if (problem) {
        toast({
          title: "File not accepted",
          description: problem,
          variant: "destructive",
        });
        return;
      }
      setFile(chosen);
    },
    [toast]
  );

  const startFileUpload = useCallback(() => {
    if (!file || uploading) return;
    const problem = validateFile(file);
    if (problem) {
      toast({
        title: "File not accepted",
        description: problem,
        variant: "destructive",
      });
      setFile(null);
      return;
    }
    const form = new FormData();
    form.append("file", file);
    void uploadPayload(form, file.name);
  }, [file, toast, uploadPayload, uploading]);

  const startTextUpload = useCallback(() => {
    if (uploading) return;
    const trimmed = pasteText.trim();
    if (trimmed.length < RESUME_UPLOAD.MIN_TEXT_LENGTH) {
      toast({
        title: "Not enough text",
        description: `Paste at least ${RESUME_UPLOAD.MIN_TEXT_LENGTH} characters of resume text.`,
        variant: "destructive",
      });
      return;
    }
    const form = new FormData();
    form.append("text", trimmed);
    void uploadPayload(form, "Pasted resume");
  }, [pasteText, toast, uploadPayload, uploading]);

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setDragActive(false);
      if (uploading) return;
      const dropped = event.dataTransfer.files?.[0];
      if (!dropped) return;
      const problem = validateFile(dropped);
      if (problem) {
        toast({
          title: "File not accepted",
          description: problem,
          variant: "destructive",
        });
        return;
      }
      const form = new FormData();
      form.append("file", dropped);
      void uploadPayload(form, dropped.name);
    },
    [toast, uploadPayload, uploading]
  );

  const reparseResume = useCallback(
    async (id: string) => {
      setReparsingId(id);
      try {
        const data = await apiRequest<{ resume: ResumeDto }>({
          url: `/api/resumes/${id}/reparse`,
          method: "POST",
        });
        const updated = data.resume;
        setResumes((prev) =>
          prev.map((item) => (item.id === updated.id ? toSummary(updated) : item))
        );
        if (selectedId === updated.id) {
          setDetail(updated);
          setRawTextOpen(false);
        }
        void fetchSkills();
        toast({
          title:
            updated.status === "FAILED" ? "Re-parse failed" : "Re-parse complete",
          description:
            updated.status === "FAILED"
              ? `${updated.fileName} could not be parsed: ${updated.parseError ?? "unknown error"}`
              : `${updated.fileName} — ${updated.skillCount} skill${updated.skillCount === 1 ? "" : "s"} extracted.`,
          variant: updated.status === "FAILED" ? "destructive" : undefined,
        });
      } catch (err) {
        toast({
          title: "Re-parse failed",
          description: errorMessage(err, "The resume could not be re-parsed."),
          variant: "destructive",
        });
      } finally {
        setReparsingId(null);
      }
    },
    [fetchSkills, selectedId, toast]
  );

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const target = deleteTarget;
    try {
      await apiRequest<{ deleted: boolean }>({
        url: `/api/resumes/${target.id}`,
        method: "DELETE",
      });
      setResumes((prev) => prev.filter((item) => item.id !== target.id));
      if (selectedId === target.id) {
        setSelectedId(null);
        setDetail(null);
        setRawTextOpen(false);
      }
      setDeleteTarget(null);
      void fetchSkills();
      toast({
        title: "Resume deleted",
        description: `${target.fileName} and its linked skills were removed.`,
      });
    } catch (err) {
      toast({
        title: "Delete failed",
        description: errorMessage(err, "The resume could not be deleted."),
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, fetchSkills, selectedId, toast]);

  // -------------------------------------------------------------------------
  // Derived data
  // -------------------------------------------------------------------------

  const parsed = detail?.parsed ?? null;

  const resumeSkills = useMemo(() => {
    if (!selectedId) return [];
    return skills.filter((skill) => skill.resumeId === selectedId);
  }, [selectedId, skills]);

  const skillsByCategory = useMemo(() => {
    const groups = new Map<string, CandidateSkillDto[]>();
    for (const skill of resumeSkills) {
      const key = skill.category ? titleCase(skill.category) : "Other";
      const bucket = groups.get(key);
      if (bucket) bucket.push(skill);
      else groups.set(key, [skill]);
    }
    return Array.from(groups.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(
        ([category, items]) =>
          [category, [...items].sort((a, b) => a.name.localeCompare(b.name))] as const
      );
  }, [resumeSkills]);

  const contact = parsed?.contact ?? null;
  const contactEntries = contact
    ? [
        contact.name ? { icon: User, label: "Name", value: contact.name } : null,
        contact.email
          ? {
              icon: Mail,
              label: "Email",
              value: contact.email,
              href: `mailto:${contact.email}`,
            }
          : null,
        contact.phone
          ? {
              icon: Phone,
              label: "Phone",
              value: contact.phone,
              href: `tel:${contact.phone.replace(/[^+\d]/g, "")}`,
            }
          : null,
        contact.location
          ? { icon: MapPin, label: "Location", value: contact.location }
          : null,
        contact.linkedin
          ? {
              icon: Linkedin,
              label: "LinkedIn",
              value: contact.linkedin,
              href: ensureUrl(contact.linkedin),
            }
          : null,
        contact.github
          ? {
              icon: Github,
              label: "GitHub",
              value: contact.github,
              href: ensureUrl(contact.github),
            }
          : null,
        contact.portfolio
          ? {
              icon: Globe,
              label: "Portfolio",
              value: contact.portfolio,
              href: ensureUrl(contact.portfolio),
            }
          : null,
      ].filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    : [];

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="Resume Intelligence"
        title="Resume Analyzer"
        description="Upload a resume (PDF, DOCX or TXT) — text extraction, structured parsing and NLP skill extraction run automatically."
        action={
          <Button
            variant="outline"
            size="sm"
            className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
            onClick={() => void fetchList("refresh")}
            disabled={refreshing}
            aria-label="Refresh resume list"
          >
            <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-5 lg:items-start">
        {/* ------------------------------------------------ left column ---- */}
        <div className="space-y-6 lg:col-span-2">
          {/* Upload card */}
          <GlassCard accent="violet" className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10">
                  <FileUp aria-hidden="true" className="size-4 text-violet-300" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                    Upload a resume
                  </h3>
                  <p className="text-xs text-slate-500">
                    PDF · DOCX · TXT · MD — up to {MAX_SIZE_LABEL}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Label
                  htmlFor="resume-paste-mode"
                  className="text-xs font-normal text-slate-400"
                >
                  Paste text
                </Label>
                <Switch
                  id="resume-paste-mode"
                  checked={pasteMode}
                  onCheckedChange={(checked) => setPasteMode(checked)}
                  disabled={uploading}
                  aria-label="Toggle paste text mode"
                />
              </div>
            </div>

            {!pasteMode ? (
              <>
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Choose or drop a resume file"
                  onClick={() => inputRef.current?.click()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      inputRef.current?.click();
                    }
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (!uploading) setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={cn(
                    "mt-5 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
                    dragActive
                      ? "border-violet-400/60 bg-violet-500/10"
                      : "border-white/15 bg-white/[0.02] hover:border-violet-400/40 hover:bg-white/[0.04]",
                    uploading && "pointer-events-none opacity-70"
                  )}
                >
                  {uploading ? (
                    <Loader2
                      aria-hidden="true"
                      className="size-6 animate-spin text-violet-300"
                    />
                  ) : (
                    <UploadCloud
                      aria-hidden="true"
                      className="size-6 text-violet-300"
                    />
                  )}
                  <p className="text-sm text-slate-300">
                    Drag &amp; drop your resume here, or{" "}
                    <span className="font-medium text-violet-300">browse</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {RESUME_UPLOAD.ACCEPTED_EXTENSIONS.join(" · ")} — max{" "}
                    {MAX_SIZE_LABEL}
                  </p>
                </div>
                <input
                  ref={inputRef}
                  id="resume-file-input"
                  type="file"
                  accept={RESUME_UPLOAD.ACCEPT_ATTRIBUTE}
                  aria-label="Resume file"
                  className="hidden"
                  disabled={uploading}
                  onChange={(event) => {
                    const chosen = event.target.files?.[0];
                    if (chosen) handleFileChosen(chosen);
                    event.target.value = "";
                  }}
                />
                {file && !uploading ? (
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-violet-400/20 bg-violet-500/[0.08] px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileText
                        aria-hidden="true"
                        className="size-4 shrink-0 text-violet-300"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-200">
                          {file.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatFileSize(file.size)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        size="sm"
                        className="bg-violet-500 text-white shadow-lg shadow-violet-500/20 hover:bg-violet-400"
                        onClick={startFileUpload}
                      >
                        Upload
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-slate-400 hover:text-slate-200"
                        onClick={() => setFile(null)}
                        aria-label={`Remove selected file ${file.name}`}
                      >
                        <X className="size-4" />
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="mt-5 space-y-3">
                <Label htmlFor="resume-paste-input" className="text-xs text-slate-400">
                  Paste your resume text
                </Label>
                <Textarea
                  id="resume-paste-input"
                  value={pasteText}
                  onChange={(event) =>
                    setPasteText(
                      event.target.value.slice(0, RESUME_UPLOAD.MAX_PASTE_LENGTH)
                    )
                  }
                  placeholder={`Paste the full text of your resume — at least ${RESUME_UPLOAD.MIN_TEXT_LENGTH} characters…`}
                  maxLength={RESUME_UPLOAD.MAX_PASTE_LENGTH}
                  disabled={uploading}
                  className="min-h-[150px] resize-y border-white/10 bg-white/[0.03] text-sm leading-relaxed text-slate-200 placeholder:text-slate-600"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-500" aria-live="polite">
                    <span
                      className={cn(
                        "font-mono",
                        pasteText.trim().length >= RESUME_UPLOAD.MIN_TEXT_LENGTH
                          ? "text-emerald-300"
                          : "text-amber-300"
                      )}
                    >
                      {pasteText.length.toLocaleString()}
                    </span>{" "}
                    / {RESUME_UPLOAD.MAX_PASTE_LENGTH.toLocaleString()} chars — minimum{" "}
                    {RESUME_UPLOAD.MIN_TEXT_LENGTH}
                  </p>
                  <Button
                    size="sm"
                    className="bg-violet-500 text-white shadow-lg shadow-violet-500/20 hover:bg-violet-400"
                    onClick={startTextUpload}
                    disabled={
                      uploading || pasteText.trim().length < RESUME_UPLOAD.MIN_TEXT_LENGTH
                    }
                  >
                    {uploading ? (
                      <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                    ) : (
                      <FileUp aria-hidden="true" className="size-4" />
                    )}
                    Upload text
                  </Button>
                </div>
              </div>
            )}

            {uploading ? (
              <div
                role="status"
                aria-live="polite"
                className="mt-3 flex items-center gap-2.5 rounded-xl border border-violet-400/20 bg-violet-500/[0.08] px-3 py-2.5"
              >
                <Loader2
                  aria-hidden="true"
                  className="size-4 shrink-0 animate-spin text-violet-300"
                />
                <p className="text-sm text-slate-300">{UPLOAD_STAGES[uploadStage]}</p>
                <span className="ml-auto hidden text-xs text-slate-500 sm:block">
                  This can take a few seconds
                </span>
              </div>
            ) : null}
          </GlassCard>

          {/* Resume list */}
          <GlassCard className="p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold tracking-tight text-slate-100">
                Your resumes
              </h3>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-slate-400">
                {resumes.length}
              </span>
            </div>

            {listError && !listLoading ? (
              <Alert
                variant="destructive"
                className="mt-4 border-rose-400/30 bg-rose-500/[0.08]"
              >
                <AlertCircle className="size-4" />
                <AlertTitle>Could not load resumes</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-3">
                  <p>{listError}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-rose-400/30 bg-transparent text-rose-200 hover:bg-rose-500/10 hover:text-rose-100"
                    onClick={() => void fetchList("refresh")}
                  >
                    <RefreshCw className="size-4" />
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="custom-scrollbar mt-4 max-h-[420px] space-y-3 overflow-y-auto pr-1 lg:max-h-[520px]">
              {listLoading ? (
                [0, 1, 2].map((index) => (
                  <div
                    key={index}
                    className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-5 w-16 rounded-full" />
                    </div>
                    <Skeleton className="mt-3 h-3 w-48" />
                    <Skeleton className="mt-3 h-7 w-full rounded-md" />
                  </div>
                ))
              ) : resumes.length === 0 ? (
                <EmptyHint
                  icon={FileSearch}
                  title="No resumes yet"
                  hint="Upload your first resume to unlock parsing, skill extraction and ATS insights."
                />
              ) : (
                resumes.map((resume) => {
                  const selected = resume.id === selectedId;
                  const reparsing = reparsingId === resume.id;
                  return (
                    <div
                      key={resume.id}
                      className={cn(
                        "rounded-xl border p-4 transition-colors",
                        selected
                          ? "border-violet-400/40 bg-violet-500/[0.08]"
                          : "border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]"
                      )}
                    >
                      <button
                        type="button"
                        className="w-full rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                        onClick={() => void openResume(resume.id)}
                        aria-label={`View parsed breakdown of ${resume.fileName}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-100">
                            {resume.fileName}
                          </p>
                          <ResumeStatusChip status={resume.status} />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span>{formatFileSize(resume.fileSize)}</span>
                          <span>{resume.wordCount ?? 0} words</span>
                          <span>
                            {resume.skillCount} skill
                            {resume.skillCount === 1 ? "" : "s"}
                          </span>
                          <span className="ml-auto inline-flex items-center gap-1">
                            <Clock3 aria-hidden="true" className="size-3" />
                            {formatRelative(resume.createdAt)}
                          </span>
                        </div>
                      </button>

                      {resume.status === "FAILED" && resume.parseError ? (
                        <p className="mt-2 line-clamp-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-2.5 py-1.5 text-[11px] leading-relaxed text-rose-300/90">
                          {resume.parseError}
                        </p>
                      ) : null}

                      <div className="mt-3 flex items-center gap-1 border-t border-white/5 pt-3">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-slate-300 hover:text-slate-100"
                          onClick={() => void openResume(resume.id)}
                        >
                          <Eye aria-hidden="true" className="size-3.5" />
                          View
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-slate-300 hover:text-slate-100"
                          onClick={() => void reparseResume(resume.id)}
                          disabled={reparsing}
                        >
                          <RotateCcw
                            aria-hidden="true"
                            className={cn("size-3.5", reparsing && "animate-spin")}
                          />
                          Re-parse
                        </Button>
                        {resume.status === "FAILED" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-amber-300 hover:bg-amber-500/10 hover:text-amber-200"
                            onClick={() => void reparseResume(resume.id)}
                            disabled={reparsing}
                          >
                            <RefreshCw
                              aria-hidden="true"
                              className={cn("size-3.5", reparsing && "animate-spin")}
                            />
                            Retry parse
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="ml-auto size-7 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300"
                          onClick={() => setDeleteTarget(resume)}
                          aria-label={`Delete ${resume.fileName}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </GlassCard>
        </div>

        {/* ---------------------------------------------- right column ---- */}
        <div className="lg:col-span-3">
          {detailLoading ? (
            <GlassCard className="p-6">
              <div className="flex items-center gap-3">
                <Skeleton className="size-10 rounded-lg" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-64" />
                </div>
              </div>
              <Skeleton className="mt-6 h-9 w-full max-w-md rounded-lg" />
              <div className="mt-6 space-y-3">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-16 w-full rounded-xl" />
              </div>
            </GlassCard>
          ) : detail ? (
            <GlassCard accent="violet" className="p-6">
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      className="max-w-full truncate text-base font-semibold tracking-tight text-slate-100"
                      title={detail.fileName}
                    >
                      {detail.fileName}
                    </h3>
                    <ResumeStatusChip status={detail.status} />
                    <EngineBadge engine={detail.parseEngine} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>{formatFileSize(detail.fileSize)}</span>
                    <span>{detail.wordCount ?? 0} words</span>
                    <span>Uploaded {formatDate(detail.createdAt)}</span>
                    <span>
                      {detail.skillCount} skill{detail.skillCount === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
                    onClick={() => void reparseResume(detail.id)}
                    disabled={reparsingId === detail.id}
                  >
                    <RotateCcw
                      aria-hidden="true"
                      className={cn(
                        "size-3.5",
                        reparsingId === detail.id && "animate-spin"
                      )}
                    />
                    Re-parse
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-rose-400/25 bg-transparent text-rose-300 hover:bg-rose-500/10 hover:text-rose-200"
                    onClick={() => setDeleteTarget(detail)}
                  >
                    <Trash2 aria-hidden="true" className="size-3.5" />
                    Delete
                  </Button>
                </div>
              </div>

              {/* Scrollable content */}
              <div className="custom-scrollbar mt-5 max-h-[62vh] overflow-y-auto pr-1">
                {detail.status === "FAILED" ? (
                  <Alert
                    variant="destructive"
                    className="mb-4 border-rose-400/30 bg-rose-500/[0.08]"
                  >
                    <AlertCircle className="size-4" />
                    <AlertTitle>Parsing failed</AlertTitle>
                    <AlertDescription className="flex flex-col items-start gap-3">
                      <p>
                        {detail.parseError ?? "The document could not be parsed."}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-rose-400/30 bg-transparent text-rose-200 hover:bg-rose-500/10 hover:text-rose-100"
                        onClick={() => void reparseResume(detail.id)}
                        disabled={reparsingId === detail.id}
                      >
                        <RefreshCw
                          aria-hidden="true"
                          className={cn(
                            "size-4",
                            reparsingId === detail.id && "animate-spin"
                          )}
                        />
                        Retry
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}

                <Tabs key={detail.id} defaultValue="overview">
                  <TabsList className="h-auto flex-wrap bg-white/[0.04]">
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="skills">Skills</TabsTrigger>
                    <TabsTrigger value="experience">Experience</TabsTrigger>
                    <TabsTrigger value="education">Education</TabsTrigger>
                    <TabsTrigger value="projects">Projects</TabsTrigger>
                  </TabsList>

                  {/* Overview */}
                  <TabsContent value="overview" className="mt-4 space-y-5">
                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-slate-500">
                        Summary
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                        {parsed?.summary ?? "No summary detected"}
                      </p>
                    </div>

                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-slate-500">
                        Contact
                      </p>
                      {contactEntries.length > 0 ? (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {contactEntries.map((entry) => (
                            <ContactItem
                              key={entry.label}
                              icon={entry.icon}
                              label={entry.label}
                              value={entry.value}
                              href={entry.href}
                            />
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-sm text-slate-500">
                          No contact details detected
                        </p>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <StatTile
                        icon={Clock3}
                        label="Total experience"
                        value={formatYears(parsed?.totalExperienceYears ?? null)}
                      />
                      <StatTile
                        icon={FileText}
                        label="Word count"
                        value={(detail.wordCount ?? 0).toLocaleString()}
                      />
                      <StatTile
                        icon={Sparkles}
                        label="Skills extracted"
                        value={String(detail.skillCount)}
                      />
                    </div>

                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-slate-500">
                        Sections detected
                      </p>
                      {parsed && parsed.sectionsDetected.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {parsed.sectionsDetected.map((section) => (
                            <span
                              key={section}
                              className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-slate-300"
                            >
                              {section}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-sm text-slate-500">None</p>
                      )}
                    </div>
                  </TabsContent>

                  {/* Skills */}
                  <TabsContent value="skills" className="mt-4 space-y-5">
                    {skillsLoading ? (
                      <div className="flex flex-wrap gap-2">
                        {Array.from({ length: 6 }).map((_, index) => (
                          <Skeleton key={index} className="h-10 w-28 rounded-lg" />
                        ))}
                      </div>
                    ) : skillsByCategory.length === 0 ? (
                      <EmptyHint
                        icon={Sparkles}
                        title="No skills extracted yet"
                        hint="Skills appear here once parsing completes and are stored on your candidate skill profile."
                      />
                    ) : (
                      skillsByCategory.map(([category, items]) => (
                        <div key={category}>
                          <p className="text-[11px] uppercase tracking-widest text-slate-500">
                            {category}
                            <span className="ml-1.5 text-slate-600">
                              · {items.length}
                            </span>
                          </p>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {items.map((skill) => (
                              <div
                                key={skill.skillId}
                                className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p
                                    className="min-w-0 flex-1 truncate text-sm font-medium text-slate-200"
                                    title={skill.name}
                                  >
                                    {skill.name}
                                  </p>
                                  <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                                    {skill.source}
                                  </span>
                                </div>
                                {skill.proficiency !== null ? (
                                  <div className="mt-2 flex items-center gap-2">
                                    <Progress
                                      value={Math.min(
                                        100,
                                        Math.max(0, Math.round(skill.proficiency * 100))
                                      )}
                                      className="h-1.5 flex-1 bg-white/10"
                                      aria-label={`${skill.name} proficiency`}
                                    />
                                    <span className="w-9 shrink-0 text-right font-mono text-[10px] text-slate-500">
                                      {Math.round(skill.proficiency * 100)}%
                                    </span>
                                  </div>
                                ) : (
                                  <p className="mt-1.5 text-[11px] text-slate-500">
                                    {skill.yearsExperience !== null
                                      ? `≈ ${skill.yearsExperience} yrs experience`
                                      : "No confidence score"}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </TabsContent>

                  {/* Experience */}
                  <TabsContent value="experience" className="mt-4">
                    {parsed && parsed.experience.length > 0 ? (
                      <ol className="ml-2 space-y-5 border-l border-white/10 pl-5">
                        {parsed.experience.map((entry, index) => (
                          <li key={index} className="relative">
                            <span
                              aria-hidden="true"
                              className="absolute -left-6 top-1.5 size-2 rounded-full border border-violet-400/50 bg-violet-500/60"
                            />
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                              <p className="text-sm font-semibold text-slate-100">
                                {entry.title ?? "Unknown role"}
                                {entry.company ? (
                                  <span className="font-normal text-slate-400">
                                    {" "}
                                    @ {entry.company}
                                  </span>
                                ) : null}
                              </p>
                              <span className="font-mono text-[11px] text-slate-500">
                                {formatYears(entry.durationYears)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {formatPeriod(
                                entry.startDate,
                                entry.endDate,
                                entry.current
                              )}
                            </p>
                            {entry.bullets.length > 0 ? (
                              <ul className="mt-2 space-y-1.5">
                                {entry.bullets.map((bullet, bulletIndex) => (
                                  <li
                                    key={bulletIndex}
                                    className="flex items-start gap-2 text-xs leading-relaxed text-slate-400"
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="mt-[7px] size-1 shrink-0 rounded-full bg-violet-400/70"
                                    />
                                    <span>{bullet}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <EmptyHint
                        icon={Briefcase}
                        title="No experience entries detected"
                        hint="The parser found no structured experience entries in this resume."
                      />
                    )}
                  </TabsContent>

                  {/* Education */}
                  <TabsContent value="education" className="mt-4 space-y-3">
                    {parsed && parsed.education.length > 0 ? (
                      parsed.education.map((entry, index) => (
                        <div
                          key={index}
                          className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-100">
                              {entry.degree}
                              {entry.field ? (
                                <span className="font-normal text-slate-400">
                                  {" "}
                                  — {entry.field}
                                </span>
                              ) : null}
                            </p>
                            <span className="font-mono text-[11px] text-slate-500">
                              {formatYearsRange(entry.startYear, entry.endYear)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {[entry.institution, entry.grade]
                              .filter((part) => part !== null && part !== "")
                              .join(" · ") || "—"}
                          </p>
                        </div>
                      ))
                    ) : (
                      <EmptyHint
                        icon={GraduationCap}
                        title="No education entries detected"
                        hint="The parser found no structured education entries in this resume."
                      />
                    )}
                  </TabsContent>

                  {/* Projects + Certifications */}
                  <TabsContent value="projects" className="mt-4 space-y-6">
                    <div className="space-y-3">
                      <p className="text-[11px] uppercase tracking-widest text-slate-500">
                        Projects
                      </p>
                      {parsed && parsed.projects.length > 0 ? (
                        parsed.projects.map((project, index) => (
                          <div
                            key={index}
                            className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-100">
                                {project.name}
                              </p>
                              {ensureUrl(project.url) ? (
                                <a
                                  href={ensureUrl(project.url)}
                                  target="_blank"
                                  rel="noreferrer noopener"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-violet-300 hover:text-violet-200"
                                  title={project.url ?? undefined}
                                >
                                  <ExternalLink
                                    aria-hidden="true"
                                    className="size-3.5"
                                  />
                                  Link
                                </a>
                              ) : null}
                            </div>
                            {project.description ? (
                              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                                {project.description}
                              </p>
                            ) : null}
                            {project.technologies.length > 0 ? (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {project.technologies.map((tech) => (
                                  <span
                                    key={tech}
                                    className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-300"
                                  >
                                    {tech}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        ))
                      ) : (
                        <EmptyHint
                          icon={Code2}
                          title="No projects detected"
                          hint="The parser found no structured project entries in this resume."
                        />
                      )}
                    </div>

                    <div className="space-y-3">
                      <p className="text-[11px] uppercase tracking-widest text-slate-500">
                        Certifications
                      </p>
                      {parsed && parsed.certifications.length > 0 ? (
                        <ul className="space-y-2">
                          {parsed.certifications.map((certification, index) => (
                            <li
                              key={index}
                              className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2"
                            >
                              <Award
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-violet-300/80"
                              />
                              <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-200">
                                {certification.name}
                              </span>
                              <span className="shrink-0 text-[11px] text-slate-500">
                                {[certification.issuer, certification.year]
                                  .filter((part) => part !== null)
                                  .join(" · ") || "—"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-500">
                          No certifications detected
                        </p>
                      )}
                    </div>
                  </TabsContent>
                </Tabs>

                {/* Raw text */}
                {detail.rawText ? (
                  <Collapsible
                    open={rawTextOpen}
                    onOpenChange={setRawTextOpen}
                    className="mt-5 border-t border-white/5 pt-4"
                  >
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-slate-400 outline-none transition-colors hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-ring/50"
                        aria-expanded={rawTextOpen}
                      >
                        View extracted text
                        <ChevronDown
                          aria-hidden="true"
                          className={cn(
                            "size-4 transition-transform",
                            rawTextOpen && "rotate-180"
                          )}
                        />
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <pre className="custom-scrollbar mt-3 max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-black/30 p-4 font-mono text-xs leading-relaxed text-slate-400">
                        {detail.rawText}
                      </pre>
                    </CollapsibleContent>
                  </Collapsible>
                ) : null}
              </div>
            </GlassCard>
          ) : (
            <GlassCard className="flex min-h-[420px] flex-col items-center justify-center gap-3 p-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05]">
                <MousePointerClick
                  aria-hidden="true"
                  className="size-5 text-violet-300"
                />
              </span>
              <p className="text-sm font-semibold text-slate-200">
                Select a resume to see the parsed breakdown
              </p>
              <p className="max-w-sm text-xs leading-relaxed text-slate-500">
                Pick any resume on the left to inspect contact details, experience,
                education, projects and the skills extracted into your profile.
              </p>
            </GlassCard>
          )}
        </div>
      </div>

      {/* Delete confirmation */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="border-white/10 bg-[#0a1122]">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete resume?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes {deleteTarget?.fileName ?? "this resume"}{" "}
              together with its extracted text and parsed data. Skills that were
              extracted from it will also be removed from your skill graph.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-500 text-white hover:bg-rose-400 focus-visible:ring-rose-400/40"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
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
