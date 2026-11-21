"""Answer evaluation engine (real implementation, Phase 5).

Deterministic, rubric-aligned evaluation that runs fully offline — the
project's clearly-marked development fallback, mirroring the question
generator's approach.

Scoring model (all dimensions 0..100):

1. **Content** — rubric-point coverage: every rubric point is tokenized into
   content keywords and matched against the answer; blended with depth
   signals (quantification, reasoning connectives, first-person action verbs)
   and answer-length calibration.
2. **Structure** — STAR-arc detection for behavioral questions (situation /
   task / action / result markers) or discourse-organization markers for the
   other categories (opening, connectives, closing, lists).
3. **Clarity** — sentence-length distribution, filler-word density and
   word-repetition penalties.
4. **Relevance** — lexical overlap between the answer and the question +
   rubric keyword set.

The overall score is a weighted mean. Strengths and improvements are derived
honestly from the same signals (never invented), and the suggested answer is
a rubric-derived outline labeled as an outline, not fabricated prose.

Engine provenance: ``heuristic-rubric-v1``.
"""

from __future__ import annotations

import re

ENGINE_ID = "heuristic-rubric-v1"

WORD_RE = re.compile(r"[a-zA-Z][a-zA-Z0-9+#.\-]*")
SENTENCE_RE = re.compile(r"[^.!?]+[.!?]?")
NUMBER_RE = re.compile(r"\d+(?:[.,]\d+)?%?")

STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "if", "then", "so", "because", "as",
    "of", "at", "by", "for", "with", "about", "into", "to", "from", "in", "on",
    "is", "are", "was", "were", "be", "been", "being", "have", "has", "had",
    "do", "does", "did", "will", "would", "can", "could", "should", "shall",
    "may", "might", "must", "i", "me", "my", "we", "our", "you", "your", "he",
    "she", "it", "its", "they", "them", "their", "this", "that", "these",
    "those", "there", "here", "what", "which", "who", "whom", "how", "when",
    "where", "why", "not", "no", "yes", "also", "just", "very", "really",
    "some", "any", "all", "more", "most", "other", "such", "own", "same",
    "than", "too", "each", "both", "between", "over", "under", "again",
    "once", "during", "before", "after", "while", "up", "down", "out", "off",
}

FILLERS = (
    "um", "uh", "erm", "like", "you know", "kind of", "sort of", "sorta",
    "basically", "actually", "literally", "i mean", "right?", "okay so",
)

REASONING_MARKERS = (
    "because", "therefore", "so that", "as a result", "which led", "due to",
    "the reason", "that way", "in order to", "since", "i first", "saw that",
    "noticed", "realized", "turned out", "which meant", "instead", "trade-off",
    "trade offs", "traded off", "pros and cons", "made sense", "the cost",
)

OUTCOME_MARKERS = (
    "shipped", "delivered", "renewed", "agreed", "reduced", "increased",
    "improved", "saved", "cut", "landed", "won", "resolved", "fixed",
    "prevented", "adopted", "on time", "ahead of schedule", "ended up",
    "in the end", "as a result", "the result", "worked",
)

TRADEOFF_RE = re.compile(
    r"trade[- ]?off|instead of|alternative|versus|vs\.?|compared|pros and cons|other option|weighed",
    re.I,
)
EXAMPLE_RE = re.compile(r"for example|for instance|e\.g\.|one time|specifically|in practice|concretely", re.I)
SELF_AWARE_RE = re.compile(
    r"learn|mistake|regret|would have|next time|changed|hindsight|looking back|in retrospect|should have",
    re.I,
)
CONSTRAINT_RE = re.compile(r"requirement|constraint|assumption|clarif|scope|edge case|non[- ]functional", re.I)
RISK_RE = re.compile(r"bottleneck|failure|scale|risk|single point|latency|down|spike|degrade|hot path|fallback", re.I)
PROCESS_RE = re.compile(r"communicat|follow[- ]up|rollback|prevention|postmortem|runbook|stakeholder|align", re.I)

ACTION_VERBS = (
    "built", "designed", "implemented", "led", "shipped", "migrated",
    "optimized", "refactored", "tested", "deployed", "automated", "wrote",
    "created", "reduced", "improved", "increased", "debugged", "reviewed",
    "architected", "launched", "integrated", "owned",
)

CONNECTIVES = (
    "first", "second", "third", "then", "finally", "next", "additionally",
    "also", "afterwards", "meanwhile", "however",
)

