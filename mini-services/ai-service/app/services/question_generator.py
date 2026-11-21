"""Interview question generation service stub (registered seam, ships in Phase 4)."""


class QuestionGeneratorService:
    """Generates tailored interview question sets with rubrics.

    Purpose: context-aware question drafting across categories and
    difficulty levels, each with a skill tag and rubric points.

    Planned model stack: OpenAI API (chat completions) as the primary
    generator; deterministic template fallback for development mode;
    sentence-transformers for deduplication against prior question sets.
    """

    def generate(
        self,
        role: str,
        seniority: str | None = None,
        resume_context: str | None = None,
        job_context: str | None = None,
        count: int = 6,
        difficulty: str = "MEDIUM",
        categories: list[str] | None = None,
    ) -> list[dict]:
        """Return question dicts shaped {text, category, difficulty, skill_tag, rubric_points}."""
        raise NotImplementedError("Ships in Phase 4")
