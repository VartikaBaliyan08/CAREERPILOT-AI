"""Career roadmap advisor service (live, Phase 7).

Builds a personalized, time-phased career roadmap toward a target role — the
project's clearly-marked development fallback for career planning. No external
model is required; every result carries its provenance in the ``engine`` field
so the UI can label output honestly.

Engine: deterministic planner ("heuristic-planner-v1"):

- Phases: the plan horizon (``timeline_months``) is split into 2–4 named
  milestones (Foundation → Applied Depth → Proof of Work → Interview Ready)
  with proportional month windows.
- Gap sequencing: the skill gaps supplied by the backend (highest-demand first,
  derived from match reports or the user's explicit focus areas) are spread
  round-robin across the learning milestones so the most urgent gaps land in
  the earliest months.
- Tasks: each gap expands into a SKILL learning task plus a PRACTICE drill;
  the plan additionally carries a portfolio PROJECT, certification prep when a
  certifiable gap is detected (cloud / devops / security / agile), and the
  final milestone always closes with positioning (resume/portfolio refresh),
  networking and weekly mock-interview practice.
- Resources: a curated, code-free dictionary maps common skills to real,
  free learning resources (official docs, freeCodeCamp, roadmaps.sh…);
  unknown skills fall back to stable search links.
- Effort: per-task effort hour estimates roll up into per-milestone totals so
  the UI can show workload per phase.

When an OpenAI-compatible key is configured the service exposes an LLM seam
(``_llm_plan``) for richer planning; until that lands the deterministic plan
is always used and labelled.
"""

from __future__ import annotations

import re
from urllib.parse import quote

ENGINE_ID = "heuristic-planner-v1"

# ---------------------------------------------------------------------------
# Level labels
# ---------------------------------------------------------------------------

_LEVEL_LABELS = {
    "STUDENT": "student",
    "JUNIOR": "junior",
    "MID": "mid-level",
    "SENIOR": "senior",
    "LEAD": "lead",
    "PRINCIPAL": "principal",
}


def _level_label(level: str | None) -> str | None:
    if not level:
        return None
    return _LEVEL_LABELS.get(level.strip().upper(), level.strip().lower())


# ---------------------------------------------------------------------------
# Milestone phase planning
# ---------------------------------------------------------------------------

_PHASE_NAMES: dict[int, tuple[str, ...]] = {
    2: ("Foundation & Core Skills", "Proof of Work & Positioning"),
    3: ("Foundation & Core Skills", "Applied Depth & Portfolio", "Interview Ready & Positioning"),
    4: (
        "Foundation & Fundamentals",
        "Core Skill Depth",
        "Applied Projects & Portfolio",
        "Interview Readiness & Positioning",
    ),
}

_PHASE_FOCUS: dict[int, tuple[str, ...]] = {
    2: (
        "Close the highest-priority skill gaps and rebuild fundamentals.",
        "Turn skills into verifiable proof and position yourself for the market.",
    ),
    3: (
        "Close the highest-priority skill gaps and rebuild fundamentals.",
        "Deepen the remaining gaps and ship a substantial portfolio project.",
        "Sharpen interview delivery and position your profile for the target role.",
    ),
    4: (
        "Rebuild fundamentals and close the first priority gaps.",
        "Work through the remaining skill gaps with structured depth.",
        "Consolidate everything into applied projects and a public portfolio.",
        "Peak interview readiness and position your profile for the market.",
    ),
}


def _phase_windows(months: int, count: int) -> list[tuple[int, int]]:
    """Split ``months`` across ``count`` phases; earlier phases get the remainder."""
    base = months // count
    remainder = months % count
    windows: list[tuple[int, int]] = []
    cursor = 1
    for index in range(count):
        length = base + (1 if index < remainder else 0)
        windows.append((cursor, cursor + length - 1))
        cursor += length
    return windows


# ---------------------------------------------------------------------------
# Certifiable gaps
# ---------------------------------------------------------------------------

_CERT_MAP: tuple[tuple[str, str], ...] = (
    ("aws", "AWS Certified Solutions Architect – Associate"),
    ("azure", "Microsoft Certified: Azure Developer Associate (AZ-204)"),
    ("gcp", "Google Cloud Professional Cloud Developer"),
    ("kubernetes", "Certified Kubernetes Application Developer (CKAD)"),
    ("docker", "Docker Certified Associate"),
    ("terraform", "HashiCorp Certified: Terraform Associate"),
    ("cissp", "(ISC)² CISSP"),
    ("security", "CompTIA Security+"),
    ("scrum", "Professional Scrum Master I (PSM I)"),
    ("agile", "Professional Scrum Master I (PSM I)"),
    ("pmp", "Project Management Professional (PMP)"),
    ("data", "Google Data Analytics Professional Certificate"),
    ("machine learning", "Machine Learning Specialization (DeepLearning.AI)"),
    ("devops", "GitHub Foundations / DevOps path certification"),
)