CLOSING_MARKERS = ("overall", "in summary", "to summarize", "in the end", "that's why", "that is why")

STAR_MARKERS = {
    "situation": (
        "situation", "context", "at the time", "we were", "the team was", "when i",
        "back then", "working on", "at my", "in my last", "in my previous", "last job",
        "previous role", "we had", "there was", "one time", "during my", "when we",
        "earlier", "recently", "a few", "while working", "we needed",
    ),
    "task": (
        "my task", "my job", "i was asked", "responsibility", "my role", "needed to",
        "had to", "assigned", "was responsible", "my goal", "the goal was", "asked us to",
        "tasked with", "expected to",
    ),
    "action": (
        "i did", "i built", "i led", "i started", "so i", "i decided", "i implemented",
        "i created", "we built", "i proposed", "i prepared", "i presented", "i checked",
        "i wrote", "i set up", "i asked", "i made", "i suggested", "i went", "i took",
        "we shipped", "i met", "i explained", "i showed", "i pulled", "i ran", "i walked",
        "i offered", "i reviewed", "i dug", "i traced", "i added", "i moved",
    ),
    "result": (
        "as a result", "the result", "outcome", "we reduced", "we increased",
        "improved by", "ended up", "shipped", "delivered", "learned", "taught me",
        "it worked", "in the end", "they agreed", "agreed", "renewed", "on time",
        "went from", "dropped to", "went up", "went down", "resolved", "fixed",
        "the customer", "the team",
    ),
}

RUBRIC_STOPWORDS = {
    "explains", "explain", "uses", "use", "shows", "show", "names", "name",
    "grounds", "ground", "identifies", "identify", "justifies", "justify",
    "proposes", "propose", "covers", "cover", "ties", "tie", "owns", "own",
    "quantifies", "quantify", "reflects", "reflect", "prioritizes",
    "prioritize", "lays", "lay", "considers", "consider", "clarifies",
    "clarify", "describes", "describe", "concrete", "explicitly", "clearly",
    "honestly", "possible", "where", "answer", "strong", "candidate",
}

CATEGORY_LABELS = {
    "TECHNICAL": "technical",
    "BEHAVIORAL": "behavioral",
    "SYSTEM_DESIGN": "system design",
    "SITUATIONAL": "situational",
    "HR": "HR",
    None: "general",
}

DEFAULT_RUBRIC = [
    "Addresses the question directly",
    "Provides a concrete example or detail",
    "Explains the reasoning behind decisions",
    "Closes with the outcome or takeaway",
]

BEHAVIORAL_QUESTION_RE = re.compile(
    r"tell me about a time|describe a (time|situation)|disagreement|conflict|deadline|"
    r"proud|failed|mistake|feedback|stakeholder|teammate|hardest",
    re.I,
)


def _tokens(text: str) -> list[str]:
    tokens = []
    for raw in WORD_RE.findall(text.lower()):
        if raw in STOPWORDS or len(raw) < 2:
            continue
        # Light stemming so "deployed"/"deployment" and "tests"/"testing" match.
        stripped = raw
        if len(raw) > 4 and raw.endswith("ing"):
            stripped = raw[:-3]
        elif len(raw) > 4 and raw.endswith("ed"):
            stripped = raw[:-2]
        elif len(raw) > 3 and raw.endswith("s") and not raw.endswith("ss"):
            stripped = raw[:-1]
        tokens.append(stripped)
    return tokens


def _keyword_set(text: str) -> list[str]:
    """Content keywords of a rubric/answer phrase (rubric verbs removed)."""
    keywords = []
    for token in _tokens(text):
        if token in RUBRIC_STOPWORDS:
            continue
        if token not in keywords:
            keywords.append(token)
    return keywords


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def _round1(value: float) -> float:
    return round(value, 1)


