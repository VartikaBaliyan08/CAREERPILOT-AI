"""Skill extraction service stub (registered seam, ships in Phase 3)."""


class SkillExtractorService:
    """Extracts and normalizes skills mentioned in resume text.

    Purpose: surface-form detection, taxonomy alignment, confidence scoring
    and alias collection per skill.

    Planned model stack: spaCy (``en_core_web_sm``) for phrase mining and
    matching; sentence-transformers (``all-MiniLM-L6-v2``) for fuzzy
    taxonomy alignment; OpenAI API only for ambiguous-case disambiguation.
    """

    def extract(self, text: str, taxonomy: list[str] | None = None) -> list[dict]:
        """Return skill dicts shaped {name, category, confidence, aliases}."""
        raise NotImplementedError("Ships in Phase 3")
