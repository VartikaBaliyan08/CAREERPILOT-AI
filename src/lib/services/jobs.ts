// ============================================================================
// CareerPilot AI — Jobs & Matching Contracts (Phase 3)
// ============================================================================
// Zod schemas + TypeScript DTOs for the Job Matching & Skill Gap module.
// Shared by the route handlers, the service layer and the frontend, so both
// sides agree on one contract. Structured skill extraction for job posts and
// the match report itself are produced by the FastAPI AI service (lexical
// engine) and either stored verbatim (JobDescription.parsedJson) or mapped
// into ResumeMatch columns.
// ============================================================================

import { z } from "zod";
import type { ResumeStatus } from "@/lib/services/resumes";

// ---------------------------------------------------------------------------
// Job post constraints (enforced server-side, mirrored in the UI)
// ---------------------------------------------------------------------------
export const JOB_LIMITS = {
  MIN_TITLE_LENGTH: 4,
  MAX_TITLE_LENGTH: 120,
  MAX_COMPANY_LENGTH: 120,
  MAX_LOCATION_LENGTH: 120,
  MAX_SENIORITY_LENGTH: 40,
  MAX_SALARY_LENGTH: 60,
  /** Minimum characters of job text below which matching is unreliable. */
  MIN_TEXT_LENGTH: 50,
  MAX_TEXT_LENGTH: 30000,
  /** Soft cap on saved job descriptions per user. */
  MAX_JOBS: 50,
  MAX_SKILLS_PERSISTED: 60,
} as const;

export const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

// ---------------------------------------------------------------------------
// Job description DTOs
// ---------------------------------------------------------------------------

/** Skill demanded by a job post (extraction output, persisted in parsedJson). */
export interface JobSkillHit {
  name: string;
  category: string | null;
  /** 0..1 extraction confidence. */
  confidence: number;
  aliases: string[];
}

export interface JobParsedPayload {
  skills: JobSkillHit[];
  engine: string;
  extractedAt: string;
}

export interface JobDescriptionDto {
  id: string;
  userId: string;
  title: string;
  company: string | null;
  location: string | null;
  employmentType: string | null;
  seniority: string | null;
  salaryRange: string | null;
  /** Demand-side skills extracted from the post (null when extraction failed). */
  skills: JobSkillHit[] | null;
  extractEngine: string | null;
  matchCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface JobListDto {
  jobs: JobDescriptionDto[];
}

export const CreateJobSchema = z.object({
  title: z
    .string()
    .trim()
    .min(JOB_LIMITS.MIN_TITLE_LENGTH, "Job title must be at least 4 characters")
    .max(JOB_LIMITS.MAX_TITLE_LENGTH, "Job title must be 120 characters or fewer"),
  company: z.string().trim().max(JOB_LIMITS.MAX_COMPANY_LENGTH).optional().default(""),
  location: z.string().trim().max(JOB_LIMITS.MAX_LOCATION_LENGTH).optional().default(""),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"]).optional(),
  seniority: z.string().trim().max(JOB_LIMITS.MAX_SENIORITY_LENGTH).optional().default(""),
  salaryRange: z.string().trim().max(JOB_LIMITS.MAX_SALARY_LENGTH).optional().default(""),
  text: z
    .string()
    .trim()
    .min(JOB_LIMITS.MIN_TEXT_LENGTH, "Job description must contain at least 50 characters")
    .max(JOB_LIMITS.MAX_TEXT_LENGTH, "Job description must not exceed 30000 characters"),
});
export type CreateJobInput = z.infer<typeof CreateJobSchema>;

export const JobListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});
export type JobListQuery = z.infer<typeof JobListQuerySchema>;

// ---------------------------------------------------------------------------
// Match DTOs
// ---------------------------------------------------------------------------

export const MATCH_STATUSES = ["STALE", "CURRENT"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export interface MatchDto {
  id: string;
  resumeId: string;
  jobId: string;
  /** 0..100 overall fit. */
  matchScore: number;
  /** 0..100 sub-scores (null when the engine could not compute them). */
  semanticScore: number | null;
  keywordScore: number | null;
  matchedSkills: string[];
  missingSkills: string[];
  extraSkills: string[];
  summary: string | null;
  /** Matching engine provenance, e.g. "lexical-tfidf-v1". */
  engine: string | null;
  resume: {
    id: string;
    fileName: string;
    status: ResumeStatus;
  };
  job: {
    id: string;
    title: string;
    company: string | null;
  };
  createdAt: string;
}

export interface MatchListDto {
  matches: MatchDto[];
}

/** POST /api/jobs/:id/match — the persisted match plus demand-side signals. */
export interface MatchRunDto {
  match: MatchDto;
  /** How strongly each job skill is demanded (drives the UI suggestions). */
  jobSkills: JobSkillDemand[];
  engine: string | null;
}

export interface JobSkillDemand {
  name: string;
  category: string | null;
  /** 0..1 extraction confidence in the job text. */
  confidence: number;
  /** Times the skill appears in the job post. */
  occurrences: number;
}

export const MatchRequestSchema = z.object({
  resumeId: z.string().min(1, "A resume is required"),
});
export type MatchRequestInput = z.infer<typeof MatchRequestSchema>;

export const MatchListQuerySchema = z.object({
  resumeId: z.string().min(1).optional(),
  jobId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});
export type MatchListQuery = z.infer<typeof MatchListQuerySchema>;