def _rubric_coverage(
    answer_text: str,
    rubric_points: list[str],
    is_behavioral: bool,
    star_coverage: float,
    signals: dict,
) -> tuple[list[dict], float]:
    """Rubric-point coverage via detector mapping, keyword overlap as fallback.

    Rubric points are often meta-instructions ("Uses a STAR structure",
    "Quantifies the outcome") whose literal tokens never appear in an answer.
    Each point is therefore first mapped to a semantic detector; plain
    keyword overlap remains the fallback for content-specific points.
    """
    answer_lower = answer_text.lower()
    answer_tokens = set(_tokens(answer_text))
    results: list[dict] = []
    hits = 0
    for point in rubric_points:
        hit = None  # None → fall back to keyword overlap
        lowered_point = point.lower()
        if re.search(r"star|situation|task|action|result", lowered_point) and "structure" in lowered_point or "star" in lowered_point:
            hit = is_behavioral and star_coverage >= 0.75 or (not is_behavioral and signals["connectives"])
        elif re.search(r"quantif|outcome|metric|measurable|number", lowered_point):
            hit = signals["quantified"] or any(marker in answer_lower for marker in OUTCOME_MARKERS)
        elif re.search(r"trade[- ]?off|alternative|compared", lowered_point):
            hit = bool(TRADEOFF_RE.search(answer_text))
        elif re.search(r"example|concrete|project", lowered_point):
            hit = bool(EXAMPLE_RE.search(answer_text)) or signals["action_hits"] >= 1
        elif re.search(r"reason|why|explains? the|understanding", lowered_point):
            hit = signals["reasoning"]
        elif re.search(r"self[- ]aware|mistake|honest|changed|learned", lowered_point):
            hit = bool(SELF_AWARE_RE.search(answer_text))
        elif re.search(r"clarif|requirements?|constraints?", lowered_point):
            hit = bool(CONSTRAINT_RE.search(answer_text))
        elif re.search(r"bottleneck|failure|scale|risk", lowered_point):
            hit = bool(RISK_RE.search(answer_text))
        elif re.search(r"communicat|follow[- ]up|rollback|prevention|stakeholder", lowered_point):
            hit = bool(PROCESS_RE.search(answer_text))

        keywords = _keyword_set(point)
        if hit is None:
            if not keywords:
                hit = True
            else:
                present = sum(
                    1 for keyword in keywords
                    if keyword in answer_tokens or keyword in answer_lower
                )
                coverage = present / len(keywords)
                hit = coverage >= 0.3
                results.append({"point": point, "hit": hit, "coverage": coverage})
                if hit:
                    hits += 1
                continue
        results.append({"point": point, "hit": hit, "coverage": 1.0 if hit else 0.0})
        if hit:
            hits += 1
    ratio = hits / len(rubric_points) if rubric_points else 0.5
    return results, ratio


