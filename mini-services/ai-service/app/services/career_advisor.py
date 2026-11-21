"""Career roadmap advisor service stub (registered seam, ships in Phase 7)."""


class CareerAdvisorService:
    """Builds personalized career roadmaps toward a target role.

    Purpose: milestone planning across a time horizon, task breakdown with
    effort estimates, and skill-gap closure sequencing.

    Planned model stack: OpenAI API for plan generation grounded in the
    skill taxonomy; sentence-transformers for gap-to-resource matching;
    local scheduling constraints for milestone spacing.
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
        raise NotImplementedError("Ships in Phase 7")
