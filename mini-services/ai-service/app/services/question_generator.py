"""Personalized interview question generation engine (real implementation, Phase 4).

Deterministic, template-driven generation that runs fully offline — the
project's clearly-marked development fallback. Personalization comes from
parsing the candidate's resume context with the shared NLP engines:

1. Extract taxonomy skills from the resume (probe pool) and from the job
   description (demanded pool — preferred when present).
2. Parse the resume for total experience, projects and leadership signals
   (``ResumeParserService``) to anchor behavioral questions.
3. Allocate the question count across categories (TECHNICAL / BEHAVIORAL /
   SYSTEM_DESIGN / SITUATIONAL / HR) with a largest-remainder mix, or evenly
   across an explicit category filter.
4. For each slot pick a template at the requested difficulty tier and fill
   it with personalized context ({skill}, {role}, {project}, {years}).
5. Attach a category-aware scoring rubric (``rubric_points``) consumed by
   answer evaluation (Phase 6).

Output contract per question: ``{text, category, difficulty, skill_tag,
rubric_points}``. Every generation call carries its provenance in the
router's ``engine`` field so the UI can label output honestly.
"""

from __future__ import annotations

import random
import re

from app.services.resume_parser import ResumeParserService
from app.services.skill_extractor import SkillExtractorService
from app.services.taxonomy import TAXONOMY

ENGINE_ID = "heuristic-templates-v1"

CATEGORIES = ("TECHNICAL", "BEHAVIORAL", "SYSTEM_DESIGN", "SITUATIONAL", "HR")
DIFFICULTIES = ("EASY", "MEDIUM", "HARD", "MIXED")
DIFFICULTY_TIER_ORDER = {"EASY": ("easy", "medium", "hard"), "MEDIUM": ("medium", "easy", "hard"), "HARD": ("hard", "medium", "easy")}

SENIOR_LEVELS = {"SENIOR", "LEAD", "PRINCIPAL", "STAFF", "HEAD"}

TECH_SKILL_CATEGORIES = ("LANGUAGE", "FRAMEWORK", "LIBRARY", "DATABASE", "CLOUD_DEVOPS", "TOOL", "CONCEPT", "DATA_AI", "SECURITY", "MOBILE")

# Default category mix (weights sum to 1.0).
CATEGORY_WEIGHTS = {
    "TECHNICAL": 0.45,
    "BEHAVIORAL": 0.20,
    "SYSTEM_DESIGN": 0.15,
    "SITUATIONAL": 0.12,
    "HR": 0.08,
}

LEADERSHIP_SKILLS = {"Leadership", "Mentoring", "Stakeholder Management", "Project Management", "Teamwork"}

# ---------------------------------------------------------------------------
# Technical templates by skill category, each tagged with a difficulty tier
# ---------------------------------------------------------------------------

