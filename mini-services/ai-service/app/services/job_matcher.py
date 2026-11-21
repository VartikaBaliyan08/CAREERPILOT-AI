"""Lexical job matching engine (real implementation, Phase 3).

Deterministic, fully-offline match scoring — the project's clearly-marked
development fallback for semantic matching. No external model is required;
every result carries its provenance in the ``engine`` field so the UI can
label output honestly.

Pipeline (``score``):
1. Extract taxonomy skills from BOTH sides with the shared NER engine
   (``SkillExtractorService``) — canonical names keep the diff exact.
2. Keyword score: confidence-weighted coverage of the job's demanded skills
   by the resume's skill set (0..1). A missing high-confidence requirement
   hurts more than a missing nice-to-have.
3. Semantic score: smoothed TF-IDF cosine similarity between the resume and
   job text vectors (0..1). Term frequency is sub-linear (log-scaled) and a
   curated stopword list keeps function words out of the vectors.
4. Overall match score: 65% keyword + 35% semantic, expressed 0..100.
5. Diff matched / missing / extra skills and build a short human-readable
   summary. Job-side occurrences power the prioritized improvement
   suggestions rendered by the UI.

When an OpenAI-compatible key is configured the service exposes an LLM
enrichment seam (``_llm_enrich``) for a natural-language fit summary; until
that lands the templated summary is always used and labelled.
"""

from __future__ import annotations

import math
import re

from app.services.skill_extractor import SkillExtractorService

ENGINE_ID = "lexical-tfidf-v1"

# Overall score blend: explicit skill coverage dominates, text similarity
# breaks ties between candidates with the same hard-skill set.
KEYWORD_WEIGHT = 0.65
SEMANTIC_WEIGHT = 0.35

_MAX_LISTED_SKILLS = 40

STOPWORDS = frozenset({
    "a", "an", "the", "and", "or", "but", "if", "then", "else", "when",
    "at", "by", "for", "with", "about", "against", "between", "into",
    "through", "during", "before", "after", "above", "below", "to", "from",
    "up", "down", "in", "out", "on", "off", "over", "under", "again",
    "further", "once", "here", "there", "all", "any", "both", "each",
    "few", "more", "most", "other", "some", "such", "no", "nor", "not",
    "only", "own", "same", "so", "than", "too", "very", "can", "will",
    "just", "should", "now", "is", "are", "was", "were", "be", "been",
    "being", "have", "has", "had", "having", "do", "does", "did", "doing",
    "would", "could", "may", "might", "must", "shall", "of", "as", "it",
    "its", "this", "that", "these", "those", "we", "our", "you", "your",
    "they", "their", "he", "she", "his", "her", "them", "who", "which",
    "what", "where", "why", "how", "also", "per", "via", "etc", "us",
    "new", "one", "two", "able", "across", "along", "among", "around",
    "because", "while", "within", "without", "years", "year", "experience",
    "work", "working", "team", "role", "job", "candidate", "position",
    "apply", "application", "company", "teams", "strong", "good", "plus",
    "required", "require", "requirements", "preferred", "responsibilities",
    "responsibility", "opportunity", "benefits", "looking", "join", "help",
    "using", "use", "used", "well", "like", "ability", "skills", "skill",
    "knowledge", "including", "include", "includes", "must", "need", "needs",
})

_TOKEN_RE = re.compile(r"[a-z][a-z0-9+#.\-]{1,}")


def _tokens(text: str) -> list[str]:
    """Lowercased word tokens with tech punctuation kept (c++, node.js, ci/cd)."""
    lowered = text.lower()
    raw = _TOKEN_RE.findall(lowered)
    out: list[str] = []
    for token in raw:
        token = token.strip(".-+#")
        if len(token) < 2 or token in STOPWORDS:
            continue
        out.append(token)
    return out


def _tfidf_cosine(doc_a: list[str], doc_b: list[str]) -> float | None:
    """Smoothed TF-IDF cosine between two token streams (0..1).

    IDF over the 2-document mini corpus: idf(t) = ln((1+N)/(1+df(t))) + 1.
    Sub-linear TF dampens keyword stuffing. Returns None when either side
    has no usable tokens.
    """
    if not doc_a or not doc_b:
        return None

    def term_counts(tokens: list[str]) -> dict[str, int]:
        counts: dict[str, int] = {}
        for token in tokens:
            counts[token] = counts.get(token, 0) + 1
        return counts

    counts_a = term_counts(doc_a)
    counts_b = term_counts(doc_b)
    df: dict[str, int] = {}
    for term in set(counts_a) | set(counts_b):
        df[term] = (1 if term in counts_a else 0) + (1 if term in counts_b else 0)
    n_docs = 2

    def tfidf_vector(counts: dict[str, int]) -> dict[str, float]:
        vec: dict[str, float] = {}
        for term, count in counts.items():
            tf = 1.0 + math.log(count)  # sub-linear term frequency
            idf = math.log((1 + n_docs) / (1 + df[term])) + 1.0
            vec[term] = tf * idf
        return vec

    vec_a = tfidf_vector(counts_a)
    vec_b = tfidf_vector(counts_b)
    dot = sum(value * vec_b.get(term, 0.0) for term, value in vec_a.items())
    norm_a = math.sqrt(sum(v * v for v in vec_a.values()))
    norm_b = math.sqrt(sum(v * v for v in vec_b.values()))
    if norm_a == 0.0 or norm_b == 0.0:
        return None
    return max(0.0, min(1.0, dot / (norm_a * norm_b)))


