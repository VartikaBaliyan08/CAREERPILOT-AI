"""Speech analytics service (live, Phase 6).

Analyzes spoken delivery from an answer transcript — the ASR itself is handled
upstream by the backend (recordings are transcribed there); this service
consumes transcripts only, exactly as the original seam planned.

Engine: deterministic transcript heuristics ("heuristic-prosody-v1"):

- Pacing: words-per-minute against a 130–160 wpm professional sweet spot,
  using the measured duration when the client provides one, otherwise an
  estimate derived from word count and sentence structure.
- Fillers: standalone tokens (um, uh, basically, …) plus spoken connective
  bigrams (you know, kind of, sort of, I mean) with a per-filler breakdown.
- Pauses: estimated from terminal punctuation, ellipses and dashes — written
  sentence boundaries correspond to spoken pause patterns.
- Scores: clarity, confidence, pacing and vocabulary richness, each a 0–100
  blend of the signals above, clamped so noisy short transcripts stay honest.
"""

from __future__ import annotations

import math
import re

ENGINE_ID = "heuristic-prosody-v1"

# Standalone filler tokens (counted as single words).
_FILLER_WORDS = (
    "um",
    "uh",
    "erm",
    "er",
    "ah",
    "hmm",
    "like",
    "basically",
    "actually",
    "literally",
    "honestly",
    "anyway",
    "anyways",
    "yeah",
)

# Spoken connective fillers (counted as word bigrams).
_FILLER_BIGRAMS = (
    "you know",
    "kind of",
    "sort of",
    "i mean",
    "or so",
)

# Hedging language that undermines confident delivery.
_HEDGES = (
    "maybe",
    "probably",
    "possibly",
    "perhaps",
    "somewhat",
    "guess",
    "suppose",
    "hopefully",
    "whatever",
)

_WORD_RE = re.compile(r"[a-zA-Z']+")


def _clamp(value: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, value))


def _round(value: float) -> float:
    return round(value, 1)


class SpeechAnalyzerService:
    """Analyzes spoken delivery from an answer transcript."""

    def analyze(self, transcript: str, duration_sec: float | None = None) -> dict:
        """Return the SpeechAnalysisResult contract as a plain dict."""
        text = (transcript or "").strip()
        words = _WORD_RE.findall(text.lower())
        word_count = len(words)

        # --- Filler detection -------------------------------------------------
        filler_breakdown: dict[str, int] = {}
        for word in words:
            if word in _FILLER_WORDS:
                filler_breakdown[word] = filler_breakdown.get(word, 0) + 1

        filler_count = sum(filler_breakdown.values())

        # Punctuation-stripped text so connective bigrams match across commas
        # and sentence boundaries ("you know, we used…").
        stripped = f" {re.sub(r"[^a-z' ]+", " ", text.lower())} "
        stripped = re.sub(r"\s+", " ", stripped)
        for bigram in _FILLER_BIGRAMS:
            occurrences = stripped.count(f" {bigram} ")
            if occurrences > 0:
                filler_breakdown[bigram] = filler_breakdown.get(bigram, 0) + occurrences
                filler_count += occurrences

        # --- Timing + pacing --------------------------------------------------
        sentences = [s for s in re.split(r"[.!?…]+", text) if s.strip()]
        sentence_count = max(1, len(sentences))
        avg_sentence_words = word_count / sentence_count if word_count else 0.0

        if duration_sec is not None and duration_sec > 0:
            total_speak_sec = float(duration_sec)
            words_per_minute = (word_count * 60.0) / total_speak_sec if total_speak_sec > 0 else 0.0
            measured = True
        else:
            # Estimate speaking time: 150 wpm baseline, floored so very short
            # snippets still reserve time for natural pauses.
            total_speak_sec = max(word_count * 0.4, sentence_count * 1.4, 1.0)
            words_per_minute = (word_count * 60.0) / total_speak_sec
            measured = False

        # --- Pause estimation -------------------------------------------------
        # Sentence boundaries are full pauses; ellipses/dashes are deliberate
        # beats; commas correspond to short spoken breaths.
        sentence_ends = len(re.findall(r"[.!?]", text))
        ellipses = len(re.findall(r"…|\.\.", text))
        dashes = len(re.findall(r"—|--", text))
        commas = len(re.findall(",", text))
        pause_count = sentence_ends + ellipses * 2 + dashes + commas
        longest_pause_sec = _round(1.2 if sentence_ends else 0.4) if word_count else 0.0

        # --- Scores -----------------------------------------------------------
        filler_density = filler_count / word_count if word_count else 0.0

        # Clarity: filler density + runaway sentence length.
        clarity = 100.0
        clarity -= filler_density * 420.0
        if avg_sentence_words > 24:
            clarity -= (avg_sentence_words - 24) * 1.6
        if word_count < 12:
            clarity -= 8.0
        clarity_score = _round(_clamp(clarity))

        # Confidence: hedges + fillers erode authority.
        hedge_count = sum(1 for word in words if word in _HEDGES)
        confidence = 100.0 - hedge_count * 6.0 - filler_count * 3.0
        if word_count < 12:
            confidence -= 6.0
        confidence_score = _round(_clamp(confidence))

        # Pacing: 130–160 wpm sweet spot; unmeasured transcripts sit near the
        # estimate and are scored slightly more conservatively.
        if measured and words_per_minute > 0:
            if 130.0 <= words_per_minute <= 160.0:
                pacing = 95.0
            else:
                distance = abs(words_per_minute - 145.0)
                pacing = 95.0 - min(45.0, distance / 1.8)
        else:
            pacing = 82.0
        pacing_score = _round(_clamp(pacing, 25.0))

        # Vocabulary richness: type-token ratio, corrected for short-text
        # inflation (a 10-word answer trivially saturates diversity).
        unique_words = len(set(words))
        if word_count >= 8:
            ttr = unique_words / word_count
            correction = 1.0 if word_count >= 60 else 0.75 + 0.25 * (word_count / 60.0)
            richness = ttr * 140.0 * correction
        else:
            richness = 35.0
        vocabulary_richness = _round(_clamp(richness))

        return {
            "words_per_minute": _round(words_per_minute) if math.isfinite(words_per_minute) else 0.0,
            "filler_word_count": int(filler_count),
            "filler_breakdown": {k: int(v) for k, v in filler_breakdown.items()},
            "pause_count": int(pause_count),
            "longest_pause_sec": float(longest_pause_sec),
            "total_speak_sec": _round(total_speak_sec),
            "clarity_score": clarity_score,
            "confidence_score": confidence_score,
            "pacing_score": pacing_score,
            "vocabulary_richness": vocabulary_richness,
            "engine": ENGINE_ID,
        }