TECH_TEMPLATES: dict[str, list[tuple[str, str]]] = {
    "LANGUAGE": [
        ("Walk me through the most complex thing you have built with {skill}. What made it complex, and how did you structure the code?", "medium"),
        ("In {skill}, how do you approach error handling and edge cases? Give a concrete example from your own work.", "medium"),
        ("Explain the core features of {skill} you rely on daily, and one limitation you have hit in practice.", "easy"),
        ("Where does {skill} break down at scale or under edge cases? What alternatives did you evaluate, and why?", "hard"),
    ],
    "FRAMEWORK": [
        ("You list {skill} on your resume. Explain its core execution model, and when you would avoid it for a new project.", "medium"),
        ("Describe a performance problem you solved in {skill}. How did you find the bottleneck and what changed?", "medium"),
        ("What does a sensible project structure look like in {skill}, and why? Compare it to an approach you have rejected.", "easy"),
        ("How do you keep a large {skill} codebase maintainable — testing strategy, state boundaries, upgrade risk? Defend your choices.", "hard"),
    ],
    "LIBRARY": [
        ("Why did you choose {skill} over the alternatives? What trade-off did you accept with that choice?", "medium"),
        ("Describe how {skill} fits into the data flow of your last project, end to end.", "easy"),
        ("What are the classic misuse pitfalls of {skill}, and how do you guard against them in review?", "hard"),
    ],
    "DATABASE": [
        ("Given a slow query against {skill}, walk me through your diagnosis step by step.", "medium"),
        ("How do you design a {skill} schema for a high-write workload? What trade-offs do you accept?", "hard"),
        ("Explain how you model relationships in {skill} — joins versus embedding versus normalization, with an example.", "easy"),
    ],
    "CLOUD_DEVOPS": [
        ("Describe how you would deploy a service built around {skill} with zero downtime. What fails first in practice?", "hard"),
        ("Walk me through your {skill} setup on your last project — what you ran, how it was configured, and what you would change now.", "medium"),
        ("What do you check first when a deployment involving {skill} goes wrong? Give an example.", "easy"),
    ],
    "TOOL": [
        ("How does {skill} fit into your day-to-day workflow, and what does it visibly improve?", "easy"),
        ("Describe a team-level practice you built around {skill} (reviews, pipelines, docs). What problem did it solve?", "medium"),
    ],
    "CONCEPT": [
        ("Explain {skill} to a junior engineer using a concrete example from something you have shipped.", "easy"),
        ("Tell me about a bug related to {skill} that took you the longest to find. What was the root cause?", "medium"),
        ("How do you apply {skill} differently under deadline pressure versus on a greenfield project? Where do you refuse to compromise?", "hard"),
    ],
    "DATA_AI": [
        ("Describe an end-to-end {skill} problem you worked on — data, method, evaluation and outcome.", "medium"),
        ("How do you validate that a {skill} approach actually works before shipping it? What metrics do you trust?", "hard"),
        ("What is the simplest way to get value from {skill} in a product, and what is overkill for most teams?", "easy"),
    ],
    "SECURITY": [
        ("How do you fold {skill} into everyday development without slowing the team down?", "medium"),
        ("Walk me through a security review you performed. What did you find and how was it fixed?", "hard"),
    ],
    "MOBILE": [
        ("Describe an app or screen you shipped with {skill} — device constraints you had to respect and how you tested it.", "medium"),
        ("What is different about building for mobile versus web, from your {skill} experience?", "easy"),
    ],
    "_default": [
        ("Rate your depth in {skill} honestly. What is one advanced aspect you have not mastered, and how would you close that gap?", "medium"),
        ("Describe how {skill} fits into the last system you worked on, end to end.", "easy"),
        ("What separates a great {skill} practitioner from an average one? Where do you sit today?", "hard"),
    ],
}

# Role-generic technical probes when no skills can be extracted.
ROLE_TECH_TEMPLATES: list[tuple[str, str]] = [
    ("Walk me through the tech stack you would choose to ship a {role} product from scratch, and defend each choice.", "medium"),
    ("What does a typical day look like for you as a {role}, and which part of your craft are you sharpening right now?", "easy"),
    ("A stakeholder asks you to cut quality to hit a {role} deadline. What do you cut first, and what do you refuse to cut?", "hard"),
]

# ---------------------------------------------------------------------------
# System design, behavioral, situational and HR templates
# ---------------------------------------------------------------------------

SYSTEM_DESIGN_JUNIOR: list[tuple[str, str]] = [
    ("Design a URL shortener. Cover the data model, the main components and one trade-off you would highlight in review.", "medium"),
    ("Design a team to-do board with offline support. Where does state live, and how do you keep devices in sync?", "hard"),
    ("Design a feedback widget for a marketing site. Walk through collection, storage and the dashboard on top.", "easy"),
]

SYSTEM_DESIGN_SENIOR: list[tuple[str, str]] = [
    ("Design a notification fan-out service for 5 million daily users. Cover architecture, delivery guarantees and failure modes.", "hard"),
    ("Design a job-matching engine that scores candidates against openings in near real time. Data flow, ranking signals, cold-start handling.", "hard"),
    ("Design the analytics pipeline behind a product dashboard — ingestion, storage, aggregation and cost control.", "medium"),
    ("Design a feature-flag system that safely rolls out changes across services. What makes an unsafe rollout, and how do you prevent it?", "medium"),
]

