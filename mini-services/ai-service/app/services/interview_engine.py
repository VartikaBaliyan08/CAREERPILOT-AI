"""Adaptive interviewing engine (real implementation, Phase 5).

Deterministic session-state modeling that runs fully offline — the project's
clearly-marked development fallback.

Adaptation model:

1. **Performance signal** — mean of the most recent answer scores (0..100).
2. **Difficulty pacing** — the target tier starts from the session's base
   difficulty (``MIXED`` ramps EASY → MEDIUM → HARD across the session) and
   steps up after strong answers (recent avg ≥ 80) or down after weak ones
   (recent avg < 50).
3. **Weak-skill probing** — the worst-scoring probed skill (score ≤ 55)
   becomes the focus for the next selection.
4. **Keep vs. replace** — the engine scores the next *planned* question for
   fit (weak-skill match, tier distance to the paced tier, category
   coverage). A good fit keeps the planned question; a clear mismatch makes
   the engine generate one targeted replacement via ``QuestionGeneratorService``
   at the paced tier (optionally focused on the weak skill), excluding every
   already-asked or planned text to avoid duplicates.

Every response carries an explicit ``adaptation_reason`` so the UI can show
*why* the interviewer chose the next question.

Engine provenance: ``adaptive-heuristic-v1``.
"""

from __future__ import annotations

from app.services.question_generator import QuestionGeneratorService

ENGINE_ID = "adaptive-heuristic-v1"

TIER_ORDER = ("EASY", "MEDIUM", "HARD")
PROBE_THRESHOLD = 55.0  # score at/below which a skill becomes a weak spot
STEP_UP_AVG = 80.0
STEP_DOWN_AVG = 50.0


def _tier_index(difficulty: str | None) -> int:
    if not difficulty:
        return 1
    try:
        return TIER_ORDER.index(difficulty.upper())
    except ValueError:
        return 1


def _mean(values: list[float]) -> float | None:
    if not values:
        return None
    return sum(values) / len(values)


