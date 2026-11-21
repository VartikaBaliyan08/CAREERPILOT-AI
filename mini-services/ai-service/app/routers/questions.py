"""Interview question generation endpoint.

Real Phase 4 implementation. Runs the offline personalized engine
(``QuestionGeneratorService``): resume/job context is mined for probe skills,
experience, projects and leadership signals, the question count is allocated
across categories, and every question carries its difficulty tier and a
category-aware scoring rubric for Phase 6 answer evaluation.
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.question_generator import QuestionGeneratorService

router = APIRouter(prefix="/ai/questions", tags=["questions"])

_generator = QuestionGeneratorService()


class QuestionGenerationRequest(BaseModel):
    """Input contract for POST /ai/questions/generate."""

    role: str = Field(min_length=2, description="Target role, e.g. 'Frontend Engineer'.")
    seniority: str | None = Field(default=None, description="Seniority level, e.g. 'Senior'.")
    resume_context: str | None = Field(default=None, description="Resume text for personalization.")
    job_context: str | None = Field(default=None, description="Job description text for targeting.")
    count: int = Field(default=6, ge=1, le=20, description="Number of questions to generate.")
    difficulty: str = Field(default="MEDIUM", description="EASY | MEDIUM | HARD | MIXED.")
    categories: list[str] | None = Field(
        default=None, description="Optional category filter (TECHNICAL, BEHAVIORAL, ...)."
    )


class QuestionGenerationResult(BaseModel):
    """Output contract for POST /ai/questions/generate.

    Each entry in ``questions`` is shaped ``{text, category, difficulty,
    skill_tag, rubric_points}``: the question text, its category, difficulty
    level, the primary skill it probes, and rubric points a strong answer
    should hit (consumed by Phase 6 answer evaluation).
    """

    questions: list[dict] = []
    engine: str


@router.post(
    "/generate",
    response_model=QuestionGenerationResult,
    responses={422: {"description": "Invalid generation input."}},
)
def generate_questions(payload: QuestionGenerationRequest) -> QuestionGenerationResult:
    """Generate a tailored interview question set (personalized templates)."""
    try:
        questions = _generator.generate(
            payload.role,
            seniority=payload.seniority,
            resume_context=payload.resume_context,
            job_context=payload.job_context,
            count=payload.count,
            difficulty=payload.difficulty,
            categories=payload.categories,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "GENERATION_ERROR", "message": str(exc)},
        ) from exc
    print(
        f"[questions-router] generated={len(questions)} role={payload.role!r} "
        f"difficulty={payload.difficulty} categories={payload.categories or 'default'}",
        flush=True,
    )
    return QuestionGenerationResult(questions=questions, engine="heuristic-templates-v1")
