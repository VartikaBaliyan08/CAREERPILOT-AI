"""Semantic job matching endpoint.

Real Phase 3 implementation. Runs the offline lexical engine
(``JobMatcherService``): taxonomy-aligned skill extraction on both sides,
confidence-weighted keyword coverage, smoothed TF-IDF cosine similarity,
matched / missing / extra skill diffing and a templated fit summary.

Every result carries an ``engine`` field so downstream consumers can label
the provenance honestly (heuristic fallback vs. LLM-assisted once the key
configuration lands).
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.job_matcher import JobMatcherService
from app.services.skill_extractor import SkillExtractorService

router = APIRouter(prefix="/ai/matching", tags=["matching"])

_matcher = JobMatcherService(SkillExtractorService())


class MatchRequest(BaseModel):
    """Input contract for POST /ai/matching/score."""

    resume_text: str = Field(min_length=20, description="Resume text (>= 20 chars).")
    job_text: str = Field(min_length=20, description="Job description text (>= 20 chars).")
    taxonomy: list[str] | None = Field(
        default=None, description="Optional canonical skill taxonomy to match against."
    )


class JobSkillDemand(BaseModel):
    """A skill demanded by the job post, with its demand strength."""

    name: str
    category: str | None = None
    confidence: float = Field(ge=0.0, le=1.0)
    occurrences: int = Field(ge=1)


class MatchResult(BaseModel):
    """Output contract for POST /ai/matching/score (match report).

    Scores are expressed 0..100. ``job_skills`` is the demand-side signal the
    Next.js backend forwards to the UI for prioritized improvement suggestions;
    it is not persisted with the match.
    """

    match_score: float
    semantic_score: float | None = None
    keyword_score: float | None = None
    matched_skills: list[str] = []
    missing_skills: list[str] = []
    extra_skills: list[str] = []
    summary: str | None = None
    engine: str
    job_skills: list[JobSkillDemand] = []


@router.post(
    "/score",
    response_model=MatchResult,
    responses={422: {"description": "Text too short to match."}},
)
def score_match(payload: MatchRequest) -> MatchResult:
    """Score resume-to-job fit (lexical engine: coverage + TF-IDF cosine)."""
    try:
        result = _matcher.score(payload.resume_text, payload.job_text, payload.taxonomy)
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "MATCH_ERROR", "message": str(exc)},
        ) from exc
    print(
        f"[matching-router] score={result['match_score']} "
        f"keyword={result['keyword_score']} semantic={result['semantic_score']} "
        f"matched={len(result['matched_skills'])} missing={len(result['missing_skills'])}",
        flush=True,
    )
    return result
