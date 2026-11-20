"""Semantic job matching endpoint.

Foundation scaffold: the request contract is enforced below and the endpoint
returns a structured 501 (NOT_IMPLEMENTED) until the Phase 3 matching engine
(sentence-transformers embeddings + lexical keyword scoring) lands.
"""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.responses import not_implemented
from app.services.job_matcher import JobMatcherService

# Registered service seam for Phase 3; import-only wiring (no calls yet).
_SERVICE_SEAMS = (JobMatcherService,)

router = APIRouter(prefix="/ai/matching", tags=["matching"])


class MatchRequest(BaseModel):
    """Input contract for POST /ai/matching/score."""

    resume_text: str = Field(min_length=20, description="Resume text (>= 20 chars).")
    job_text: str = Field(min_length=20, description="Job description text (>= 20 chars).")
    taxonomy: list[str] | None = Field(
        default=None, description="Optional canonical skill taxonomy to match against."
    )


class MatchResult(BaseModel):
    """Output contract for POST /ai/matching/score (Phase 3 match report)."""

    match_score: float
    semantic_score: float
    keyword_score: float
    matched_skills: list[str]
    missing_skills: list[str]
    extra_skills: list[str]
    summary: str | None = None


@router.post(
    "/score",
    response_model=MatchResult,
    responses={501: {"description": "Module not implemented yet."}},
)
def score_match(payload: MatchRequest) -> MatchResult:
    """Score resume-to-job fit semantically and lexically.

    Planned behavior (Phase 3): embed resume and job texts with
    sentence-transformers, compute cosine semantic similarity, run keyword
    scoring against the taxonomy, and diff matched / missing / extra skills
    to produce an overall match score plus a short human-readable summary.
    """
    return not_implemented("semantic-matching", "Phase 3")