def _certification_for(skill: str) -> str | None:
    lowered = skill.lower()
    for keyword, cert in _CERT_MAP:
        if re.search(rf"\b{re.escape(keyword)}\b", lowered):
            return cert
    return None


# ---------------------------------------------------------------------------
# Curated resource dictionary (free, stable, real URLs)
# ---------------------------------------------------------------------------

# keyword -> [(title, url, type, provider, duration_mins)]
RESOURCE_MAP: dict[str, tuple[tuple[str, str, str, str, int], ...]] = {
    "react": (
        ("React Official Docs — Learn", "https://react.dev/learn", "DOC", "react.dev", 480),
        ("React Course for Beginners", "https://www.youtube.com/watch?v=SqcY0GlETPk", "VIDEO", "YouTube · Programming with Mosh", 240),
        ("React Challenges", "https://react.dev/learn", "PRACTICE", "react.dev", 120),
    ),
    "next.js": (
        ("Next.js App Router Course", "https://nextjs.org/learn", "COURSE", "nextjs.org", 480),
        ("Next.js Documentation", "https://nextjs.org/docs", "DOC", "nextjs.org", 300),
    ),
    "typescript": (
        ("TypeScript Handbook", "https://www.typescriptlang.org/docs/handbook/intro.html", "DOC", "typescriptlang.org", 360),
        ("TypeScript Exercises", "https://typescript-exercises.github.io/", "PRACTICE", "typescript-exercises.github.io", 180),
    ),
    "javascript": (
        ("The Modern JavaScript Tutorial", "https://javascript.info/", "COURSE", "javascript.info", 900),
        ("JavaScript Algorithms", "https://github.com/trekhleb/javascript-algorithms", "PRACTICE", "GitHub", 300),
    ),
    "python": (
        ("Python Official Tutorial", "https://docs.python.org/3/tutorial/", "DOC", "python.org", 600),
        ("Automate the Boring Stuff with Python", "https://automatetheboringstuff.com/", "BOOK", "automatetheboringstuff.com", 900),
    ),
    "sql": (
        ("SQLBolt — Interactive Lessons", "https://sqlbolt.com/", "PRACTICE", "sqlbolt.com", 240),
        ("PostgreSQL Tutorial", "https://www.postgresqltutorial.com/", "COURSE", "postgresqltutorial.com", 480),
    ),
    "system design": (
        ("System Design Primer", "https://github.com/donnemartin/system-design-primer", "DOC", "GitHub", 900),
        ("System Design Interview — Concepts", "https://www.youtube.com/results?search_query=system+design+interview", "VIDEO", "YouTube", 480),
    ),
    "docker": (
        ("Docker Get Started", "https://docs.docker.com/get-started/", "DOC", "docs.docker.com", 240),
        ("Docker Workshop for Beginners", "https://docker-curriculum.com/", "COURSE", "docker-curriculum.com", 300),
    ),
    "kubernetes": (
        ("Kubernetes Basics", "https://kubernetes.io/docs/tutorials/kubernetes-basics/", "COURSE", "kubernetes.io", 420),
    ),
    "aws": (
        ("AWS Skill Builder — Cloud Practitioner path", "https://skillbuilder.aws/", "COURSE", "AWS", 600),
        ("AWS Well-Architected Framework", "https://docs.aws.amazon.com/wellarchitected/", "DOC", "AWS Docs", 300),
    ),
    "graphql": (
        ("GraphQL Official Tutorials", "https://graphql.org/learn/", "DOC", "graphql.org", 300),
        ("How to GraphQL", "https://www.howtographql.com/", "COURSE", "howtographql.com", 240),
    ),
    "testing": (
        ("Testing JavaScript", "https://testingjavascript.com/", "COURSE", "testingjavascript.com", 600),
        ("pytest Documentation", "https://docs.pytest.org/en/stable/", "DOC", "pytest", 240),
    ),
    "git": (
        ("Pro Git Book", "https://git-scm.com/book/en/v2", "BOOK", "git-scm.com", 600),
        ("Learn Git Branching", "https://learngitbranching.js.org/", "PRACTICE", "learngitbranching.js.org", 180),
    ),
    "data structures": (
        ("NeetCode Roadmap", "https://neetcode.io/roadmap", "PRACTICE", "neetcode.io", 1200),
        ("VisuAlgo — Data Structures", "https://visualgo.net/en", "DOC", "visualgo.net", 240),
    ),
    "algorithms": (
        ("NeetCode 150", "https://neetcode.io/practice", "PRACTICE", "neetcode.io", 1500),
        ("Algorithms Course — Princeton (free)", "https://algs4.cs.princeton.edu/home/", "COURSE", "Princeton", 900),
    ),
    "machine learning": (
        ("Machine Learning Specialization", "https://www.coursera.org/specializations/machine-learning-introduction", "COURSE", "Coursera · DeepLearning.AI", 1800),
        ("Kaggle Learn", "https://www.kaggle.com/learn", "PRACTICE", "Kaggle", 480),
    ),
    "communication": (
        ("Toastmasters Public Speaking Tips", "https://www.toastmasters.org/resources/public-speaking-tips", "ARTICLE", "Toastmasters", 60),
        ("Think Fast, Talk Smart (Stanford)", "https://www.youtube.com/watch?v=HAnw168huqA", "VIDEO", "YouTube · Stanford GSB", 90),
    ),
    "leadership": (
        ("The Manager's Path", "https://www.oreilly.com/library/view/the-managers-path/9781491973882/", "BOOK", "O'Reilly", 900),
    ),
    "css": (
        ("MDN CSS Guide", "https://developer.mozilla.org/en-US/docs/Learn/CSS", "DOC", "MDN", 420),
        ("Flexbox Froggy", "https://flexboxfroggy.com/", "PRACTICE", "flexboxfroggy.com", 60),
    ),
    "node.js": (
        ("Node.js Official Learn Guides", "https://nodejs.org/en/learn", "DOC", "nodejs.org", 360),
    ),
}


