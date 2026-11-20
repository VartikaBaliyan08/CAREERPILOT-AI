"""Resume capability endpoints: parsing and skill extraction.

Foundation scaffold: requests are validated against the pydantic contracts
below and every endpoint returns a structured 501 (NOT_IMPLEMENTED) until
the Phase 3 pipeline (spaCy NLP + sentence-transformers, document text
extraction delegated to Tika via the backend) lands.
"""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.responses import not_implemented
from app.services.resume_parser import ResumeParserService
from app.services.skill_extractor import SkillExtractorService

# Registered service seams for Phase 3; endpoints intentionally return 501
# before reaching any service logic, so these are import-only wiring.
_SERVICE_SEAMS = (ResumeParserService, SkillExtractorService)

router = APIRouter(prefix="/ai/resume", tags=["resume"])


class ResumeParseRequest(BaseModel):
    """Input contract for POST /ai/resume/parse."""

    text: str = Field(min_length=20, description="Raw resume text (>= 20 chars).")
    file_name: str | None = Field(default=None, description="Original uploaded file name.")
    mime_type: str | None = Field(default=None, description="MIME type of the source document.")


class ResumeParseResult(BaseModel):
    """Output contract for POST /ai/resume/parse (Phase 3 structured profile)."""

    contact: dict | None = None
    education: list[dict] = []
    experience: list[dict] = []
    projects: list[dict] = []
    certifications: list[dict] = []
    summary: str | None = None
    total_experience_years: float | None = None


class SkillExtractionRequest(BaseModel):
    """Input contract for POST /ai/resume/skills."""

    text: str = Field(min_length=20, description="Raw resume text (>= 20 chars).")
    taxonomy: list[str] | None = Field(
        default=None, description="Optional canonical skill taxonomy to match against."
    )


class SkillExtractionResult(BaseModel):
    """Output contract for POST /ai/resume/skills.

    Each entry in ``skills`` is a dict shaped ``{name, category, confidence,
    aliases}``: canonical skill name, taxonomy category, extraction confidence
    in [0, 1], and alternative surface forms matched in the text.
    """

    skills: list[dict] = []


@router.post(
    "/parse",
    response_model=ResumeParseResult,
    responses={501: {"description": "Module not implemented yet."}},
)
def parse_resume(payload: ResumeParseRequest) -> ResumeParseResult:
    """Parse a raw resume into a structured profile.

    Planned behavior (Phase 3): normalize the raw text, detect contact details,
    split education / experience / projects / certifications sections, estimate
    total years of experience, and generate a concise summary paragraph.
    Binary document (PDF/DOCX) text extraction is delegated to Tika via the
    backend; this endpoint receives already-extracted text.
    """
    return not_implemented("resume-parsing", "Phase 3")


@router.post(
    "/skills",
    response_model=SkillExtractionResult,
    responses={501: {"description": "Module not implemented yet."}},
)
def extract_skills(payload: SkillExtractionRequest) -> SkillExtractionResult:
    """Extract normalized skills from raw resume text.

    Planned behavior (Phase 3): run NER and noun-phrase mining (spaCy) over
    the text, align surface forms with the provided taxonomy (or the built-in
    default), score confidence per skill, and collect aliases for each match.
    """
    return not_implemented("skill-extraction", "Phase 3")
