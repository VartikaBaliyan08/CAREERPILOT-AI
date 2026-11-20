"""Semantic job matching service stub (registered seam, ships in Phase 3)."""


class JobMatcherService:
    """Scores resume-to-job fit semantically and lexically.

    Purpose: embedding-based semantic similarity, keyword coverage scoring
    and matched / missing / extra skill diffing with a match summary.

    Planned model stack: sentence-transformers (``all-MiniLM-L6-v2``) for
    cosine similarity between resume and job embeddings; OpenAI API for the
    natural-language fit summary; spaCy for keyword normalization.
    """

    def score(
        self,
        resume_text: str,
        job_text: str,
        taxonomy: list[str] | None = None,
    ) -> dict:
        """Return the MatchResult contract as a plain dict."""
        raise NotImplementedError("Ships in Phase 3")