def _resources_for_skill(skill: str) -> list[dict]:
    """Curated resources for known skills; stable search links otherwise."""
    lowered = skill.lower()
    for keyword, resources in RESOURCE_MAP.items():
        if keyword in lowered:
            return [
                {"title": t, "url": u, "type": ty, "provider": p, "duration_mins": d}
                for (t, u, ty, p, d) in resources
            ]
    q = quote(skill)
    return [
        {
            "title": f"{skill} — freeCodeCamp tutorials",
            "url": f"https://www.freecodecamp.org/news/search?query={q}",
            "type": "COURSE",
            "provider": "freeCodeCamp",
            "duration_mins": 360,
        },
        {
            "title": f"{skill} — official documentation",
            "url": f"https://www.google.com/search?q={q}+official+documentation",
            "type": "DOC",
            "provider": "Web",
            "duration_mins": 240,
        },
        {
            "title": f"{skill} — hands-on practice sets",
            "url": f"https://www.google.com/search?q={q}+practice+exercises",
            "type": "PRACTICE",
            "provider": "Web",
            "duration_mins": 120,
        },
    ]


# ---------------------------------------------------------------------------
# Effort estimates (hours) per task category
# ---------------------------------------------------------------------------

_EFFORT = {
    "SKILL": 14,
    "PRACTICE": 5,
    "PROJECT": 20,
    "CERTIFICATION": 40,
    "NETWORKING": 3,
    "PORTFOLIO": 6,
}


