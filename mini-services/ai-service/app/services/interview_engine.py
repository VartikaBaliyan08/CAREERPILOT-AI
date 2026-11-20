"""Adaptive interviewing engine stub (registered seam, ships in Phase 5)."""


class InterviewEngineService:
    """Selects the next interview question adaptively.

    Purpose: session-state modeling from interview history, difficulty
    pacing based on answer quality signals, and transparent adaptation
    reasoning returned with every question.

    Planned model stack: OpenAI API for adaptive selection and rationale;
    sentence-transformers for topic-coverage tracking across the session;
    in-process session state store.
    """

    def next_question(
        self,
        role: str,
        interview_history: list[dict] | None = None,
        last_answer: str | None = None,
        difficulty: str = "MEDIUM",
        remaining_count: int = 1,
    ) -> dict:
        """Return {question, adaptation_reason} for the current session state."""
        raise NotImplementedError("Ships in Phase 5")
