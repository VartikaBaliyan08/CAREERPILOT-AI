"""Career roadmap recommendation endpoint (live, Phase 7).

POST /ai/career/roadmap builds a personalized, time-phased roadmap toward a
target role. The deterministic planner ("heuristic-planner-v1") sequences the
supplied skill gaps across 2–4 named milestones, expands each gap into
learning + practice tasks, and adds portfolio, certification, networking and
interview-readiness work. An LLM seam exists for richer planning when an
OpenAI-compatible key is configured; until then the deterministic plan is
always used and labelled via ``engine``.
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.career_advisor import CareerAdvisorService

# Registered service seam (Phase 7 advisor wired below).
_SERVICE_SEAMS = (CareerAdvisorService,)
_advisor = CareerAdvisorService()

router = APIRouter(prefix="/ai/career", tags=["career"])


class RoadmapRequest(BaseModel):
    """Input contract for POST /ai/career/roadmap."""

    current_role: str | None = Field(default=None, description="Candidate's current role.")
    target_role: str = Field(min_length=2, description="Role the candidate aims for.")
    current_level: str | None = Field(default=None, description="Current level, e.g. 'MID'.")
    target_level: str | None = Field(default=None, description="Target level, e.g. 'SENIOR'.")
    timeline_months: int = Field(default=6, ge=1, le=36, description="Plan horizon in months.")
    skill_gaps: list[str] | None = Field(
        default=None, description="Known skill gaps to address in the plan (highest demand first)."
    )


class RoadmapResult(BaseModel):
    """Output contract for POST /ai/career/roadmap.

    ``milestones`` are time-ordered plan phases; ``tasks`` are actionable
    items linked to milestones with effort estimates and skill coverage.
    ``engine`` carries planner provenance so the UI can label the output.
    """

    summary: str
    engine: str
    milestones: list[dict]
    tasks: list[dict]


@router.post(
    "/roadmap",
    response_model=RoadmapResult,
    responses={422: {"description": "Planning input rejected."}},
)
def build_roadmap(payload: RoadmapRequest) -> RoadmapResult:
    """Build a personalized career roadmap toward the target role."""
    try:
        result = _advisor.build_roadmap(
            target_role=payload.target_role,
            current_role=payload.current_role,
            current_level=payload.current_level,
            target_level=payload.target_level,
            timeline_months=payload.timeline_months,
            skill_gaps=payload.skill_gaps,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "ROADMAP_ERROR", "message": str(exc)},
        ) from exc
    llm_plan = _advisor._llm_plan(
        {
            "target_role": payload.target_role,
            "timeline_months": payload.timeline_months,
            "skill_gaps": payload.skill_gaps or [],
        }
    )
    if llm_plan is not None:  # pragma: no cover - LLM seam reserved for live mode
        result = llm_plan
    return result
