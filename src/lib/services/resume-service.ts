// ============================================================================
// CareerPilot AI — Resume Service (Phase 3)
// ============================================================================
// Upload, list, detail, delete and re-parse orchestration with ownership
// checks. Binary text extraction lives in resume-text.ts; NLP lives in the
// AI service (resume-ai.ts bridge). Extracted skills are normalized into the
// taxonomy (skills) and the candidate skill graph (candidate_skills).
//
// Failure policy: extraction/validation failures happen BEFORE a row is
// created and surface as 4xx envelopes. NLP pipeline failures happen AFTER
// the row exists — the resume is persisted with status FAILED + parseError
// so the user can retry via Re-parse instead of losing the upload.
// ============================================================================

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, Errors } from "@/lib/api/errors";
import { countWords, extractResumeText } from "@/lib/services/resume-text";
import {
  requestResumeParse,
  requestSkillExtraction,
  resumeUpstreamMessage,
} from "@/lib/services/resume-ai";
import {
  RESUME_STATUSES,
  RESUME_UPLOAD,
  type CandidateSkillDto,
  type ParsedResume,
  type ResumeDto,
  type ResumeListDto,
  type ResumeStatus,
  type ResumeSummaryDto,
  type ExtractedSkill,
} from "@/lib/services/resumes";

type ResumeRowWithCount = Prisma.ResumeGetPayload<{
  include: { _count: { select: { skills: true } } };
}>;

// ---------------------------------------------------------------------------
// DTO mapping
// ---------------------------------------------------------------------------

function coerceStatus(raw: string): ResumeStatus {
  return (RESUME_STATUSES as readonly string[]).includes(raw)
    ? (raw as ResumeStatus)
    : "UPLOADED";
}

