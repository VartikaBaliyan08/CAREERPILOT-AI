"""Resume parsing service stub (registered seam, ships in Phase 3)."""


class ResumeParserService:
    """Turns raw resume text into a structured profile.

    Purpose: section segmentation (contact, education, experience, projects,
    certifications), entity extraction and total-experience estimation.

    Planned model stack: spaCy (``en_core_web_sm``) for NER and section
    tagging; OpenAI API for summary generation; binary-document text
    extraction handled by Tika via the backend (this service sees text only).
    """

    def parse(
        self,
        text: str,
        file_name: str | None = None,
        mime_type: str | None = None,
    ) -> dict:
        """Parse raw resume text into a structured profile dict."""
        raise NotImplementedError("Ships in Phase 3")
