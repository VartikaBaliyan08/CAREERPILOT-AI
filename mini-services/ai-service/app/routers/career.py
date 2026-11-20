"""Career roadmap recommendation endpoint.

Foundation scaffold: the request contract is enforced below and the endpoint
returns a structured 501 (NOT_IMPLEMENTED) until the Phase 7 advisor
(LLM-driven planning grounded in the skill taxonomy) lands.
"""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.responses import not_implemented
from app.services.career_advisor import CareerAdvisorService

# Registered service seam for Phase 7; import-only wiring (no calls yet).
_SERVICE_SEAMS = (CareerAdvisorService,)

router = APIRouter(prefix="/ai/career", tags=["career"])


class RoadmapRequest(BaseModel):
    """Input contract for POST /ai/career/roadmap."""

    current_role: str | None = Field(default=None, description="Candidate's current role.")
    target_role: str = Field(min_length=2, description="Role the candidate aims for.")
    current_level: str | None = Field(default=None, description="Current level, e.g. 'Mid'.")
    target_level: str | None = Field(default=None, description="Target level, e.g. 'Senior'.")
    timeline_months: int = Field(default=6, ge=1, le=36, description="Plan horizon in months.")
    skill_gaps: list[str] | None = Field(
        default=None, description="Known skill gaps to address in the plan."
    )


class RoadmapResult(BaseModel):
    """Output contract for POST /ai/career/roadmap (Phase 7 plan).

    ``milestones`` are time-ordered plan phases; ``tasks`` are actionable
    items linked to milestones with effort estimates and skill coverage.
    """

    summary: str
    milestones: list[dict]
    tasks: list[dict]


@router.post(
    "/roadmap",
    response_model=RoadmapResult,
    responses={501: {"description": "Module not implemented yet."}},
)
def build_roadmap(payload: RoadmapRequest) -> RoadmapResult:
    """Build a personalized career roadmap toward the target role.

    Planned behavior (Phase 7): reason over current vs. target role/level and
    known skill gaps to lay out milestones across ``timeline_months``, then
    break each milestone into concrete tasks (learning, projects, practice)
    with effort estimates and a summary of the overall trajectory.
    """
    return not_implemented("career-recommendations", "Phase 7")
