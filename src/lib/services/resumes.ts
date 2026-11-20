// ============================================================================
// CareerPilot AI — Resume & Skills Contracts (Phase 3)
// ============================================================================
// Zod schemas + TypeScript DTOs for the Resume Intelligence module. Shared by
// the route handlers, the service layer and the frontend, so both sides agree
// on one contract. The structured parse output (ParsedResume) is produced by
// the FastAPI AI service (heuristic NLP engine; LLM-assisted when a key is
// configured) and stored verbatim in Resume.parsedJson.
// ============================================================================

import { z } from "zod";

// ---------------------------------------------------------------------------
// Upload constraints (enforced server-side, mirrored in the UI)
// ---------------------------------------------------------------------------
export const RESUME_UPLOAD = {
  MAX_FILE_SIZE: 5 * 1024 * 1024,
  ACCEPTED_EXTENSIONS: [".pdf", ".docx", ".txt", ".md"] as const,
  ACCEPT_ATTRIBUTE: ".pdf,.docx,.txt,.md",
  /** Minimum characters of extractable text below which a document is
   *  considered unreadable (e.g. a scanned image without OCR). */
  MIN_TEXT_LENGTH: 50,
  MAX_PASTE_LENGTH: 60000,
  MAX_SKILLS_PERSISTED: 60,
} as const;

// ---------------------------------------------------------------------------
// Structured parse output (camelCase JSON produced by the AI service)
// ---------------------------------------------------------------------------
export interface ParsedResumeContact {
  name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  linkedin: string | null;
  github: string | null;
  portfolio: string | null;
}

export interface ParsedEducationEntry {
  degree: string;
  field: string | null;
  institution: string | null;
  startYear: number | null;
  endYear: number | null;
  grade: string | null;
}

export interface ParsedExperienceEntry {
  title: string | null;
  company: string | null;
  startDate: string | null;
  endDate: string | null;
  durationYears: number | null;
  current: boolean;
  bullets: string[];
}

export interface ParsedProjectEntry {
  name: string;
  description: string | null;
  technologies: string[];
  url: string | null;
}

export interface ParsedCertificationEntry {
  name: string;
  issuer: string | null;
  year: number | null;
}

export interface ParsedResume {
  contact: ParsedResumeContact | null;
  education: ParsedEducationEntry[];
  experience: ParsedExperienceEntry[];
  projects: ParsedProjectEntry[];
  certifications: ParsedCertificationEntry[];
  summary: string | null;
  totalExperienceYears: number | null;
  /** Extraction provenance, e.g. "heuristic-regex-v1" or "heuristic+llm". */
  engine: string;
  /** Section headers detected in the document. */
  sectionsDetected: string[];
}

/** Skill entry returned by POST /ai/resume/skills. */
export interface ExtractedSkill {
  name: string;
  category: string | null;
  /** 0..1 extraction confidence. */
  confidence: number;
  aliases: string[];
}

export interface SkillExtractionResult {
  skills: ExtractedSkill[];
  engine: string;
}

// ---------------------------------------------------------------------------
// Resume DTOs
// ---------------------------------------------------------------------------
export const RESUME_STATUSES = ["UPLOADED", "PARSING", "PARSED", "FAILED"] as const;
export type ResumeStatus = (typeof RESUME_STATUSES)[number];

export interface ResumeDto {
  id: string;
  userId: string;
  fileName: string;
  mimeType: string | null;
  fileSize: number | null;
  wordCount: number | null;
  status: ResumeStatus;
  atsScore: number | null;
  parseEngine: string | null;
  parseError: string | null;
  parsed: ParsedResume | null;
  rawText: string | null;
  skillCount: number;
  createdAt: string;
  updatedAt: string;
}

/** List variant — omits the bulky rawText + parsed payload. */
export interface ResumeSummaryDto {
  id: string;
  userId: string;
  fileName: string;
  mimeType: string | null;
  fileSize: number | null;
  wordCount: number | null;
  status: ResumeStatus;
  atsScore: number | null;
  parseEngine: string | null;
  parseError: string | null;
  skillCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ResumeListDto {
  resumes: ResumeSummaryDto[];
}

// ---------------------------------------------------------------------------
// Skills DTOs
// ---------------------------------------------------------------------------
export interface TaxonomySkillDto {
  id: string;
  name: string;
  category: string | null;
}

export interface CandidateSkillDto {
  skillId: string;
  name: string;
  category: string | null;
  /** 0..1 confidence (extraction) — null for manual entries. */
  proficiency: number | null;
  yearsExperience: number | null;
  source: string;
  resumeId: string | null;
}

export interface CandidateSkillsDto {
  skills: CandidateSkillDto[];
}

export interface TaxonomySkillListDto {
  skills: TaxonomySkillDto[];
}

export const SkillSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(80, "Search query must be 80 characters or fewer")
    .optional()
    .default(""),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .optional()
    .default(50),
});
export type SkillSearchQuery = z.infer<typeof SkillSearchQuerySchema>;

export const ResumeListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});
export type ResumeListQuery = z.infer<typeof ResumeListQuerySchema>;

// ---------------------------------------------------------------------------
// Internal helper types
// ---------------------------------------------------------------------------
export interface ExtractResumeTextResult {
  text: string;
  extractor: "pdf" | "docx" | "text";
  mimeType: string | null;
}