BEHAVIORAL_TEMPLATES: list[tuple[str, str]] = [
    ("Tell me about the toughest deadline you have faced in your last role. How did you scope the work, and what did you cut?", "medium"),
    ("Describe a time you were wrong about a technical decision. How did you find out, and what did you change?", "medium"),
    ("Walk me through a disagreement with a teammate or stakeholder about a technical choice. How did it end?", "medium"),
    ("What is a piece of work from the past year you are genuinely proud of, and what made it hard?", "easy"),
    ("Your {project} project — tell me the story: the problem, your approach, and what you would do differently now.", "medium"),
    ("Tell me about a time you had to say no to a request from above you. How did you keep the relationship intact?", "hard"),
]

BEHAVIORAL_LEADERSHIP: list[tuple[str, str]] = [
    ("Your background shows mentoring and leadership. Describe a time you had to give hard feedback to a teammate. What happened?", "medium"),
    ("Tell me about a project you led end to end. How did you split the work, and what did you learn about delegation?", "hard"),
]

SITUATIONAL_TEMPLATES: list[tuple[str, str]] = [
    ("Production breaks 30 minutes before a big demo and the bug traces back to your code. What are your first three moves?", "medium"),
    ("Your team gets a feature request mid-sprint that would touch core code. Walk me through how you would respond.", "easy"),
    ("You inherit a codebase with no tests and a release next week. What is your plan for the first five days?", "medium"),
    ("A critical dependency goes down during your on-call shift and the runbook is outdated. What do you do?", "hard"),
    ("Two teammates disagree loudly in review and the thread is stalling the release. You are the mediator — what do you do?", "hard"),
]

HR_TEMPLATES: list[tuple[str, str]] = [
    ("Why this {role} role, and why now? What do you want from the next 12 months that your current work is not giving you?", "easy"),
    ("Where do you want your career to grow — depth as an individual contributor, or toward leading others? Be honest about why.", "medium"),
    ("What kind of team culture makes you do your best work? Give an example of an environment where you thrived.", "easy"),
    ("Walk me through your resume in two minutes, framing it for this {role} opening. What is the through-line?", "medium"),
    ("What does compensation need to look like for this to work, and what flexibility do you have around it?", "hard"),
]

# ---------------------------------------------------------------------------
# Category rubrics (returned with every question for Phase 6 evaluation)
# ---------------------------------------------------------------------------

CATEGORY_RUBRICS: dict[str, list[str]] = {
    "TECHNICAL": [
        "Explains the core concepts accurately",
        "Grounds the answer in a concrete project example",
        "Names trade-offs or alternatives considered",
        "Structures the answer: context, approach, outcome",
    ],
    "BEHAVIORAL": [
        "Uses a STAR structure (situation, task, action, result)",
        "Owns their role honestly, including mistakes",
        "Quantifies the outcome where possible",
        "Shows self-awareness and what they changed afterwards",
    ],
    "SYSTEM_DESIGN": [
        "Clarifies requirements and constraints first",
        "Proposes a sensible data model",
        "Identifies bottlenecks and failure modes",
        "Justifies at least one explicit trade-off",
    ],
    "SITUATIONAL": [
        "Prioritizes communication and triage before code",
        "Lays out a clear step-by-step plan",
        "Considers stakeholders, rollback and follow-up",
        "Reflects on prevention afterwards",
    ],
    "HR": [
        "Ties motivation to specifics of the role",
        "Shows realistic, grounded career goals",
        "Is honest without negativity about past employers",
    ],
}


def _skill_category(name: str) -> str | None:
    for category, entries in TAXONOMY.items():
        for canonical, _aliases in entries:
            if canonical == name:
                return category
    return None


def _parse_years(text: str) -> float | None:
    match = re.search(r"(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b", text[:2000], re.I)
    return float(match.group(1)) if match else None


