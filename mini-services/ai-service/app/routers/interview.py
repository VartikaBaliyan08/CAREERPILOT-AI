"""Adaptive interviewing endpoints (real Phase 5 implementation).

Two contracts power the Interview Room:

- ``POST /ai/interview/evaluate`` — rubric-aligned, multi-dimensional answer
  scoring (content / clarity / relevance / structure + overall), with
  strengths, improvements and a rubric-derived suggested-answer outline.
- ``POST /ai/interview/next-question`` — adaptive selection: replays the
  session history to model performance, paces difficulty, detects weak-skill
  probes, then either keeps the next planned question or generates one
  targeted replacement — always with an explicit ``adaptation_reason``.
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.answer_evaluator import AnswerEvaluatorService
from app.services.interview_engine import InterviewEngineService

_evaluator = AnswerEvaluatorService()
_engine = InterviewEngineService()

router = APIRouter(prefix="/ai/interview", tags=["interview"])

VALID_DIFFICULTIES = ("EASY", "MEDIUM", "HARD", "MIXED")


# ---------------------------------------------------------------------------
# POST /ai/interview/evaluate
# ---------------------------------------------------------------------------

class EvaluateAnswerRequest(BaseModel):
    """Input contract for POST /ai/interview/evaluate."""

    question_text: str = Field(min_length=2, description="The question being answered.")
    answer_text: str = Field(min_length=1, description="The candidate's answer.")
    rubric_points: list[str] | None = Field(
        default=None, description="Rubric points a strong answer should hit."
    )
    role: str | None = Field(default=None, description="Target role, used in the suggested answer.")
    question_category: str | None = Field(
        default=None, description="TECHNICAL | BEHAVIORAL | SYSTEM_DESIGN | SITUATIONAL | HR."
    )


class EvaluateAnswerResult(BaseModel):
    """Output contract for POST /ai/interview/evaluate.

    All scores are 0..100. ``suggested_answer`` is a rubric-derived outline
    (clearly labeled), not fabricated prose.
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
    "/evaluate",
    response_model=EvaluateAnswerResult,
    responses={422: {"description": "Invalid evaluation input."}},
)
def evaluate_answer(payload: EvaluateAnswerRequest) -> EvaluateAnswerResult:
    """Score an answer against its rubric with actionable feedback."""
    try:
        evaluation = _evaluator.evaluate(
            payload.question_text,
            payload.answer_text,
            rubric_points=payload.rubric_points,
            role=payload.role,
            question_category=payload.question_category,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "EVALUATION_ERROR", "message": str(exc)},
        ) from exc
    print(
        f"[interview-router] evaluate overall={evaluation['overall_score']} "
        f"answer_words~{len(payload.answer_text.split())} category={payload.question_category or 'auto'}",
        flush=True,
    )
    return EvaluateAnswerResult(**evaluation)


# ---------------------------------------------------------------------------
# POST /ai/interview/next-question
# ---------------------------------------------------------------------------

class PlannedQuestion(BaseModel):
    """A remaining planned question, in session order."""

    id: str = Field(min_length=1, description="Persistent question id from the backend.")
    text: str = Field(min_length=2)
    category: str | None = None
    difficulty: str | None = None
    skill_tag: str | None = None
    rubric_points: list[str] = []


class HistoryEntry(BaseModel):
    """One answered exchange of the current session."""

    question_text: str = Field(min_length=1)
    answer_text: str = Field(default="")
    score: float | None = Field(default=None, description="Overall evaluation score 0..100.")
    skill_tag: str | None = None
    category: str | None = None
    difficulty: str | None = None


class NextQuestionRequest(BaseModel):
    """Input contract for POST /ai/interview/next-question."""

    role: str = Field(min_length=2, description="Target role for the interview session.")
    seniority: str | None = Field(default=None, description="Seniority level.")
    interview_history: list[HistoryEntry] = Field(
        default=[], description="Answered exchanges of the current session, in order."
    )
    planned_questions: list[PlannedQuestion] = Field(
        min_length=1, description="Remaining unanswered questions, in session order."
    )
    base_difficulty: str = Field(default="MEDIUM", description="EASY | MEDIUM | HARD | MIXED.")
    question_count: int = Field(default=6, ge=1, le=20, description="Planned session length.")
    resume_context: str | None = Field(default=None, description="Resume text for replacement generation.")
    job_context: str | None = Field(default=None, description="Job description text for replacement generation.")


class NextQuestionResult(BaseModel):
    """Output contract for POST /ai/interview/next-question.

    ``selected_planned_id`` is set when the engine kept a planned question;
    otherwise ``question`` is a freshly generated targeted replacement
    (``source="adaptive"``). ``adaptation_reason`` always explains the choice.
    """

    question: dict
    selected_planned_id: str | None = None
    source: str
    adaptation_reason: str | None = None
    engine: str


@router.post(
    "/next-question",
    response_model=NextQuestionResult,
    responses={422: {"description": "Invalid adaptation input."}},
)
def next_question(payload: NextQuestionRequest) -> NextQuestionResult:
    """Pick the next adaptive interview question for the session state."""
    if payload.base_difficulty.upper() not in VALID_DIFFICULTIES:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "ADAPTATION_ERROR",
                "message": f"base_difficulty must be one of {', '.join(VALID_DIFFICULTIES)}.",
            },
        )
    try:
        result = _engine.next_question(
            payload.role,
            seniority=payload.seniority,
            interview_history=[entry.model_dump() for entry in payload.interview_history],
            planned_questions=[question.model_dump() for question in payload.planned_questions],
            base_difficulty=payload.base_difficulty,
            question_count=payload.question_count,
            resume_context=payload.resume_context,
            job_context=payload.job_context,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "ADAPTATION_ERROR", "message": str(exc)},
        ) from exc
    print(
        f"[interview-router] next-question source={result['source']} "
        f"asked={len(payload.interview_history)} remaining={len(payload.planned_questions)} "
        f"reason={result['adaptation_reason']!r}",
        flush=True,
    )
    return NextQuestionResult(**result)