class CareerAdvisorService:
    """Builds personalized career roadmaps toward a target role.

    Deterministic milestone planning across a time horizon, task breakdown
    with effort estimates and gap-closure sequencing. Every plan is labelled
    with ``engine`` provenance so the UI can mark the development fallback
    honestly.
    """

    def build_roadmap(
        self,
        target_role: str,
        current_role: str | None = None,
        current_level: str | None = None,
        target_level: str | None = None,
        timeline_months: int = 6,
        skill_gaps: list[str] | None = None,
    ) -> dict:
        """Return the RoadmapResult contract as a plain dict."""
        target_role = (target_role or "").strip()
        if len(target_role) < 2:
            raise ValueError("target_role must be at least 2 characters.")
        timeline_months = max(1, min(int(timeline_months or 6), 36))

        gaps: list[str] = []
        seen: set[str] = set()
        for raw in skill_gaps or []:
            name = (raw or "").strip()
            if name and name.lower() not in seen:
                seen.add(name.lower())
                gaps.append(name)
        gaps = gaps[:12]

        phase_count = 2 if timeline_months <= 3 else (3 if timeline_months <= 9 else 4)
        names = _PHASE_NAMES[phase_count]
        focus_lines = _PHASE_FOCUS[phase_count]
        windows = _phase_windows(timeline_months, phase_count)

        milestones: list[dict] = []
        for index in range(phase_count):
            start, end = windows[index]
            milestones.append(
                {
                    "id": f"m{index + 1}",
                    "title": f"{names[index]}",
                    "month_start": start,
                    "month_end": end,
                    "focus": focus_lines[index],
                    "goal": self._phase_goal(index, phase_count, target_role, target_level),
                    "task_ids": [],
                    "effort_hours": 0,
                }
            )
        learning_phases = max(phase_count - 1, 1)  # gaps never land in the final phase

        tasks: list[dict] = []

        # --- gap-driven tasks: spread round-robin across learning milestones --
        for order, gap in enumerate(gaps):
            phase_index = order % learning_phases
            milestone = milestones[phase_index]
            priority = "HIGH" if order < 2 else "MEDIUM"

            task_id = f"t{len(tasks) + 1}"
            tasks.append(
                {
                    "id": task_id,
                    "milestone_id": milestone["id"],
                    "title": f"Master {gap}",
                    "description": (
                        f"Work through a structured {gap} curriculum and rebuild the "
                        "fundamentals. Track progress weekly and keep notes you can "
                        "reference in interviews."
                    ),
                    "category": "SKILL",
                    "priority": priority,
                    "effort_hours": _EFFORT["SKILL"],
                    "resources": _resources_for_skill(gap),
                }
            )
            drill_id = f"t{len(tasks) + 1}"
            tasks.append(
                {
                    "id": drill_id,
                    "milestone_id": milestone["id"],
                    "title": f"{gap} drills",
                    "description": (
                        f"Solve focused {gap} exercises twice a week; target speed "
                        "and correctness under a light timebox."
                    ),
                    "category": "PRACTICE",
                    "priority": "MEDIUM" if priority == "HIGH" else "LOW",
                    "effort_hours": _EFFORT["PRACTICE"],
                    "resources": _resources_for_skill(gap)[-1:],
                }
            )

        # --- certification: only when a certifiable gap is detected ----------
        cert = next(
            (c for c in (_certification_for(g) for g in gaps) if c),
            None,
        )
        if cert and phase_count >= 3:
            cert_milestone = milestones[min(1, phase_count - 2)]
            cert_id = f"t{len(tasks) + 1}"
            tasks.append(
                {
                    "id": cert_id,
                    "milestone_id": cert_milestone["id"],
                    "title": f"Prepare for {cert}",
                    "description": (
                        "Follow the official exam guide, take two full practice "
                        "exams, and schedule the real exam before this milestone ends."
                    ),
                    "category": "CERTIFICATION",
                    "priority": "MEDIUM",
                    "effort_hours": _EFFORT["CERTIFICATION"],
                    "resources": [
                        {
                            "title": "Certification exam guide",
                            "url": f"https://www.google.com/search?q={quote(cert)}+exam+guide",
                            "type": "DOC",
                            "provider": "Vendor",
                            "duration_mins": 180,
                        }
                    ],
                }
            )

        # --- applied depth: one substantial portfolio project ------------------
        project_milestone = milestones[min(learning_phases - 1, phase_count - 2)] if phase_count >= 2 else milestones[0]
        stack = ", ".join(gaps[:3]) if gaps else "your core stack"
        project_id = f"t{len(tasks) + 1}"
        tasks.append(
            {
                "id": project_id,
                "milestone_id": project_milestone["id"],
                "title": f"Ship a portfolio project for {target_role}",
                "description": (
                    f"Design, build and deploy one end-to-end project that exercises "
                    f"{stack}. Write a README with architecture decisions and a short "
                    "demo video — this becomes your headline interview story."
                ),
                "category": "PROJECT",
                "priority": "HIGH",
                "effort_hours": _EFFORT["PROJECT"],
                "resources": [
                    {
                        "title": "How to choose a portfolio project",
                        "url": "https://www.freecodecamp.org/news/how-to-build-a-portfolio-project/",
                        "type": "ARTICLE",
                        "provider": "freeCodeCamp",
                        "duration_mins": 20,
                    }
                ],
            }
        )

        # --- final milestone: positioning, networking and interview readiness --
        final = milestones[-1]
        resume_id = f"t{len(tasks) + 1}"
        tasks.append(
            {
                "id": resume_id,
                "milestone_id": final["id"],
                "title": f"Reposition resume & LinkedIn for {target_role}",
                "description": (
                    "Rewrite your headline, summary and top bullets around the "
                    "target role. Quantify outcomes and mirror the vocabulary of "
                    "your saved job descriptions."
                ),
                "category": "PORTFOLIO",
                "priority": "HIGH",
                "effort_hours": _EFFORT["PORTFOLIO"],
                "resources": [
                    {
                        "title": "Resume keyword optimization guide",
                        "url": "https://www.freecodecamp.org/news/how-to-write-a-good-resume/",
                        "type": "ARTICLE",
                        "provider": "freeCodeCamp",
                        "duration_mins": 25,
                    }
                ],
            }
        )
        networking_id = f"t{len(tasks) + 1}"
        tasks.append(
            {
                "id": networking_id,
                "milestone_id": final["id"],
                "title": f"Talk to 3 engineers working as {target_role}s",
                "description": (
                    "Send three thoughtful outreach messages, ask about their path "
                    "and what actually matters in interviews for the role, and log "
                    "what you learn."
                ),
                "category": "NETWORKING",
                "priority": "LOW",
                "effort_hours": _EFFORT["NETWORKING"],
                "resources": [
                    {
                        "title": "Informational outreach templates",
                        "url": "https://www.linkedin.com/",
                        "type": "PRACTICE",
                        "provider": "LinkedIn",
                        "duration_mins": 30,
                    }
                ],
            }
        )
        mock_id = f"t{len(tasks) + 1}"
        tasks.append(
            {
                "id": mock_id,
                "milestone_id": final["id"],
                "title": f"Weekly AI mock interviews for {target_role}",
                "description": (
                    "Run at least one CareerPilot mock interview per week in this "
                    "milestone — mix technical and behavioral sets, and review the "
                    "evaluation feedback after every run."
                ),
                "category": "PRACTICE",
                "priority": "HIGH",
                "effort_hours": 8,
                "resources": [],
            }
        )

        # --- roll tasks into milestones ---------------------------------------
        task_by_id = {t["id"]: t for t in tasks}
        for milestone in milestones:
            linked = [t for t in tasks if t["milestone_id"] == milestone["id"]]
            milestone["task_ids"] = [t["id"] for t in linked]
            milestone["effort_hours"] = sum(t["effort_hours"] for t in linked)
        del task_by_id

        current_label = _level_label(current_level) or (current_role or None)
        target_label = _level_label(target_level) or (f"{target_role}" if not target_level else target_role)
        gap_clause = (
            f", closing {len(gaps)} prioritized skill gap{'s' if len(gaps) != 1 else ''}"
            f" (starting with {gaps[0]})"
            if gaps
            else ", reinforcing your existing strengths"
        )
        trajectory = (
            f"from {current_label} to {target_label}"
            if current_label
            else f"toward {target_label}"
        )
        summary = (
            f"A {timeline_months}-month plan {trajectory}"
            f" across {phase_count} milestones{gap_clause}. "
            f"Skills are sequenced earliest-first, one substantial portfolio project "
            f"proves depth ({_EFFORT['PROJECT']}h), and the final milestone locks in "
            "interview readiness with weekly mock practice and refreshed positioning."
        )

        return {
            "summary": summary,
            "engine": ENGINE_ID,
            "milestones": milestones,
            "tasks": tasks,
        }

    def _phase_goal(self, index: int, phase_count: int, target_role: str, target_level: str | None) -> str:
        label = _level_label(target_level) or target_role
        goals = {
            0: f"Exit with the first {2 if phase_count > 2 else 3} priority gaps demonstrably closed — you can explain and apply each one.",
            1: f"Exit with a deployed portfolio project and the remaining gaps at working depth.",
            2: f"Exit with polished positioning and consistent {label}-level interview performance in practice runs.",
            3: f"Exit interview-ready: consistent mock scores at {label} level and a live referral network.",
        }
        return goals.get(index, goals[phase_count - 1])

    def _llm_plan(self, payload: dict) -> dict | None:
        """Optional LLM planning seam.

        Returns ``None`` unless an OpenAI-compatible key is configured AND the
        LLM planning pipeline has landed. The deterministic plan is always the
        baseline, so callers must treat ``None`` as "use the heuristic output".
        """
        from app.core.config import settings

        if settings.fallback_mode:
            return None
        # LLM-assisted planning lands with a later phase; the deterministic
        # output is returned unchanged and honestly labelled.
        return None
