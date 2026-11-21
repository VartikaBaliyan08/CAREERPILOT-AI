"""Standalone answer evaluation endpoint (real Phase 6 implementation).

``POST /ai/evaluation/answer`` — rubric-aligned evaluation of an interview
answer outside the live Interview Room loop. The same ``AnswerEvaluatorService``
that powers ``POST /ai/interview/evaluate`` scores the answer across content /
clarity / relevance / structure, derives strengths and improvements from the
observed signals (never invented), and produces a rubric-derived
suggested-answer outline plus a narrative feedback paragraph.

The result contract matches the room-flow evaluation (``feedback_text`` +
``engine``), so both flows map onto the same persistence shape.
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.answer_evaluator import AnswerEvaluatorService

_evaluator = AnswerEvaluatorService()

router = APIRouter(prefix="/ai/evaluation", tags=["evaluation"])

VALID_CATEGORIES = ("TECHNICAL", "BEHAVIORAL", "SYSTEM_DESIGN", "SITUATIONAL", "HR")


class AnswerEvaluationRequest(BaseModel):
    """Input contract for POST /ai/evaluation/answer."""

    question_text: str = Field(min_length=5, description="The asked question (>= 5 chars).")
    answer_text: str = Field(min_length=5, description="The candidate's answer (>= 5 chars).")
    rubric_points: list[str] | None = Field(
        default=None, description="Optional rubric points a strong answer should cover."
    )
    role: str | None = Field(default=None, description="Target role for context-aware scoring.")
    question_category: str | None = Field(
        default=None,
        description="TECHNICAL | BEHAVIORAL | SYSTEM_DESIGN | SITUATIONAL | HR (null = auto-detect).",
    )


class AnswerEvaluationResult(BaseModel):
    """Output contract for POST /ai/evaluation/answer.

    All scores are 0..100. ``suggested_answer`` is a rubric-derived outline
    (clearly labeled), not fabricated prose. ``engine`` carries provenance
    (``heuristic-rubric-v1`` in development-fallback mode).
    """

    content_score: float
    clarity_score: float
    relevance_score: float
    structure_score: float
    overall_score: float
    strengths: list[str]
    improvements: list[str]
    suggested_answer: str
    feedback_text: str
    engine: str


@router.post(
    "/answer",
    response_model=AnswerEvaluationResult,
    responses={422: {"description": "Invalid evaluation input."}},
)
def evaluate_answer(payload: AnswerEvaluationRequest) -> AnswerEvaluationResult:
    """Evaluate an interview answer against its question and rubric."""
    category = (
        payload.question_category.upper() if payload.question_category else None
    )
    if category is not None and category not in VALID_CATEGORIES:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "EVALUATION_ERROR",
                "message": (
                    "question_category must be one of "
                    f"{', '.join(VALID_CATEGORIES)} (or omitted for auto-detect)."
                ),
            },
        )
    try:
        evaluation = _evaluator.evaluate(
            payload.question_text,
            payload.answer_text,
            rubric_points=payload.rubric_points,
            role=payload.role,
            question_category=category,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "EVALUATION_ERROR", "message": str(exc)},
        ) from exc
    print(
        f"[evaluation-router] answer overall={evaluation['overall_score']} "
        f"answer_words~{len(payload.answer_text.split())} "
        f"category={category or 'auto'} rubric={len(payload.rubric_points or [])}",
        flush=True,
    )
    return AnswerEvaluationResult(**evaluation)
