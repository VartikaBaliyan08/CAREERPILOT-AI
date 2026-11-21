"""Speech analytics endpoint (live, Phase 6).

Transcript-based delivery metrics for voice interview answers. ASR is handled
upstream by the backend (browser recordings → transcript); this endpoint
consumes transcripts only. The analyzer runs deterministic transcript
heuristics ("heuristic-prosody-v1").
"""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.services.speech_analyzer import ENGINE_ID, SpeechAnalyzerService

router = APIRouter(prefix="/ai/speech", tags=["speech"])

# Live engine for the voice interview room.
_SERVICE = SpeechAnalyzerService()


class SpeechAnalysisRequest(BaseModel):
    """Input contract for POST /ai/speech/analyze."""

    transcript: str = Field(min_length=1, description="Answer transcript from ASR.")
    duration_sec: float | None = Field(
        default=None, gt=0, description="Measured speaking duration in seconds, when known."
    )


class SpeechAnalysisResult(BaseModel):
    """Output contract for POST /ai/speech/analyze."""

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
    engine: str = ENGINE_ID


@router.post("/analyze", response_model=SpeechAnalysisResult)
def analyze_speech(payload: SpeechAnalysisRequest) -> SpeechAnalysisResult:
    """Analyze spoken delivery from an answer transcript.

    Computes words-per-minute and total speaking time (measured or estimated),
    counts fillers with a per-filler breakdown, estimates pauses from
    punctuation patterns and derives clarity, confidence, pacing and
    vocabulary-richness scores.
    """
    return _SERVICE.analyze(payload.transcript, payload.duration_sec)
