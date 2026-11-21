// ============================================================================
// CareerPilot AI — Job Matching Service (Phase 3)
// ============================================================================
// Job description CRUD and resume-to-job matching orchestration with
// ownership checks. Job-post skill extraction reuses the AI service's
// taxonomy NER (matching-ai bridge); match reports come from the lexical
// matching engine and persist into resume_matches (one row per resume/job
// pair — re-running a match updates it in place).
//
// Failure policy: invalid input/ownership failures surface as 4xx before any
// write. AI extraction failures during job creation are non-fatal (the post
// is saved without demand-side skills; matching re-extracts at match time).
// An AI failure during matching surfaces as 502 and nothing is persisted.
// ============================================================================

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { Errors } from "@/lib/api/errors";
import { requestMatchScore } from "@/lib/services/matching-ai";
import { requestSkillExtraction } from "@/lib/services/resume-ai";
import {
  JOB_LIMITS,
  type CreateJobInput,
  type JobDescriptionDto,
  type JobListDto,
  type JobParsedPayload,
  type JobSkillDemand,
  type MatchDto,
  type MatchListDto,
  type MatchListQuery,
  type MatchRunDto,
} from "@/lib/services/jobs";

type JobRowWithCount = Prisma.JobDescriptionGetPayload<{
  include: { _count: { select: { matches: true } } };
}>;

type MatchRowWithRelations = Prisma.ResumeMatchGetPayload<{
  include: {
    resume: { select: { id: true; fileName: true; status: true } };
    job: { select: { id: true; title: true; company: true } };
  };
}>;

// ---------------------------------------------------------------------------
// DTO mapping
// ---------------------------------------------------------------------------

function parseSkillsPayload(raw: string | null): {
  skills: JobParsedPayload["skills"] | null;
  engine: string | null;
} {
  if (!raw) return { skills: null, engine: null };
  try {
    const payload = JSON.parse(raw) as Partial<JobParsedPayload>;
    if (!Array.isArray(payload.skills)) return { skills: null, engine: null };
    return {
      skills: payload.skills.filter(
        (s): s is JobParsedPayload["skills"][number] =>
          typeof s?.name === "string" && s.name.length > 0
      ),
      engine: typeof payload.engine === "string" ? payload.engine : null,
    };
  } catch {
    return { skills: null, engine: null };
  }
}

function parseStringArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function toJobDto(row: JobRowWithCount): JobDescriptionDto {
  const { skills, engine } = parseSkillsPayload(row.parsedJson);
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    company: row.company,
    location: row.location,
    employmentType: row.employmentType,
    seniority: row.seniority,
    salaryRange: row.salaryRange,
    skills,
    extractEngine: engine,
    matchCount: row._count.matches,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toMatchDto(row: MatchRowWithRelations): MatchDto {
  const resumeStatus = row.resume.status as MatchDto["resume"]["status"];
  return {
    id: row.id,
    resumeId: row.resumeId,
    jobId: row.jobId,
    matchScore: row.matchScore,
    semanticScore: row.semanticScore,
    keywordScore: row.keywordScore,
    matchedSkills: parseStringArray(row.matchedSkillsJson),
    missingSkills: parseStringArray(row.missingSkillsJson),
    extraSkills: parseStringArray(row.extraSkillsJson),
    summary: row.summary,
    engine: row.engine,
    resume: {
      id: row.resume.id,
      fileName: row.resume.fileName,
      status: resumeStatus,
    },
    job: {
      id: row.job.id,
      title: row.job.title,
      company: row.job.company,
    },
    createdAt: row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Ownership-checked row loading (404 to avoid leaking existence)
// ---------------------------------------------------------------------------

async function getOwnedJob(userId: string, jobId: string): Promise<JobRowWithCount> {
  const row = await db.jobDescription.findUnique({
    where: { id: jobId },
    include: { _count: { select: { matches: true } } },
  });
  if (!row || row.userId !== userId) {
    throw Errors.notFound("Job description not found.");
  }
  return row;
}

async function getOwnedResumeRow(
  userId: string,
  resumeId: string
): Promise<{ id: string; status: string; rawText: string | null }> {
  const row = await db.resume.findUnique({
    where: { id: resumeId },
    select: { id: true, userId: true, status: true, rawText: true },
  });
  if (!row || row.userId !== userId) {
    throw Errors.notFound("Resume not found.");
  }
  return row;
}

// ---------------------------------------------------------------------------
// Job descriptions
// ---------------------------------------------------------------------------

export async function createJob(userId: string, input: CreateJobInput): Promise<{ job: JobDescriptionDto }> {
  const existing = await db.jobDescription.count({ where: { userId } });
  if (existing >= JOB_LIMITS.MAX_JOBS) {
    throw Errors.unprocessable(
      `You have reached the limit of ${JOB_LIMITS.MAX_JOBS} saved job descriptions. Delete one to add another.`
    );
  }

  // Demand-side skill extraction is best-effort: matching re-runs the NER at
  // match time, so a transient AI outage must not block saving the post.
  let parsedJson: string | null = null;
  try {
    const extraction = await requestSkillExtraction(input.text);
    parsedJson = JSON.stringify({
      skills: extraction.skills.slice(0, JOB_LIMITS.MAX_SKILLS_PERSISTED),
      engine: extraction.engine,
      extractedAt: new Date().toISOString(),
    } satisfies JobParsedPayload);
  } catch {
    parsedJson = null;
  }

  const created = await db.jobDescription.create({
    data: {
      userId,
      title: input.title,
      company: input.company || null,
      location: input.location || null,
      employmentType: input.employmentType ?? null,
      seniority: input.seniority || null,
      salaryRange: input.salaryRange || null,
      rawText: input.text,
      parsedJson,
    },
    include: { _count: { select: { matches: true } } },
  });
  return { job: toJobDto(created) };
}

export async function listJobs(userId: string, limit: number): Promise<JobListDto> {
  const rows = await db.jobDescription.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 100),
    include: { _count: { select: { matches: true } } },
  });
  return { jobs: rows.map(toJobDto) };
}

