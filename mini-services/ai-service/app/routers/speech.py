"""Speech analytics endpoint.

Foundation scaffold: the request contract is enforced below and the endpoint
returns a structured 501 (NOT_IMPLEMENTED) until the Phase 6 speech pipeline
(transcript-based metrics; ASR handled upstream by the backend) lands.
"""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.responses import not_implemented
from app.services.speech_analyzer import SpeechAnalyzerService

# Registered service seam for Phase 6; import-only wiring (no calls yet).
_SERVICE_SEAMS = (SpeechAnalyzerService,)

router = APIRouter(prefix="/ai/speech", tags=["speech"])


class SpeechAnalysisRequest(BaseModel):
    """Input contract for POST /ai/speech/analyze."""

    transcript: str = Field(min_length=10, description="Answer transcript (>= 10 chars).")
    duration_sec: float | None = Field(
        default=None, description="Spoken duration in seconds, when known."
    )


class SpeechAnalysisResult(BaseModel):
    """Output contract for POST /ai/speech/analyze (Phase 6 delivery metrics)."""

    words_per_minute: float
    filler_word_count: int
    filler_breakdown: dict[str, int]
    pause_count: int
    longest_pause_sec: float
    total_speak_sec: float
    clarity_score: float
    confidence_score: float
    pacing_score: float
    vocabulary_richness: float


@router.post(
    "/analyze",
    response_model=SpeechAnalysisResult,
    responses={501: {"description": "Module not implemented yet."}},
)
def analyze_speech(payload: SpeechAnalysisRequest) -> SpeechAnalysisResult:
    """Analyze spoken delivery from an answer transcript.

    Planned behavior (Phase 6): compute words-per-minute and total speaking
    time, count fillers ("um", "uh", "like", ...) with a per-word breakdown,
    estimate pauses from punctuation and timing gaps, and derive clarity,
    confidence, pacing and vocabulary richness scores.
    """
    return not_implemented("speech-analytics", "Phase 6")