class AnswerEvaluatorService:
    """Scores interview answers and produces actionable feedback (offline)."""

    def evaluate(
        self,
        question_text: str,
        answer_text: str,
        rubric_points: list[str] | None = None,
        role: str | None = None,
        question_category: str | None = None,
    ) -> dict:
        """Return the evaluation contract as a plain dict (snake_case)."""
        if not question_text or len(question_text.strip()) < 2:
            raise ValueError("Question text is required to evaluate an answer.")
        answer = (answer_text or "").strip()
        if len(answer) < 2:
            raise ValueError("Answer text is required to run the evaluation.")

        words = WORD_RE.findall(answer)
        word_count = len(words)
        rubric = [p for p in (rubric_points or []) if isinstance(p, str) and p.strip()] or DEFAULT_RUBRIC
        is_behavioral = bool(
            (question_category or "").upper() == "BEHAVIORAL"
            or BEHAVIORAL_QUESTION_RE.search(question_text)
        )

        # ---------------------------------------------------- content ----
        lowered = answer.lower()
        numbers = len(NUMBER_RE.findall(answer))
        quantified = min(1.0, numbers / 2.0)
        reasoning = 1.0 if any(marker in lowered for marker in REASONING_MARKERS) else 0.0
        action_hits = sum(1 for verb in ACTION_VERBS if re.search(rf"\b{verb}\b", lowered))
        connectives = any(
            f" {c} " in f" {lowered} " or lowered.startswith(c) for c in CONNECTIVES
        )
        signals = {
            "quantified": quantified > 0,
            "reasoning": reasoning > 0,
            "action_hits": action_hits,
            "connectives": connectives,
        }

        # STAR coverage computed once and shared by structure + coverage.
        star_covered = sum(
            1 for markers in STAR_MARKERS.values()
            if any(marker in lowered for marker in markers)
        )
        star_coverage = star_covered / len(STAR_MARKERS)

        point_results, coverage_ratio = _rubric_coverage(
            answer, rubric, is_behavioral, star_coverage, signals
        )

        content = 100.0 * (
            0.60 * coverage_ratio
            + 0.16 * quantified
            + 0.14 * reasoning
            + 0.10 * min(1.0, action_hits / 3.0)
        )
        if word_count < 30:
            content = min(content, 55.0)
        elif word_count > 320:
            content -= 5.0  # verbosity penalty
        content = _clamp(content)

        # -------------------------------------------------- structure ----
        structure = self._structure_score(answer, is_behavioral, star_covered)

        # ---------------------------------------------------- clarity ----
        clarity = self._clarity_score(answer, words)

        # -------------------------------------------------- relevance ----
        relevance = self._relevance_score(question_text, rubric, answer)

        overall = 0.42 * content + 0.20 * structure + 0.22 * clarity + 0.16 * relevance

        strengths, improvements = self._narrative(
            point_results=point_results,
            coverage_hits=sum(1 for r in point_results if r["hit"]),
            rubric_total=len(rubric),
            quantified=quantified > 0,
            reasoning=reasoning > 0,
            action_hits=action_hits,
            structure=structure,
            clarity=clarity,
            word_count=word_count,
            filler_count=self._count_fillers(answer),
            is_behavioral=is_behavioral,
        )

        suggested = self._suggested_answer(rubric, question_category, role)
        feedback = self._feedback_text(overall, strengths, improvements)

        return {
            "content_score": _round1(content),
            "clarity_score": _round1(clarity),
            "relevance_score": _round1(relevance),
            "structure_score": _round1(structure),
            "overall_score": _round1(_clamp(overall)),
            "strengths": strengths,
            "improvements": improvements,
            "suggested_answer": suggested,
            "feedback_text": feedback,
            "engine": ENGINE_ID,
        }

    # ------------------------------------------------------------------
    # Dimension scorers
    # ------------------------------------------------------------------

    def _structure_score(self, answer: str, is_behavioral: bool, star_covered: int | None = None) -> float:
        lowered = answer.lower()
        sentences = [s for s in SENTENCE_RE.findall(answer) if s.strip()]
        score = 0.0
        if is_behavioral:
            covered = star_covered if star_covered is not None else sum(
                1 for markers in STAR_MARKERS.values()
                if any(marker in lowered for marker in markers)
            )
            score = 100.0 * covered / len(STAR_MARKERS)
            # Opening and closing still matter for behavioral stories.
            if covered >= len(STAR_MARKERS) - 1 and any(m in lowered for m in CLOSING_MARKERS):
                score = min(100.0, score + 8.0)
        else:
            checks = [
                bool(re.search(r"\b(i|we|my|our|in my|at my)\b", lowered)),  # personal opening
                any(f" {c} " in f" {lowered} " or lowered.startswith(c) for c in CONNECTIVES),
                any(marker in lowered for marker in CLOSING_MARKERS),
                bool(re.search(r"(^|\n)\s*([-*•]|\d+[.)])", answer, re.M)),  # lists
            ]
            score = 100.0 * sum(1 for check in checks if check) / len(checks)
        if sentences:
            longest = max(len(WORD_RE.findall(s)) for s in sentences)
            if longest > 45:
                score -= 10.0  # run-on penalty
        return _clamp(score)

    def _clarity_score(self, answer: str, words: list[str]) -> float:
        sentences = [s for s in SENTENCE_RE.findall(answer) if s.strip()]
        filler_count = self._count_fillers(answer)
        score = 100.0

        if sentences:
            lengths = [len(WORD_RE.findall(s)) for s in sentences]
            avg_len = sum(lengths) / len(lengths)
            if avg_len > 32:
                score -= min(30.0, (avg_len - 32) * 1.8)
            elif avg_len < 5 and len(lengths) > 1:
                score -= 8.0  # choppy fragmenting
            long_sentences = sum(1 for length in lengths if length > 35)
            score -= min(20.0, long_sentences * 7.0)
        else:
            score -= 25.0

        if len(words) > 0:
            filler_rate = filler_count / max(1, len(words)) * 100
            score -= min(25.0, filler_rate * 2.5)

        # Word repetition (content words only).
        content_words = [w for w in _tokens(answer)]
        if content_words:
            top_freq = max(content_words.count(w) for w in set(content_words))
            ratio = top_freq / len(content_words)
            if ratio > 0.09:
                score -= min(15.0, (ratio - 0.09) * 120)

        return _clamp(score)

    def _relevance_score(self, question_text: str, rubric: list[str], answer: str) -> float:
        probe_keywords = set(_keyword_set(question_text))
        for point in rubric:
            probe_keywords.update(_keyword_set(point)[:2])
        if not probe_keywords:
            return 55.0
        answer_tokens = set(_tokens(answer))
        answer_lower = answer.lower()
        overlap = sum(
            1 for keyword in probe_keywords
            if keyword in answer_tokens or keyword in answer_lower
        )
        ratio = overlap / len(probe_keywords)
        # Direct engagement (≥3 probe keywords) guarantees a fair floor so a
        # good free-form answer is never punished below "on topic".
        floor = 45.0 if overlap >= 3 else (30.0 if overlap >= 2 else 0.0)
        return _clamp(max(floor, min(100.0, ratio * 185.0)))

    # ------------------------------------------------------------------
    # Narrative
    # ------------------------------------------------------------------

    def _count_fillers(self, answer: str) -> int:
        lowered = f" {answer.lower()} "
        return sum(lowered.count(f" {filler} ") + lowered.count(f" {filler},") for filler in FILLERS)

    def _narrative(
        self,
        point_results: list[dict],
        coverage_hits: int,
        rubric_total: int,
        quantified: bool,
        reasoning: bool,
        action_hits: int,
        structure: float,
        clarity: float,
        word_count: int,
        filler_count: int,
        is_behavioral: bool,
    ) -> tuple[list[str], list[str]]:
        strengths: list[str] = []
        improvements: list[str] = []

        # -------- strengths (ordered by signal strength) --------
        if coverage_hits > 0:
            first_hit = next((r["point"] for r in point_results if r["hit"]), None)
            example = f' — e.g. "{first_hit}"' if first_hit and len(first_hit) <= 90 else ""
            strengths.append(
                f"Covered {coverage_hits}/{rubric_total} rubric points{example}"
            )
        if quantified:
            strengths.append("Backed the answer with concrete numbers or metrics")
        if reasoning:
            strengths.append("Explained the reasoning, not just the conclusion")
        if is_behavioral and structure >= 75:
            strengths.append("Told the story with a clear situation → action → result arc")
        elif not is_behavioral and structure >= 75:
            strengths.append("Organized the answer with clear signposting")
        if action_hits >= 2:
            strengths.append("Grounded the answer in first-person, concrete actions")
        if clarity >= 80 and word_count >= 60:
            strengths.append("Kept the delivery focused and easy to follow")
        if not strengths:
            strengths.append("Engaged with the question and gave a substantive answer")

        # -------- improvements (from actual misses) --------
        missed = [r["point"] for r in point_results if not r["hit"]]
        for point in missed[:2]:
            truncated = point if len(point) <= 90 else point[:87] + "…"
            improvements.append(f'Address the rubric point: "{truncated}"')
        if not quantified:
            improvements.append("Quantify the outcome — add one metric or measurable result")
        if not reasoning:
            improvements.append("Make the reasoning explicit — explain why, not just what")
        if word_count < 60:
            improvements.append(
                "Add depth: a concrete example with context, actions and outcome (~150 words)"
            )
        if filler_count >= 3:
            improvements.append(f"Trim filler words ({filler_count} detected) for a crisper delivery")
        if clarity < 60:
            improvements.append("Break long sentences up — aim for 12–20 words per sentence")
        if is_behavioral and structure < 50:
            improvements.append("Use STAR: set the situation, your task, the actions you took, the result")
        if not improvements:
            improvements.append("Push for a stronger close: end with the measurable impact and one lesson")

        return strengths[:4], improvements[:4]

    def _suggested_answer(self, rubric: list[str], question_category: str | None, role: str | None) -> str:
        label = CATEGORY_LABELS.get(question_category, CATEGORY_LABELS[None])
        lines = [f"A strong answer to this {label} question would:"]
        for index, point in enumerate(rubric[:4], start=1):
            truncated = point if len(point) <= 110 else point[:107] + "…"
            lines.append(f"{index}. {truncated}")
        lines.append("Close with the measurable outcome and one lesson you carried forward.")
        if role:
            lines.append(f"Anchor the example in your {role} work so it reads as first-hand experience.")
        return "\n".join(lines)

    def _feedback_text(self, overall: float, strengths: list[str], improvements: list[str]) -> str:
        band = (
            "Strong answer" if overall >= 80
            else "Solid answer" if overall >= 65
            else "Partially there" if overall >= 50
            else "Needs work"
        )
        lead = f"{band} — {overall:.0f}/100."
        strength = f" {strengths[0]}." if strengths else ""
        improvement = f" {improvements[0]}." if improvements else ""
        return f"{lead}{strength}{improvement}"