export async function getJobDetail(userId: string, jobId: string): Promise<{ job: JobDescriptionDto }> {
  return { job: toJobDto(await getOwnedJob(userId, jobId)) };
}

export async function deleteJob(userId: string, jobId: string): Promise<{ deleted: boolean }> {
  await getOwnedJob(userId, jobId); // 404 when missing/not owned
  await db.jobDescription.delete({ where: { id: jobId } });
  return { deleted: true };
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

export async function matchResumeToJob(
  userId: string,
  jobId: string,
  resumeId: string
): Promise<MatchRunDto> {
  const job = await getOwnedJob(userId, jobId);
  const resume = await getOwnedResumeRow(userId, resumeId);

  if (resume.status === "PARSING") {
    throw Errors.unprocessable("This resume is still parsing — try again in a moment.");
  }
  if (resume.status !== "PARSED" || !resume.rawText || resume.rawText.length < 20) {
    throw Errors.unprocessable(
      "This resume has no usable parsed text. Re-run the parse from the Resume Analyzer, then match again."
    );
  }

  const result = await requestMatchScore({
    resumeText: resume.rawText,
    jobText: job.rawText,
  });

  const record = {
    matchScore: Math.max(0, Math.min(100, result.matchScore)),
    semanticScore: result.semanticScore,
    keywordScore: result.keywordScore,
    matchedSkillsJson: JSON.stringify(result.matchedSkills),
    missingSkillsJson: JSON.stringify(result.missingSkills),
    extraSkillsJson: JSON.stringify(result.extraSkills),
    summary: result.summary,
    engine: result.engine,
  };

  // One row per pair — re-running refreshes the stored report in place.
  const row = await db.resumeMatch.upsert({
    where: { resumeId_jobId: { resumeId, jobId } },
    update: record,
    create: { resumeId, jobId, ...record },
    include: {
      resume: { select: { id: true, fileName: true, status: true } },
      job: { select: { id: true, title: true, company: true } },
    },
  });

  return { match: toMatchDto(row), jobSkills: result.jobSkills, engine: result.engine };
}

export async function listMatches(
  userId: string,
  query: MatchListQuery
): Promise<MatchListDto> {
  const rows = await db.resumeMatch.findMany({
    where: {
      resume: { userId },
      job: { userId },
      ...(query.resumeId ? { resumeId: query.resumeId } : {}),
      ...(query.jobId ? { jobId: query.jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(query.limit, 1), 100),
    include: {
      resume: { select: { id: true, fileName: true, status: true } },
      job: { select: { id: true, title: true, company: true } },
    },
  });
  return { matches: rows.map(toMatchDto) };
}

export async function deleteMatch(userId: string, matchId: string): Promise<{ deleted: boolean }> {
  const row = await db.resumeMatch.findUnique({
    where: { id: matchId },
    select: { id: true, resume: { select: { userId: true } } },
  });
  if (!row || row.resume.userId !== userId) {
    throw Errors.notFound("Match not found.");
  }
  await db.resumeMatch.delete({ where: { id: matchId } });
  return { deleted: true };
}

// ---------------------------------------------------------------------------
// Suggestions (pure derivation, used by the API response and the UI)
// ---------------------------------------------------------------------------

/** Deterministic improvement suggestions from the skill gap + demand signals. */
export function buildSuggestions(
  missingSkills: string[],
  jobSkills: JobSkillDemand[],
  limit = 6
): string[] {
  const demand = new Map(jobSkills.map((s) => [s.name, s]));
  const ranked = missingSkills
    .map((name) => ({ name, signal: demand.get(name) }))
    .sort(
      (a, b) =>
        (b.signal?.confidence ?? 0) * (b.signal?.occurrences ?? 1) -
        (a.signal?.confidence ?? 0) * (a.signal?.occurrences ?? 1)
    )
    .slice(0, limit)
    .map(({ name, signal }) => {
      if (!signal) {
        return `Add verifiable evidence for “${name}” — it is required by this job but missing from your resume.`;
      }
      const times = signal.occurrences > 1 ? ` (appears ${signal.occurrences}× in the post)` : "";
      return `Add evidence for “${name}”${times}: a project, bullet or certification where you used it.`;
    });
  return ranked;
}
