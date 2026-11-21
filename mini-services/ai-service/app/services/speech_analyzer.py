"""Speech analytics service stub (registered seam, ships in Phase 6)."""


class SpeechAnalyzerService:
    """Analyzes spoken delivery from an answer transcript.

    Purpose: pacing metrics (WPM, speaking time), filler-word detection with
    breakdown, pause estimation and clarity / confidence / pacing /
    vocabulary-richness scores.

    Planned model stack: local transcript heuristics for fillers, pauses and
    pacing; spaCy tokenization for vocabulary richness; ASR itself handled
    upstream by the backend (this service consumes transcripts only).
    """

    def analyze(self, transcript: str, duration_sec: float | None = None) -> dict:
        """Return the SpeechAnalysisResult contract as a plain dict."""
        raise NotImplementedError("Ships in Phase 6")