class InterviewEngineService:
    """Selects the next interview question adaptively (offline)."""

    def __init__(self, generator: QuestionGeneratorService | None = None) -> None:
        self._generator = generator or QuestionGeneratorService()

    # ------------------------------------------------------------------
    # Session-state modeling
    # ------------------------------------------------------------------

    def _paced_tier(self, base_difficulty: str, asked_count: int, question_count: int, avg: float | None) -> tuple[str, str | None]:
        """Return (target_tier, human_reason for the tier change or None)."""
        base = (base_difficulty or "MEDIUM").upper()
        if base == "MIXED":
            # Ramp across the session: EASY → MEDIUM → HARD, ~thirds.
            third = max(1, question_count // 3)
            index = 0 if asked_count < third else (1 if asked_count < 2 * third else 2)
            tier = TIER_ORDER[index]
        else:
            index = _tier_index(base)
            tier = TIER_ORDER[index]

        if avg is None:
            return tier, None

        if avg >= STEP_UP_AVG and index < 2:
            return TIER_ORDER[min(2, index + 1)], f"recent answers average {avg:.0f}/100 — raising difficulty"
        if avg < STEP_DOWN_AVG and index > 0:
            return TIER_ORDER[max(0, index - 1)], f"recent answers average {avg:.0f}/100 — easing off to rebuild momentum"
        if avg >= STEP_UP_AVG:
            return tier, f"recent answers average {avg:.0f}/100 — holding at the hardest tier"
        return tier, None

    def _weakest_skill(self, history: list[dict]) -> tuple[str | None, float | None]:
        """Worst-scoring probed skill below threshold.

        Only entries with an explicit ``skill_tag`` qualify — the probe
        replacement injects the value into question templates, so a category
        label (e.g. "SITUATIONAL") must never leak in as a skill name.
        Category-level weak spots still influence difficulty pacing via
        their scores.
        """
        worst: tuple[str | None, float | None] = (None, None)
        for entry in history:
            score = entry.get("score")
            if score is None:
                continue
            probe = entry.get("skill_tag")
            if not probe:
                continue
            if worst[1] is None or score < worst[1]:
                worst = (probe, float(score))
        if worst[1] is not None and worst[1] <= PROBE_THRESHOLD:
            return worst
        return (None, None)

    # ------------------------------------------------------------------
    # Selection
    # ------------------------------------------------------------------

    def next_question(
        self,
        role: str,
        seniority: str | None = None,
        interview_history: list[dict] | None = None,
        planned_questions: list[dict] | None = None,
        base_difficulty: str = "MEDIUM",
        question_count: int = 6,
        resume_context: str | None = None,
        job_context: str | None = None,
    ) -> dict:
        """Return {question, selected_planned_id, source, adaptation_reason, engine}.

        ``planned_questions`` entries carry {id, text, category, difficulty,
        skill_tag, rubric_points} in session order. The engine either keeps
        the next planned question (``selected_planned_id`` set) or generates
        one targeted replacement (``question`` dict, ``source="adaptive"``).
        """
        if not role or len(role.strip()) < 2:
            raise ValueError("Role is required (minimum 2 characters).")
        history = interview_history or []
        planned = planned_questions or []
        if not planned:
            raise ValueError("At least one planned question is required to pick the next one.")

        asked_count = len(history)
        scores = [float(h["score"]) for h in history if h.get("score") is not None]
        avg = _mean(scores[-3:]) if scores else None

        tier, tier_reason = self._paced_tier(base_difficulty, asked_count, question_count, avg)
        weak_skill, weak_score = self._weakest_skill(history)

        next_planned = planned[0]
        planned_category = next_planned.get("category") or "TECHNICAL"
        planned_tier_index = _tier_index(next_planned.get("difficulty"))
        tier_distance = abs(planned_tier_index - _tier_index(tier))

        covered_categories = {h.get("category") for h in history if h.get("category")}
        category_uncovered = planned_category not in covered_categories

        # Fit score for keeping the planned question as-is.
        fit = 0
        if weak_skill and (next_planned.get("skill_tag") or "").lower() == weak_skill.lower():
            fit += 2
        if tier_distance >= 2:
            fit -= 2
        elif tier_distance == 1:
            fit -= 1
        if category_uncovered:
            fit += 1

        replace_probe = bool(
            weak_skill and weak_score is not None and weak_score <= PROBE_THRESHOLD
            and (next_planned.get("skill_tag") or "").lower() != weak_skill.lower()
            and asked_count >= 1
        )

        exclude_texts = [h.get("question_text") for h in history if h.get("question_text")]
        exclude_texts += [p.get("text") for p in planned if p.get("text")]

        if fit < 0 or replace_probe:
            # Generate a targeted replacement at the paced tier. A weak-skill
            # probe must be a TECHNICAL question (skill_tag probing only
            # exists there); pacing replacements preserve planned coverage.
            probe_category = "TECHNICAL" if replace_probe else planned_category
            focus_skill = weak_skill if replace_probe else None
            try:
                generated = self._generator.generate(
                    role.strip(),
                    seniority=seniority,
                    resume_context=resume_context,
                    job_context=job_context,
                    count=1,
                    difficulty=tier,
                    categories=[probe_category],
                    exclude_texts=[t for t in exclude_texts if t],
                    focus_skill=focus_skill,
                )
            except ValueError:
                generated = []
            question = generated[0] if generated else None
            # Integrity guards: a probe must actually probe the weak skill,
            # and a pacing replacement must stay in the planned category —
            # otherwise fall back to the planned question (honest UI).
            if question and focus_skill and question.get("skill_tag") != focus_skill:
                question = None
            if question and not focus_skill and question.get("category") != planned_category:
                question = None
            if question and question.get("text") and question["text"] not in exclude_texts:
                reason = self._replacement_reason(
                    tier_reason=tier_reason,
                    tier=question.get("difficulty") or tier,
                    category=question.get("category") or probe_category,
                    skill=question.get("skill_tag"),
                    weak_skill=weak_skill,
                    weak_score=weak_score,
                    replace_probe=replace_probe,
                )
                return {
                    "question": question,
                    "selected_planned_id": None,
                    "source": "adaptive",
                    "adaptation_reason": reason,
                    "engine": ENGINE_ID,
                }
            # Generation failed, duplicated or off-target — fall back to the
            # planned set, saying so explicitly.
            if replace_probe and weak_skill:
                score_part = f" (scored {weak_score:.0f}/100)" if weak_score is not None else ""
                reason = (
                    f"Weak spot {weak_skill}{score_part} noted — no focused probe available "
                    "right now, so the planned question stays."
                )
            else:
                reason = self._keep_reason(tier_reason, tier, planned_category, next_planned.get("skill_tag"), avg)
            return {
                "question": {
                    "text": next_planned.get("text", ""),
                    "category": next_planned.get("category"),
                    "difficulty": next_planned.get("difficulty"),
                    "skill_tag": next_planned.get("skill_tag"),
                    "rubric_points": next_planned.get("rubric_points") or [],
                },
                "selected_planned_id": next_planned.get("id"),
                "source": "planned",
                "adaptation_reason": reason,
                "engine": ENGINE_ID,
            }

        skill_label = next_planned.get("skill_tag")
        reason = self._keep_reason(tier_reason, tier, planned_category, skill_label, avg)
        return {
            "question": {
                "text": next_planned.get("text", ""),
                "category": next_planned.get("category"),
                "difficulty": next_planned.get("difficulty"),
                "skill_tag": next_planned.get("skill_tag"),
                "rubric_points": next_planned.get("rubric_points") or [],
            },
            "selected_planned_id": next_planned.get("id"),
            "source": "planned",
            "adaptation_reason": reason,
            "engine": ENGINE_ID,
        }

    # ------------------------------------------------------------------
    # Reasons
    # ------------------------------------------------------------------

    def _keep_reason(self, tier_reason: str | None, tier: str, category: str, skill: str | None, avg: float | None) -> str:
        if tier_reason and avg is not None and avg >= STEP_UP_AVG:
            return f"On a strong streak ({tier_reason}) — but this planned {category} question already runs at {tier}, so it stays."
        if tier_reason:
            return f"{tier_reason.capitalize()} — the next planned question already fits the {tier} pace, so it stays."
        if avg is not None and avg < STEP_DOWN_AVG:
            probe = f" probing {skill}" if skill else ""
            return f"Keeping the planned question{probe} — recent answers average {avg:.0f}/100, so the plan continues to rebuild momentum."
        if avg is not None:
            probe = f" probing {skill}" if skill else ""
            return f"Keeping the planned question{probe} — pacing is on target (recent avg {avg:.0f}/100)."
        return f"Starting with the planned {category} question at {tier}."

    def _replacement_reason(
        self,
        tier_reason: str | None,
        tier: str,
        category: str,
        skill: str | None,
        weak_skill: str | None,
        weak_score: float | None,
        replace_probe: bool,
    ) -> str:
        skill_label = skill or weak_skill
        if replace_probe and weak_skill:
            score_part = f" (scored {weak_score:.0f}/100)" if weak_score is not None else ""
            return (
                f"Weak spot detected: {weak_skill}{score_part} — inserting a focused "
                f"{tier} question on it before continuing with the plan."
            )
        pacing = tier_reason or f"pacing target is {tier}"
        return (
            f"Swapped the next planned question for a {tier} {category} probe"
            f"{f' on {skill_label}' if skill_label else ''} — {pacing}."
        )