export function toResumeDto(row: ResumeRowWithCount): ResumeDto {
  let parsed: ParsedResume | null = null;
  if (row.parsedJson) {
    try {
      parsed = JSON.parse(row.parsedJson) as ParsedResume;
    } catch {
      parsed = null;
    }
  }
  return {
    id: row.id,
    userId: row.userId,
    fileName: row.fileName,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    wordCount: row.wordCount,
    status: coerceStatus(row.status),
    atsScore: row.atsScore,
    parseEngine: row.parseEngine,
    parseError: row.parseError,
    parsed,
    rawText: row.rawText,
    skillCount: row._count.skills,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toResumeSummaryDto(row: ResumeRowWithCount): ResumeSummaryDto {
  const { parsed: _parsed, rawText: _rawText, ...summary } = toResumeDto(row);
  return summary;
}

// ---------------------------------------------------------------------------
// Ownership-checked row loading
// ---------------------------------------------------------------------------

async function getOwnedResume(
  userId: string,
  resumeId: string
): Promise<ResumeRowWithCount> {
  const row = await db.resume.findUnique({
    where: { id: resumeId },
    include: { _count: { select: { skills: true } } },
  });
  // 404 (not 403) to avoid leaking the existence of other users' resources.
  if (!row || row.userId !== userId) {
    throw Errors.notFound("Resume not found.");
  }
  return row;
}

// ---------------------------------------------------------------------------
// Skill graph persistence
// ---------------------------------------------------------------------------

async function persistSkills(
  userId: string,
  resumeId: string,
  skills: ExtractedSkill[]
): Promise<void> {
  // A re-parse replaces this resume's contribution to the skill graph.
  await db.candidateSkill.deleteMany({ where: { resumeId } });

  const capped = skills.slice(0, RESUME_UPLOAD.MAX_SKILLS_PERSISTED);
  for (const entry of capped) {
    const name = typeof entry.name === "string" ? entry.name.trim() : "";
    if (!name || name.length > 80) continue;
    const confidence = Math.min(1, Math.max(0, Number(entry.confidence) || 0));
    let aliases: string[] = [];
    if (Array.isArray(entry.aliases)) {
      aliases = entry.aliases
        .filter((a): a is string => typeof a === "string")
        .slice(0, 8);
    }
    const category =
      typeof entry.category === "string" && entry.category.trim()
        ? entry.category.trim()
        : null;

    try {
      const skill = await db.skill.upsert({
        where: { name },
        update: {}, // first-seen category wins; avoid taxonomy churn
        create: { name, category, aliases: JSON.stringify(aliases) },
      });
      await db.candidateSkill.create({
        data: {
          userId,
          skillId: skill.id,
          resumeId,
          proficiency: confidence,
          source: "RESUME",
        },
      });
    } catch {
      // A single taxonomy insert failure must not fail the whole resume.
      continue;
    }
  }
}

// ---------------------------------------------------------------------------
// NLP pipeline (shared by upload + reparse)
// ---------------------------------------------------------------------------

/**
 * Deterministic resume readiness score (0..100), persisted to
 * `Resume.atsScore` and snapshotted as the RESUME_ATS progress metric.
 *
 * This is the project's clearly-labelled development heuristic — an ATS-style
 * document-quality check, NOT a semantic fit score. Factors:
 *   contact completeness (20) · section structure (20) · experience depth (20)
 *   · skill graph coverage (20) · text quality/quantification (20)
 * Clamped to 10..98: no resume is ever a perfect 0 or a guaranteed 100.
 */
export function computeResumeAtsScore(
  parsed: ParsedResume,
  text: string,
  skillCount: number
): number {
  let score = 0;

  // 1. Contact completeness (20): email, phone, location, a profile link.
  const contact = parsed.contact;
  if (contact) {
    const present = [
      contact.email,
      contact.phone,
      contact.location,
      contact.linkedin || contact.github || contact.portfolio,
    ].filter(Boolean).length;
    score += Math.round((present / 4) * 20);
  }

  // 2. Section structure (20): core sections the parser could find.
  const sections = new Set((parsed.sectionsDetected ?? []).map((s) => s.toLowerCase()));
  const coreSections = ["experience", "education", "skills", "projects", "certifications", "summary"];
  const found = coreSections.filter((s) => sections.has(s)).length;
  score += Math.min(20, Math.round((found / 4) * 20));

  // 3. Experience depth (20): entries logged + years of coverage.
  const experienceEntries = parsed.experience?.length ?? 0;
  const years = parsed.totalExperienceYears ?? 0;
  score += Math.min(12, experienceEntries * 4);
  score += Math.min(8, Math.round(years * 1.6));

  // 4. Skill graph coverage (20): extracted skills, saturating at 12.
  score += Math.min(20, Math.round((skillCount / 12) * 20));

  // 5. Text quality (20): length sweet spot + quantified bullets (digits/%).
  const words = countWords(text);
  const lengthScore =
    words >= 600 ? 10 : words >= 300 ? 8 : words >= 150 ? 5 : words >= 80 ? 2 : 0;
  score += lengthScore;
  const quantified = (text.match(/\d+([.,]\d+)*\s*%|\b\d{2,}\b/g) ?? []).length;
  score += Math.min(10, Math.floor(quantified / 3) * 2);

  return Math.round(Math.min(98, Math.max(10, score)) * 10) / 10;
}

async function runParsingPipeline(
  userId: string,
  resumeId: string,
  text: string,
  fileName: string,
  mimeType: string | null
): Promise<void> {
  const [parsed, skillResult] = await Promise.all([
    requestResumeParse({ text, fileName, mimeType }),
    requestSkillExtraction(text),
  ]);
  const skillCount = skillResult.skills.length;
  const atsScore = computeResumeAtsScore(parsed, text, skillCount);
  await db.resume.update({
    where: { id: resumeId },
    data: {
      status: "PARSED",
      parsedJson: JSON.stringify(parsed),
      parseEngine: parsed.engine ?? skillResult.engine ?? null,
      parseError: null,
      atsScore,
      wordCount: countWords(text),
    },
  });
  await persistSkills(userId, resumeId, skillResult.skills);

  // Progress snapshot feeds the RESUME_ATS trend (performance dashboard).
  try {
    await db.progressHistory.create({
      data: {
        userId,
        metric: "RESUME_ATS",
        value: atsScore,
        contextJson: JSON.stringify({ resumeId, fileName, skillCount }),
      },
    });
  } catch {
    // A metrics failure never blocks the parse pipeline.
  }
}

async function runPipelineOrMarkFailed(
  userId: string,
  resumeId: string,
  text: string,
  fileName: string,
  mimeType: string | null
): Promise<void> {
  try {
    await runParsingPipeline(userId, resumeId, text, fileName, mimeType);
  } catch (error) {
    const message =
      error instanceof AppError
        ? (resumeUpstreamMessage(error) ?? error.message)
        : "Unexpected error while parsing the resume.";
    await db.resume.update({
      where: { id: resumeId },
      data: { status: "FAILED", parseError: message.slice(0, 300) },
    }).catch(() => undefined);
    // Swallow: the FAILED resume (with parseError) is the source of truth.
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface UploadResumeInput {
  file: File | null;
  text: string | null;
}

export async function uploadResume(
  userId: string,
  input: UploadResumeInput
): Promise<ResumeDto> {
  const hasFile = input.file instanceof File && input.file.size > 0;
  const pasted = typeof input.text === "string" ? input.text.trim() : "";

  if (!hasFile && !pasted) {
    throw Errors.badRequest("Provide a resume file or pasted resume text.");
  }
  if (hasFile && pasted) {
    throw Errors.badRequest("Provide either a file or pasted text — not both.");
  }

  let text: string;
  let fileName: string;
  let mimeType: string | null;
  let fileSize: number | null;

  if (hasFile) {
    const file = input.file as File;
    const buffer = Buffer.from(await file.arrayBuffer());
    const extracted = await extractResumeText(file.name, file.type || null, buffer);
    text = extracted.text;
    fileName = file.name.slice(0, 160);
    mimeType =
      extracted.extractor === "pdf"
        ? "application/pdf"
        : extracted.extractor === "docx"
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "text/plain";
    fileSize = buffer.byteLength;
  } else {
    if (pasted.length < RESUME_UPLOAD.MIN_TEXT_LENGTH) {
      throw Errors.unprocessable(
        `Pasted resume text must contain at least ${RESUME_UPLOAD.MIN_TEXT_LENGTH} characters.`
      );
    }
    if (pasted.length > RESUME_UPLOAD.MAX_PASTE_LENGTH) {
      throw Errors.unprocessable(
        `Pasted resume text must not exceed ${RESUME_UPLOAD.MAX_PASTE_LENGTH} characters.`
      );
    }
    text = pasted;
    fileName = "pasted-resume.txt";
    mimeType = "text/plain";
    fileSize = Buffer.byteLength(text, "utf8");
  }

  const created = await db.resume.create({
    data: {
      userId,
      fileName,
      mimeType,
      fileSize,
      rawText: text,
      wordCount: countWords(text),
      status: "PARSING",
    },
    include: { _count: { select: { skills: true } } },
  });

  await runPipelineOrMarkFailed(userId, created.id, text, fileName, mimeType);
  return toResumeDto(await getOwnedResume(userId, created.id));
}

export async function listResumes(
  userId: string,
  limit: number
): Promise<ResumeListDto> {
  const rows = await db.resume.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 100),
    include: { _count: { select: { skills: true } } },
  });
  return { resumes: rows.map(toResumeSummaryDto) };
}

export async function getResumeDetail(
  userId: string,
  resumeId: string
): Promise<{ resume: ResumeDto }> {
  return { resume: toResumeDto(await getOwnedResume(userId, resumeId)) };
}

export async function deleteResume(
  userId: string,
  resumeId: string
): Promise<{ deleted: boolean }> {
  await getOwnedResume(userId, resumeId); // 404 when missing/not owned
  // candidate_skills rows reference the resume with onDelete: Cascade and
  // taxonomy rows stay for future matching — intentional.
  await db.resume.delete({ where: { id: resumeId } });
  return { deleted: true };
}

export async function reparseResume(
  userId: string,
  resumeId: string
): Promise<ResumeDto> {
  const row = await getOwnedResume(userId, resumeId);
  const text = row.rawText;
  if (!text || text.length < RESUME_UPLOAD.MIN_TEXT_LENGTH) {
    throw Errors.unprocessable(
      "No stored text to re-parse. Re-upload the original document instead."
    );
  }
  await db.resume.update({
    where: { id: resumeId },
    data: { status: "PARSING", parseError: null },
  });
  await runPipelineOrMarkFailed(
    userId,
    resumeId,
    text,
    row.fileName,
    row.mimeType
  );
  return toResumeDto(await getOwnedResume(userId, resumeId));
}

// ---------------------------------------------------------------------------
// Skills (candidate graph + taxonomy search)
// ---------------------------------------------------------------------------

export async function getMySkills(userId: string): Promise<{ skills: CandidateSkillDto[] }> {
  const rows = await db.candidateSkill.findMany({
    where: { userId },
    include: { skill: true },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  // One entry per skill — keep the highest-confidence observation.
  const best = new Map<string, CandidateSkillDto>();
  for (const row of rows) {
    const dto: CandidateSkillDto = {
      skillId: row.skillId,
      name: row.skill.name,
      category: row.skill.category,
      proficiency: row.proficiency,
      yearsExperience: row.yearsExperience,
      source: row.source,
      resumeId: row.resumeId,
    };
    const existing = best.get(row.skillId);
    if (!existing || ((dto.proficiency ?? 0) > (existing.proficiency ?? 0))) {
      best.set(row.skillId, dto);
    }
  }
  return {
    skills: Array.from(best.values()).sort(
      (a, b) =>
        (b.proficiency ?? 0) - (a.proficiency ?? 0) ||
        a.name.localeCompare(b.name)
    ),
  };
}

export async function searchTaxonomy(
  query: string,
  limit: number
): Promise<{ skills: { id: string; name: string; category: string | null }[] }> {
  const take = Math.min(Math.max(limit, 1), 200);
  const rows = await db.skill.findMany({
    where: query ? { name: { contains: query } } : undefined,
    orderBy: { name: "asc" },
    take,
  });
  return {
    skills: rows.map((s) => ({ id: s.id, name: s.name, category: s.category })),
  };
}
