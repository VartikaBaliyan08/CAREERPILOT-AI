// ============================================================================
// CareerPilot AI — View Registry & Hash Navigation
// ============================================================================
// Single source of truth for the 13 application views. The frontend is a
// single-route SPA (the platform exposes only "/"), so navigation happens
// through in-app view switching synced with the URL hash (#/dashboard).
// ============================================================================

import type { NavGroup, ViewId, ViewMeta } from "@/lib/types";

export const VIEW_META: Record<ViewId, ViewMeta> = {
  login: {
    id: "login",
    label: "Sign in to CareerPilot",
    shortLabel: "Login",
    description: "Authenticate with your CareerPilot account.",
    phase: "Phase 2",
    status: "ACTIVE",
    icon: "LogIn",
    chrome: "auth",
    group: null,
    nav: false,
  },
  register: {
    id: "register",
    label: "Create your account",
    shortLabel: "Register",
    description: "Join CareerPilot and start your interview journey.",
    phase: "Phase 2",
    status: "ACTIVE",
    icon: "UserPlus",
    chrome: "auth",
    group: null,
    nav: false,
  },
  onboarding: {
    id: "onboarding",
    label: "Tell us about your goals",
    shortLabel: "Onboarding",
    description: "Set your target role, experience level and preferences.",
    phase: "Phase 2",
    status: "ACTIVE",
    icon: "Compass",
    chrome: "onboarding",
    group: null,
    nav: false,
  },
  dashboard: {
    id: "dashboard",
    label: "Dashboard",
    shortLabel: "Dashboard",
    description: "System status, module roadmap and quick access.",
    phase: "Phase 1",
    status: "ACTIVE",
    icon: "LayoutDashboard",
    chrome: "app",
    group: "Overview",
    nav: true,
  },
  "progress-history": {
    id: "progress-history",
    label: "Progress History",
    shortLabel: "Progress",
    description: "Performance dashboard — score trends, module stats and milestones.",
    phase: "Phase 7",
    status: "ACTIVE",
    icon: "History",
    chrome: "app",
    group: "Overview",
    nav: true,
  },
  "resume-analyzer": {
    id: "resume-analyzer",
    label: "Resume Analyzer",
    shortLabel: "Analyzer",
    description: "Upload, parse and extract skills from your resume.",
    phase: "Phase 3",
    status: "ACTIVE",
    icon: "FileSearch",
    chrome: "app",
    group: "Resume Intelligence",
    nav: true,
  },
  "job-matching": {
    id: "job-matching",
    label: "Job Matching",
    shortLabel: "Matching",
    description: "Semantic match between your resume and job descriptions.",
    phase: "Phase 3",
    status: "ACTIVE",
    icon: "Target",
    chrome: "app",
    group: "Resume Intelligence",
    nav: true,
  },
  "question-generator": {
    id: "question-generator",
    label: "Question Generator",
    shortLabel: "Questions",
    description: "Generate personalized interview questions for a target role.",
    phase: "Phase 4",
    status: "ACTIVE",
    icon: "ListChecks",
    chrome: "app",
    group: "Interview Studio",
    nav: true,
  },
  "interview-setup": {
    id: "interview-setup",
    label: "Interview Setup",
    shortLabel: "Setup",
    description: "Configure mode, difficulty and length of a mock interview.",
    phase: "Phase 5",
    status: "ACTIVE",
    icon: "SlidersHorizontal",
    chrome: "app",
    group: "Interview Studio",
    nav: true,
  },
  "interview-room": {
    id: "interview-room",
    label: "Interview Room",
    shortLabel: "Room",
    description: "Live AI mock interview in text or voice mode.",
    phase: "Phase 5",
    status: "ACTIVE",
    icon: "MessagesSquare",
    chrome: "app",
    group: "Interview Studio",
    nav: true,
  },
  "performance-report": {
    id: "performance-report",
    label: "Evaluation Lab",
    shortLabel: "Evaluations",
    description: "Score any answer against its rubric — strengths, gaps and progress.",
    phase: "Phase 6",
    status: "ACTIVE",
    icon: "BarChart3",
    chrome: "app",
    group: "Insights",
    nav: true,
  },
  "speech-analytics": {
    id: "speech-analytics",
    label: "Speech Analytics",
    shortLabel: "Speech",
    description: "Pace, filler words, pauses and communication clarity.",
    phase: "Phase 6",
    status: "ACTIVE",
    icon: "AudioLines",
    chrome: "app",
    group: "Insights",
    nav: true,
  },
  "career-roadmap": {
    id: "career-roadmap",
    label: "Career Roadmap",
    shortLabel: "Roadmap",
    description: "AI-generated milestones, learning tasks and resources.",
    phase: "Phase 7",
    status: "ACTIVE",
    icon: "Route",
    chrome: "app",
    group: "Growth",
    nav: true,
  },
};

export const NAV_GROUPS: NavGroup[] = [
  "Overview",
  "Resume Intelligence",
  "Interview Studio",
  "Insights",
  "Growth",
];

/** Views listed in the sidebar, ordered by group. */
export function getNavViews(): ViewMeta[] {
  return NAV_GROUPS.flatMap((group) =>
    Object.values(VIEW_META).filter((v) => v.nav && v.group === group)
  );
}

export function viewIdFromHash(hash: string | null): ViewId | null {
  if (!hash) return null;
  const raw = hash.replace(/^#\/?/, "").split("?")[0];
  const candidates = Object.keys(VIEW_META) as ViewId[];
  const match = candidates.find((id) => id === raw);
  return match ?? null;
}

export function hashForView(id: ViewId): string {
  return `#/${id}`;
}
