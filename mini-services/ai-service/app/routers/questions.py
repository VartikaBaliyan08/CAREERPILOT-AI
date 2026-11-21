"""Interview question generation endpoint.

Foundation scaffold: the request contract is enforced below and the endpoint
returns a structured 501 (NOT_IMPLEMENTED) until the Phase 4 generator
(LLM via OpenAI API with deterministic fallback templates) lands.
"""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.responses import not_implemented
from app.services.question_generator import QuestionGeneratorService

# Registered service seam for Phase 4; import-only wiring (no calls yet).
_SERVICE_SEAMS = (QuestionGeneratorService,)

router = APIRouter(prefix="/ai/questions", tags=["questions"])


class QuestionGenerationRequest(BaseModel):
    """Input contract for POST /ai/questions/generate."""

    role: str = Field(min_length=2, description="Target role, e.g. 'Frontend Engineer'.")
    seniority: str | None = Field(default=None, description="Seniority level, e.g. 'Senior'.")
    resume_context: str | None = Field(default=None, description="Resume-derived context.")
    job_context: str | None = Field(default=None, description="Job description context.")
    count: int = Field(default=6, ge=1, le=20, description="Number of questions to generate.")
    difficulty: str = Field(default="MEDIUM", description="MEDIUM | HARD | MIXED.")
    categories: list[str] | None = Field(
        default=None, description="Optional category filter (behavioral, technical, system design...)."
    )


class QuestionGenerationResult(BaseModel):
    """Output contract for POST /ai/questions/generate.

    Each entry in ``questions`` is a dict shaped ``{text, category,
    difficulty, skill_tag, rubric_points}``: the question text, its category,
    difficulty level, the primary skill it probes, and rubric points a strong
    answer should hit.
    """

    questions: list[dict] = []


@router.post(
    "/generate",
    response_model=QuestionGenerationResult,
    responses={501: {"description": "Module not implemented yet."}},
)
def generate_questions(payload: QuestionGenerationRequest) -> QuestionGenerationResult:
    """Generate a tailored interview question set.

    Planned behavior (Phase 4): combine role, seniority, resume and job
    context to produce ``count`` questions across requested categories and
    difficulty, each tagged with a skill and paired with rubric points for
    later answer evaluation (Phase 6).
    """
    return not_implemented("question-generation", "Phase 4")
