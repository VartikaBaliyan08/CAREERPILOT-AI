"""Answer evaluation service stub (registered seam, ships in Phase 6)."""


class AnswerEvaluatorService:
    """Scores interview answers and produces actionable feedback.

    Purpose: multi-dimensional scoring (content, clarity, relevance,
    structure), rubric coverage detection, strengths / improvements lists
    and an optional model answer.

    Planned model stack: OpenAI API for rubric-aligned semantic scoring and
    feedback narrative; local heuristics for structure metrics (word counts,
    STAR-structure hints); sentence-transformers for relevance scoring.
    """

    def evaluate(
        self,
        question_text: str,
        answer_text: str,
        rubric_points: list[str] | None = None,
        role: str | None = None,
    ) -> dict:
        """Return the AnswerEvaluationResult contract as a plain dict."""
        raise NotImplementedError("Ships in Phase 6")