def _fit_band(score: float) -> str:
    if score >= 75:
        return "strong match"
    if score >= 50:
        return "solid match with gaps"
    if score >= 30:
        return "partial match"
    return "low overlap"


def _build_summary(
    overall: float,
    matched: list[str],
    missing: list[dict],
    keyword_score: float | None,
    semantic_score: float | None,
) -> str:
    total_required = len(matched) + len(missing)
    parts: list[str] = []
    head = f"{overall:.0f}/100 fit — {_fit_band(overall)}."
    parts.append(head)
    if total_required > 0:
        coverage = f"{len(matched)} of {total_required} detected job skills matched"
        sample = ", ".join(matched[:4]) + ("…" if len(matched) > 4 else "")
        parts.append(f"{coverage}{f' ({sample})' if sample else ''}.")
        if missing:
            gaps = ", ".join(s["name"] for s in missing[:4])
            more = f" (+{len(missing) - 4} more)" if len(missing) > 4 else ""
            parts.append(f"Priority gaps: {gaps}{more}.")
        else:
            parts.append("No detected skill gaps — focus on proof and depth.")
    elif semantic_score is not None:
        parts.append(
            "No structured skills detected in the job post; scored on overall text similarity."
        )
    if keyword_score is None and semantic_score is not None:
        parts.append("Keyword coverage unavailable for this pair.")
    return " ".join(parts)[:600]


class JobMatcherService:
    """Scores resume-to-job fit lexically (keyword coverage + TF-IDF cosine)."""

    def __init__(self, extractor: SkillExtractorService | None = None) -> None:
        self._extractor = extractor or SkillExtractorService()

    def score(
        self,
        resume_text: str,
        job_text: str,
        taxonomy: list[str] | None = None,
    ) -> dict:
        """Return the MatchResult contract as a plain dict (0..100 scores)."""
        resume_text = (resume_text or "").strip()
        job_text = (job_text or "").strip()
        if len(resume_text) < 20:
            raise ValueError("Resume text too short to match (minimum 20 characters).")
        if len(job_text) < 20:
            raise ValueError("Job text too short to match (minimum 20 characters).")

        resume_lines = resume_text.replace("\r\n", "\n").split("\n")
        job_lines = job_text.replace("\r\n", "\n").split("\n")

        resume_skills = self._extractor.extract(
            resume_text,
            taxonomy=taxonomy,
            skills_section_text=self._extractor.find_skills_section(resume_lines),
        )
        job_skills = self._extractor.extract(
            job_text,
            taxonomy=taxonomy,
            skills_section_text=self._extractor.find_skills_section(job_lines),
        )

        resume_names = {s["name"] for s in resume_skills}
        job_names = {s["name"] for s in job_skills}

        matched = [s for s in job_skills if s["name"] in resume_names]
        missing = [s for s in job_skills if s["name"] not in resume_names]
        extra = sorted(resume_names - job_names)

        # --- keyword score: confidence-weighted requirement coverage ----
        keyword_score: float | None = None
        total_weight = sum(s["confidence"] for s in job_skills)
        if total_weight > 0:
            covered_weight = sum(s["confidence"] for s in matched)
            keyword_score = covered_weight / total_weight

        # --- semantic score: TF-IDF cosine over the full texts ----------
        semantic_score = _tfidf_cosine(_tokens(resume_text), _tokens(job_text))

        # --- overall blend ----------------------------------------------
        if keyword_score is not None and semantic_score is not None:
            overall = KEYWORD_WEIGHT * keyword_score + SEMANTIC_WEIGHT * semantic_score
        elif keyword_score is not None:
            overall = keyword_score
        elif semantic_score is not None:
            overall = semantic_score
        else:
            overall = 0.0
        match_score = round(overall * 100, 1)

        summary = _build_summary(
            match_score, [s["name"] for s in matched], missing, keyword_score, semantic_score
        )

        return {
            "match_score": match_score,
            "semantic_score": (
                round(semantic_score * 100, 1) if semantic_score is not None else None
            ),
            "keyword_score": (
                round(keyword_score * 100, 1) if keyword_score is not None else None
            ),
            "matched_skills": [s["name"] for s in matched][:_MAX_LISTED_SKILLS],
            "missing_skills": [s["name"] for s in missing][:_MAX_LISTED_SKILLS],
            "extra_skills": list(extra)[:_MAX_LISTED_SKILLS],
            "summary": summary,
            "engine": ENGINE_ID,
            # Job-side demand signals for the UI's improvement suggestions.
            "job_skills": [
                {
                    "name": s["name"],
                    "category": s.get("category"),
                    "confidence": s["confidence"],
                    "occurrences": s.get("occurrences", 1),
                }
                for s in job_skills
            ][:_MAX_LISTED_SKILLS],
        }

    def _llm_enrich(self, result: dict, resume_text: str, job_text: str) -> dict | None:
        """Optional LLM refinement seam.

        Returns ``None`` unless an OpenAI-compatible key is configured AND the
        LLM summary pipeline has landed. The lexical result is always the
        baseline, so callers must treat ``None`` as "use the lexical output".
        """
        from app.core.config import settings

        if settings.fallback_mode:
            return None
        # LLM-assisted fit summaries land with a later phase; the lexical
        # output is returned unchanged and honestly labelled.
        return None
