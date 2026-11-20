"""Resume capability endpoints: parsing and skill extraction.

Real Phase 3 implementation. Binary-document text extraction (PDF/DOCX)
happens in the Next.js backend (pdf.js + mammoth); this service receives
already-extracted text and runs the offline heuristic NLP engine:

- POST /ai/resume/parse  -> structured profile (contact, experience,
  education, projects, certifications, summary, total experience).
- POST /ai/resume/skills -> taxonomy-aligned skill extraction with
  confidence scores and matched aliases.

Every result carries an ``engine`` field so downstream consumers can label
the provenance honestly (heuristic fallback vs. LLM-assisted once the key
configuration lands).
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.resume_parser import ResumeParserService
from app.services.skill_extractor import SkillExtractorService

router = APIRouter(prefix="/ai/resume", tags=["resume"])

_parser = ResumeParserService()
_extractor = SkillExtractorService()


# ---------------------------------------------------------------------------
# Contracts (camelCase JSON, consistent with the /health probe contract)
# ---------------------------------------------------------------------------
class ResumeParseRequest(BaseModel):
    """Input contract for POST /ai/resume/parse."""

    text: str = Field(min_length=20, description="Raw resume text (>= 20 chars).")
    fileName: str | None = Field(default=None, description="Original uploaded file name.")
    mimeType: str | None = Field(default=None, description="MIME type of the source document.")


class ContactInfo(BaseModel):
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    linkedin: str | None = None
    github: str | None = None
    portfolio: str | None = None


class EducationEntry(BaseModel):
    degree: str
    field: str | None = None
    institution: str | None = None
    startYear: int | None = None
    endYear: int | None = None
    grade: str | None = None


class ExperienceEntry(BaseModel):
    title: str | None = None
    company: str | None = None
    startDate: str | None = None
    endDate: str | None = None
    durationYears: float | None = None
    current: bool = False
    bullets: list[str] = []


class ProjectEntry(BaseModel):
    name: str
    description: str | None = None
    technologies: list[str] = []
    url: str | None = None


class CertificationEntry(BaseModel):
    name: str
    issuer: str | None = None
    year: int | None = None


class ResumeParseResult(BaseModel):
    """Structured resume profile produced by the parse pipeline."""

    contact: ContactInfo | None = None
    education: list[EducationEntry] = []
    experience: list[ExperienceEntry] = []
    projects: list[ProjectEntry] = []
    certifications: list[CertificationEntry] = []
    summary: str | None = None
    totalExperienceYears: float | None = None
    engine: str
    sectionsDetected: list[str] = []


class SkillExtractionRequest(BaseModel):
    """Input contract for POST /ai/resume/skills."""

    text: str = Field(min_length=20, description="Raw resume text (>= 20 chars).")
    taxonomy: list[str] | None = Field(
        default=None, description="Optional canonical skill names to restrict matching to."
    )


class ExtractedSkill(BaseModel):
    name: str
    category: str | None = None
    confidence: float = Field(ge=0.0, le=1.0)
    aliases: list[str] = []


class SkillExtractionResult(BaseModel):
    skills: list[ExtractedSkill] = []
    engine: str


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@router.post(
    "/parse",
    response_model=ResumeParseResult,
    responses={422: {"description": "Text too short or unreadable."}},
)
def parse_resume(payload: ResumeParseRequest) -> ResumeParseResult:
    """Parse raw resume text into a structured profile (heuristic NLP)."""
    try:
        result = _parser.parse(
            payload.text,
            payload.fileName,
            payload.mimeType,
            skill_matcher=_extractor.match_in_fragment,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"code": "PARSE_ERROR", "message": str(exc)}) from exc
    return result


@router.post(
    "/skills",
    response_model=SkillExtractionResult,
    responses={422: {"description": "Text too short."}},
)
def extract_skills(payload: SkillExtractionRequest) -> SkillExtractionResult:
    """Extract taxonomy-aligned skills with confidence + aliases."""
    try:
        lines = payload.text.replace("\r\n", "\n").split("\n")
        section = _extractor.find_skills_section(lines)
        skills = _extractor.extract(
            payload.text,
            taxonomy=payload.taxonomy,
            skills_section_text=section,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"code": "EXTRACTION_ERROR", "message": str(exc)}) from exc
    print(f"[resume-router] skills extracted={len(skills)} text_len={len(payload.text)} section_len={len(section) if section else 0}", flush=True)
    return SkillExtractionResult(skills=skills, engine="heuristic-regex-v1")
