"""Heuristic skill extraction engine (real implementation, Phase 3).

Deterministic, taxonomy-driven NER that runs fully offline — the project's
clearly-marked development fallback. Surface forms from the built-in
taxonomy (see ``taxonomy.py``) are compiled into word-boundary regexes and
matched against the resume text; confidence is derived from occurrence
count with a bonus when the match appears inside a dedicated skills section.

Contract: ``extract`` returns a list of dicts shaped
``{name, category, confidence, aliases}`` (canonical name, taxonomy
category, confidence in [0, 1], and the surface forms actually matched).
"""

from __future__ import annotations

import re

from app.services.taxonomy import CASE_SENSITIVE_ALIASES, iter_skills

ENGINE_ID = "heuristic-regex-v1"

_CONFIDENCE_BY_COUNT = ((4, 0.95), (3, 0.88), (2, 0.78), (1, 0.62))
_SKILLS_SECTION_BONUS = 0.08

# Compiled once at import: alias -> (canonical, category, pattern, case_sensitive)
_MATCHERS: list[tuple[str, str, re.Pattern[str], bool]] = []


def _build_pattern(alias: str, case_sensitive: bool) -> re.Pattern[str]:
    escaped = re.escape(alias)
    if case_sensitive:
        return re.compile(rf"(?<![A-Za-z0-9]){escaped}(?![A-Za-z0-9])")
    # Bare "js" must not fire inside "Next.js"/"app.js" (those are separate
    # taxonomy entries); a preceding dot disqualifies the match.
    if alias == "js":
        return re.compile(r"(?<![a-z0-9.])js(?![a-z0-9])", re.I)
    return re.compile(rf"(?<![a-z0-9]){escaped}(?![a-z0-9])", re.I)


def _compile_matchers() -> None:
    if _MATCHERS:
        return
    for name, category, aliases in iter_skills():
        for alias in aliases:
            case_sensitive = alias in CASE_SENSITIVE_ALIASES
            _MATCHERS.append(
                (name, category, _build_pattern(alias, case_sensitive), case_sensitive)
            )


# Compile once at import time — the parse and skills endpoints run
# concurrently in FastAPI's threadpool, and a lazily-compiled shared list
# would let one thread match against a half-built list (observed as
# drastically-fewer skills on the first concurrent request after a reload).
_compile_matchers()


def _confidence_for(count: int) -> float:
    for threshold, score in _CONFIDENCE_BY_COUNT:
        if count >= threshold:
            return score
    return 0.62


class SkillExtractorService:
    """Extracts and normalizes skills mentioned in resume text."""

    def extract(
        self,
        text: str,
        taxonomy: list[str] | None = None,
        skills_section_text: str | None = None,
    ) -> list[dict]:
        """Return skill dicts shaped {name, category, confidence, aliases}.

        ``taxonomy`` optionally restricts output to the given canonical names
        (case-insensitive). ``skills_section_text`` (already isolated by the
        caller) boosts confidence for matches inside the skills section.
        """
        if len(text) < 20:
            raise ValueError("Text too short to extract skills (minimum 20 characters).")
        _compile_matchers()

        taxonomy_filter = {t.strip().lower() for t in taxonomy if t.strip()} if taxonomy else None
        section_text = skills_section_text or ""

        found: dict[str, dict] = {}
        for canonical, category, pattern, case_sensitive in _MATCHERS:
            if taxonomy_filter is not None and canonical.lower() not in taxonomy_filter:
                continue
            haystack = text if case_sensitive else text.lower()
            matches = list(pattern.finditer(haystack))
            if not matches:
                continue
            aliases = {text[m.start() : m.end()] if case_sensitive else canonical
                       for m in matches}
            count = len(matches)
            confidence = _confidence_for(min(count, 4))
            if section_text:
                sec_haystack = section_text if case_sensitive else section_text.lower()
                if pattern.search(sec_haystack):
                    confidence = min(0.98, confidence + _SKILLS_SECTION_BONUS)
                    confidence = round(confidence, 2)
            existing = found.get(canonical)
            if existing is None:
                found[canonical] = {
                    "name": canonical,
                    "category": category,
                    "confidence": confidence,
                    "aliases": sorted(aliases)[:6],
                    # Internal signal for the matching engine (how often a
                    # skill is demanded/offered). Stripped by the resume
                    # endpoints' response models; consumed by /ai/matching.
                    "occurrences": count,
                }
            elif confidence > existing["confidence"]:
                existing["confidence"] = confidence
                existing["occurrences"] = max(existing["occurrences"], count)

        # Highest confidence first, then name — stable output for tests & UI.
        return sorted(
            found.values(),
            key=lambda s: (-s["confidence"], s["name"].lower()),
        )

    def find_skills_section(self, lines: list[str]) -> str | None:
        """Best-effort isolation of the skills section text (for the bonus)."""
        start = None
        header_re = re.compile(
            r"^((technical|core|key)\s+)?(skills|skills\s*(&|and)\s*(tools|expertise)|technologies|tech\s+stack)\b[:\- ]*$",
            re.I,
        )
        end_re = re.compile(
            r"^((work|professional|employment)\s+)?(experience|work\s+history)|^education|^(personal|key|selected)?\s*projects?\b|^(certifications?|licenses?)\b",
            re.I,
        )
        for idx, raw in enumerate(lines):
            line = raw.strip().rstrip(":").strip()
            if start is None:
                if line and len(line) <= 48 and header_re.match(line):
                    start = idx
            elif end_re.match(line.strip()) and idx > start:
                return "\n".join(lines[start + 1 : idx])
        if start is not None:
            return "\n".join(lines[start + 1 : start + 15])
        return None

    def match_in_fragment(self, fragment: str, limit: int = 8) -> list[str]:
        """Canonical skills found in a short text fragment (projects etc.)."""
        if len(fragment) < 3:
            return []
        _compile_matchers()
        lowered = fragment.lower()
        names: list[str] = []
        for canonical, _category, pattern, case_sensitive in _MATCHERS:
            haystack = fragment if case_sensitive else lowered
            if pattern.search(haystack):
                names.append(canonical)
            if len(names) >= limit:
                break
        return names
