// ============================================================================
// CareerPilot AI — Matching NLP Bridge (Phase 3)
// ============================================================================
// Calls the FastAPI AI service for resume-to-job match scoring. The lexical
// engine diffes matched / missing / extra skills and returns 0..100 scores
// plus job-side demand signals used for improvement suggestions.
// ============================================================================

import { aiPost } from "@/lib/services/resume-ai";
import type { JobSkillDemand } from "@/lib/services/jobs";

const MATCH_TIMEOUT_MS = 20000;

export interface AiMatchResult {
  matchScore: number;
  semanticScore: number | null;
  keywordScore: number | null;
  matchedSkills: string[];
  missingSkills: string[];
  extraSkills: string[];
  summary: string | null;
  engine: string;
  jobSkills: JobSkillDemand[];
}

interface AiMatchPayload {
  match_score: number;
  semantic_score: number | null;
  keyword_score: number | null;
  matched_skills: string[];
  missing_skills: string[];
  extra_skills: string[];
  summary: string | null;
  engine: string;
  job_skills: { name: string; category: string | null; confidence: number; occurrences: number }[];
}

function mapResult(payload: AiMatchPayload): AiMatchResult {
  return {
    matchScore: Number(payload.match_score) || 0,
    semanticScore:
      payload.semantic_score === null || payload.semantic_score === undefined
        ? null
        : Number(payload.semantic_score),
    keywordScore:
      payload.keyword_score === null || payload.keyword_score === undefined
        ? null
        : Number(payload.keyword_score),
    matchedSkills: Array.isArray(payload.matched_skills) ? payload.matched_skills : [],
    missingSkills: Array.isArray(payload.missing_skills) ? payload.missing_skills : [],
    extraSkills: Array.isArray(payload.extra_skills) ? payload.extra_skills : [],
    summary: payload.summary ?? null,
    engine: payload.engine ?? "unknown",
    jobSkills: Array.isArray(payload.job_skills)
      ? payload.job_skills.map((s) => ({
          name: s.name,
          category: s.category ?? null,
          confidence: Number(s.confidence) || 0,
          occurrences: Number(s.occurrences) || 1,
        }))
      : [],
  };
}

export async function requestMatchScore(input: {
  resumeText: string;
  jobText: string;
  taxonomy?: string[] | null;
}): Promise<AiMatchResult> {
  const payload = await aiPost<AiMatchPayload>(
    "/ai/matching/score",
    {
      resume_text: input.resumeText,
      job_text: input.jobText,
      ...(input.taxonomy && input.taxonomy.length > 0
        ? { taxonomy: input.taxonomy }
        : {}),
    },
    MATCH_TIMEOUT_MS
  );
  return mapResult(payload);
}