class QuestionGeneratorService:
    """Generates tailored interview question sets with rubrics (offline)."""

    def __init__(self, extractor: SkillExtractorService | None = None) -> None:
        self._extractor = extractor or SkillExtractorService()
        self._parser = ResumeParserService()

    # ------------------------------------------------------------------
    # Context extraction
    # ------------------------------------------------------------------

    def _probe_skills(self, resume_text: str | None, job_context: str | None) -> list[str]:
        """Skills to probe: job-demanded first, then resume-owned."""
        ordered: list[str] = []
        seen: set[str] = set()

        def add_from(text: str) -> None:
            try:
                skills = self._extractor.extract(text)
            except ValueError:
                return
            # Prefer concrete technical skills over soft skills for probes.
            skills.sort(key=lambda s: (0 if s["category"] in TECH_SKILL_CATEGORIES else 1, -s["confidence"]))
            for skill in skills:
                if skill["name"] not in seen:
                    seen.add(skill["name"])
                    ordered.append(skill["name"])

        if job_context:
            add_from(job_context)
        if resume_text:
            add_from(resume_text)
        return ordered[:40]

    def _resume_facts(self, resume_text: str | None) -> dict:
        facts: dict = {"years": None, "projects": [], "leadership": False, "skill_names": set()}
        if not resume_text or len(resume_text.strip()) < 20:
            return facts
        facts["years"] = _parse_years(resume_text)
        extracted = self._safe_extract(resume_text)
        facts["skill_names"] = {s["name"] for s in extracted}
        try:
            parsed = self._parser.parse(resume_text, skill_matcher=self._extractor.match_in_fragment)
            if facts["years"] is None:
                facts["years"] = parsed.get("totalExperienceYears")
            facts["projects"] = [
                p["name"] for p in parsed.get("projects", []) if p.get("name")
            ][:6]
        except Exception:
            # Parser failures must never block generation; regex fallbacks above apply.
            pass
        lowered = resume_text.lower()
        facts["leadership"] = (
            any(alias in lowered for alias in ("led", "mentored", "team lead", "managed"))
            or bool(facts["skill_names"] & LEADERSHIP_SKILLS)
        )
        return facts

    def _safe_extract(self, text: str) -> list[dict]:
        try:
            return self._extractor.extract(text)
        except ValueError:
            return []

    # ------------------------------------------------------------------
    # Allocation
    # ------------------------------------------------------------------

    def _allocate_categories(self, count: int, categories: list[str] | None) -> list[str]:
        """Return an ordered category per question slot."""
        if categories:
            valid = [c for c in categories if c in CATEGORIES]
            if valid:
                base = [valid[i % len(valid)] for i in range(count)]
                rng = random.Random()
                rng.shuffle(base)
                return base

        # Largest-remainder allocation from the default mix, with small-set
        # guards so short sessions still cover the interview arc.
        raw = {c: CATEGORY_WEIGHTS[c] * count for c in CATEGORIES}
        counts = {c: int(v) for c, v in raw.items()}
        remainder = count - sum(counts.values())
        if remainder > 0:
            leftovers = sorted(CATEGORIES, key=lambda c: raw[c] - counts[c], reverse=True)
            for i in range(remainder):
                counts[leftovers[i % len(leftovers)]] += 1
        if count >= 4:
            if counts["BEHAVIORAL"] == 0:
                counts["BEHAVIORAL"] += 1
                for c in ("TECHNICAL", "SITUATIONAL", "SYSTEM_DESIGN"):
                    if counts[c] > 1:
                        counts[c] -= 1
                        break
            if counts["HR"] == 0:
                counts["HR"] += 1
                for c in ("TECHNICAL", "SITUATIONAL", "SYSTEM_DESIGN"):
                    if counts[c] > 1:
                        counts[c] -= 1
                        break
        slots: list[str] = []
        for category in CATEGORIES:
            slots.extend([category] * counts[category])
        rng = random.Random()
        rng.shuffle(slots)
        return slots[:count]

    def _difficulty_for(self, index: int, difficulty: str) -> str:
        if difficulty in DIFFICULTY_TIER_ORDER:
            return difficulty
        return ("EASY", "MEDIUM", "HARD")[index % 3]

    def _pick_template(
        self,
        pool: list[tuple[str, str]],
        difficulty: str,
        used: set[str],
        rng: random.Random,
        raw_used: set[str] | None = None,
    ) -> tuple[str, str]:
        tier_order = DIFFICULTY_TIER_ORDER.get(difficulty, DIFFICULTY_TIER_ORDER["MEDIUM"])
        unused = [t for t in pool if t[0] not in used]
        if not unused:
            unused = pool[:]
        # Prefer templates not yet used in this set (raw, pre-substitution),
        # so e.g. two skills don't both get the same probe phrasing.
        if raw_used is not None:
            fresh = [t for t in unused if t[0] not in raw_used]
            if fresh:
                unused = fresh
        for tier in tier_order:
            candidates = [t for t in unused if t[1] == tier]
            if candidates:
                chosen = rng.choice(candidates)
                if raw_used is not None:
                    raw_used.add(chosen[0])
                return chosen
        chosen = rng.choice(unused)
        if raw_used is not None:
            raw_used.add(chosen[0])
        return chosen

    # ------------------------------------------------------------------
    # Generation
    # ------------------------------------------------------------------

    def generate(
        self,
        role: str,
        seniority: str | None = None,
        resume_context: str | None = None,
        job_context: str | None = None,
        count: int = 6,
        difficulty: str = "MEDIUM",
        categories: list[str] | None = None,
        exclude_texts: list[str] | None = None,
        focus_skill: str | None = None,
    ) -> list[dict]:
        """Return question dicts shaped {text, category, difficulty, skill_tag, rubric_points}.

        ``exclude_texts`` suppresses questions already asked/planned (used by
        the adaptive engine when generating a targeted replacement).
        ``focus_skill`` forces TECHNICAL slots to probe a specific skill
        (used for weak-skill follow-ups).
        """
        exclude_set = {t for t in (exclude_texts or []) if t}
        if not role or len(role.strip()) < 2:
            raise ValueError("Role is required (minimum 2 characters).")
        if difficulty not in DIFFICULTIES:
            raise ValueError(f"Difficulty must be one of {', '.join(DIFFICULTIES)}.")
        count = max(1, min(int(count), 20))
        role = role.strip()
        seniority_clean = (seniority or "").strip() or None
        is_senior = bool(seniority_clean and seniority_clean.upper() in SENIOR_LEVELS)

        rng = random.Random()
        facts = self._resume_facts(resume_context)
        probes = self._probe_skills(resume_context, job_context)
        tech_probes = [s for s in probes if _skill_category(s) in TECH_SKILL_CATEGORIES] or probes

        used_texts: set[str] = set()
        raw_used: set[str] = set()
        questions: list[dict] = []
        allocation = self._allocate_categories(count, categories)
        probe_cycle = rng.sample(tech_probes, len(tech_probes)) if tech_probes else []
        project_cycle = rng.sample(facts["projects"], len(facts["projects"])) if facts["projects"] else []

        for index, category in enumerate(allocation):
            slot_difficulty = self._difficulty_for(index, difficulty)
            skill_tag: str | None = None
            rubric = list(CATEGORY_RUBRICS[category])

            if category == "TECHNICAL":
                if focus_skill:
                    # Adaptive engine probing a specific weak skill.
                    skill = focus_skill
                    skill_tag = skill
                    templates = TECH_TEMPLATES.get(_skill_category(skill) or "", TECH_TEMPLATES["_default"])
                    text, tier = self._pick_template(templates, slot_difficulty, used_texts, rng, raw_used)
                    rubric = [f"Explains {skill} concepts accurately"] + [
                        p for p in rubric if p != "Explains the core concepts accurately"
                    ]
                elif probe_cycle:
                    skill = probe_cycle[index % len(probe_cycle)]
                    skill_tag = skill
                    templates = TECH_TEMPLATES.get(_skill_category(skill) or "", TECH_TEMPLATES["_default"])
                    text, tier = self._pick_template(templates, slot_difficulty, used_texts, rng, raw_used)
                    # The skill-specific point replaces the generic "core
                    # concepts" rubric entry to avoid duplication.
                    rubric = [f"Explains {skill} concepts accurately"] + [
                        p for p in rubric if p != "Explains the core concepts accurately"
                    ]
                else:
                    text, tier = self._pick_template(ROLE_TECH_TEMPLATES, slot_difficulty, used_texts, rng, raw_used)
            elif category == "SYSTEM_DESIGN":
                pool = SYSTEM_DESIGN_SENIOR if (is_senior or slot_difficulty == "HARD") else SYSTEM_DESIGN_JUNIOR
                text, tier = self._pick_template(pool, slot_difficulty, used_texts, rng, raw_used)
            elif category == "BEHAVIORAL":
                pool = list(BEHAVIORAL_TEMPLATES)
                if facts["leadership"]:
                    pool = pool + BEHAVIORAL_LEADERSHIP
                if not project_cycle:
                    # Project-anchored questions only make sense with a parsed project.
                    pool = [t for t in pool if "{project}" not in t[0]]
                text, tier = self._pick_template(pool, slot_difficulty, used_texts, rng, raw_used)
            elif category == "SITUATIONAL":
                text, tier = self._pick_template(SITUATIONAL_TEMPLATES, slot_difficulty, used_texts, rng)
            else:  # HR
                text, tier = self._pick_template(HR_TEMPLATES, slot_difficulty, used_texts, rng)

            # Re-derive difficulty from the template tier (MIXED sessions and
            # tier fallbacks make the slot difficulty approximate).
            question_difficulty = {"easy": "EASY", "medium": "MEDIUM", "hard": "HARD"}[tier]

            # Fill personalized placeholders (replace, never str.format —
            # user-provided role text may contain braces).
            fill = {"skill": skill_tag or role, "role": role}
            text = text.replace("{skill}", fill["skill"]).replace("{role}", fill["role"])
            if "{project}" in text:
                text = text.replace("{project}", project_cycle.pop(0) if project_cycle else "latest")

            if text in used_texts or text in exclude_set:
                # A repeated template after pool exhaustion (or a text the
                # adaptive engine asked us to avoid) — skip duplicates.
                continue
            used_texts.add(text)

            questions.append({
                "text": text,
                "category": category,
                "difficulty": question_difficulty,
                "skill_tag": skill_tag,
                "rubric_points": rubric[:5],
            })

        # Keep question count honest when dedup dropped slots.
        while len(questions) < count:
            category = allocation[len(questions) % len(allocation)]
            if category == "TECHNICAL" and focus_skill:
                pool = TECH_TEMPLATES.get(_skill_category(focus_skill) or "", TECH_TEMPLATES["_default"])
            else:
                pool = {
                    "TECHNICAL": ROLE_TECH_TEMPLATES,
                    "SYSTEM_DESIGN": SYSTEM_DESIGN_SENIOR if is_senior else SYSTEM_DESIGN_JUNIOR,
                    "BEHAVIORAL": BEHAVIORAL_TEMPLATES,
                    "SITUATIONAL": SITUATIONAL_TEMPLATES,
                    "HR": HR_TEMPLATES,
                }[category]
            text, tier = self._pick_template(pool, "MEDIUM", used_texts, rng, raw_used)
            text = text.replace("{skill}", focus_skill or role).replace("{role}", role)
            if "{project}" in text:
                text = text.replace("{project}", "latest")
            if text in exclude_set:
                # All templates exhausted against the exclusion list — stop
                # rather than emitting a duplicate.
                break
            used_texts.add(text)
            questions.append({
                "text": text,
                "category": category,
                "difficulty": {"easy": "EASY", "medium": "MEDIUM", "hard": "HARD"}[tier],
                "skill_tag": focus_skill if (category == "TECHNICAL" and focus_skill) else None,
                "rubric_points": CATEGORY_RUBRICS[category][:5],
            })

        return questions[:count]
