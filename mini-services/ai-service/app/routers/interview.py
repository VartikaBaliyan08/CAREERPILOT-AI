"""Adaptive interviewing endpoint.

Foundation scaffold: the request contract is enforced below and the endpoint
returns a structured 501 (NOT_IMPLEMENTED) until the Phase 5 adaptive engine
(LLM-driven difficulty pacing + session state tracking) lands.
"""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.responses import not_implemented
from app.services.interview_engine import InterviewEngineService

# Registered service seam for Phase 5; import-only wiring (no calls yet).
_SERVICE_SEAMS = (InterviewEngineService,)

router = APIRouter(prefix="/ai/interview", tags=["interview"])


class NextQuestionRequest(BaseModel):
    """Input contract for POST /ai/interview/next-question."""

    role: str = Field(description="Target role for the interview session.")
    interview_history: list[dict] = Field(
        default=[], description="Prior Q/A exchanges of the current session."
    )
    last_answer: str | None = Field(default=None, description="Candidate's most recent answer.")
    difficulty: str = Field(default="MEDIUM", description="Session difficulty: MEDIUM | HARD | MIXED.")
    remaining_count: int = Field(default=1, ge=0, description="Questions left in the session.")


class NextQuestionResult(BaseModel):
    """Output contract for POST /ai/interview/next-question (Phase 5).

    ``question`` is a dict shaped ``{text, category, difficulty, skill_tag,
    rubric_points}``; ``adaptation_reason`` explains why this question was
    selected given the session history (difficulty up/down, topic probe, ...).
    """

    question: dict
    adaptation_reason: str | None = None


@router.post(
    "/next-question",
    response_model=NextQuestionResult,
    responses={501: {"description": "Module not implemented yet."}},
)
def next_question(payload: NextQuestionRequest) -> NextQuestionResult:
    """Pick the next adaptive interview question.

    Planned behavior (Phase 5): replay ``interview_history`` to model the
    session state, evaluate the ``last_answer`` quality signal, then choose
    the next question with an adjusted difficulty and topic focus, returning
    an explicit adaptation reason for transparency in the UI.
    """
    return not_implemented("adaptive-interviewing", "Phase 5")
