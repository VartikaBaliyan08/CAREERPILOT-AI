"""Answer evaluation endpoint.

Foundation scaffold: the request contract is enforced below and the endpoint
returns a structured 501 (NOT_IMPLEMENTED) until the Phase 6 evaluator
(LLM rubric scoring + heuristics for structure metrics) lands.
"""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.responses import not_implemented
from app.services.answer_evaluator import AnswerEvaluatorService

# Registered service seam for Phase 6; import-only wiring (no calls yet).
_SERVICE_SEAMS = (AnswerEvaluatorService,)

router = APIRouter(prefix="/ai/evaluation", tags=["evaluation"])


class AnswerEvaluationRequest(BaseModel):
    """Input contract for POST /ai/evaluation/answer."""

    question_text: str = Field(min_length=5, description="The asked question (>= 5 chars).")
    answer_text: str = Field(min_length=5, description="The candidate's answer (>= 5 chars).")
    rubric_points: list[str] | None = Field(
        default=None, description="Optional rubric points a strong answer should cover."
    )
    role: str | None = Field(default=None, description="Target role for context-aware scoring.")


class AnswerEvaluationResult(BaseModel):
    """Output contract for POST /ai/evaluation/answer (Phase 6 feedback)."""

    content_score: float
    clarity_score: float
    relevance_score: float
    structure_score: float
    overall_score: float
    strengths: list[str]
    improvements: list[str]
    suggested_answer: str | None = None
    feedback: str | None = None


@router.post(
    "/answer",
    response_model=AnswerEvaluationResult,
    responses={501: {"description": "Module not implemented yet."}},
)
def evaluate_answer(payload: AnswerEvaluationRequest) -> AnswerEvaluationResult:
    """Evaluate an interview answer against its question and rubric.

    Planned behavior (Phase 6): score content, clarity, relevance and
    structure (rubric coverage via the LLM, structural heuristics locally),
    aggregate an overall score, and produce strengths, concrete improvements,
    an optional model answer and a narrative feedback paragraph.
    """
    return not_implemented("answer-evaluation", "Phase 6")
