// ============================================================================
// CareerPilot AI — Core Module Registry
// ============================================================================
// Describes the six product modules, their delivery phase and the views they
// power. This is real configuration consumed by the Dashboard module grid —
// not mock data.
// ============================================================================

import type { ViewId } from "@/lib/types";

export type ModuleStatus = "LIVE" | "PARTIAL" | "SCAFFOLDED" | "PLANNED";
export type ModuleAccent = "violet" | "blue" | "cyan" | "fuchsia";

export interface ModuleMeta {
  id: string;
  index: number;
  name: string;
  tagline: string;
  description: string;
  features: string[];
  phase: string;
  status: ModuleStatus;
  views: ViewId[];
  accent: ModuleAccent;
}

export const CORE_MODULES: ModuleMeta[] = [
  {
    id: "resume-intelligence",
    index: 1,
    name: "AI Resume Intelligence",
    tagline: "Upload, parse, extract",
    description:
      "Document text extraction (pdf.js + mammoth), structured resume parsing and taxonomy-aligned NLP skill extraction via the AI service, persisted into the candidate skill graph.",
    features: [
      "PDF/DOCX/TXT upload with drag-and-drop or pasted text",
      "Structured parsing: contact, experience, education, projects, certifications",
      "Total-experience estimation with date-range reasoning",
      "Automated skill tagging with confidence scores",
    ],
    phase: "Phase 3",
    status: "LIVE",
    views: ["resume-analyzer"],
    accent: "violet",
  },
  {
    id: "job-matching",
    index: 2,
    name: "Semantic Job Matching",
    tagline: "Right role, right fit",
    description:
      "Lexical semantic matching between parsed resumes and saved job posts — keyword coverage, TF-IDF text similarity, skill gap breakdown and prioritized improvement suggestions.",
    features: [
      "Job post saving with demand-side skill extraction",
      "Match score with keyword/semantic sub-scores",
      "Matched vs. missing skill gap",
      "Prioritized improvement suggestions",
    ],
    phase: "Phase 3",
    status: "LIVE",
    views: ["job-matching"],
    accent: "blue",
  },
  {
    id: "question-generator",
    index: 3,
    name: "Interview Question Generator",
    tagline: "Questions tuned to you",
    description:
      "Personalized question sets generated from your resume skills, target role, seniority and difficulty preferences — every question carries a scoring rubric.",
    features: [
      "Role-aware question sets from resume and job context",
      "Category mix: technical, behavioral, system design, situational, HR",
      "Difficulty calibration per seniority",
      "Scoring rubric attached to every question",
    ],
    phase: "Phase 4",
    status: "LIVE",
    views: ["question-generator"],
    accent: "violet",
  },
  {
    id: "mock-interviewer",
    index: 4,
    name: "AI Mock Interviewer",
    tagline: "Practice like it's real",
    description:
      "Adaptive interviewing in text and voice modes with real-time conversation over WebSocket.",
    features: [
      "Text and voice interview modes",
      "Adaptive follow-up questions",
      "Real-time WebSocket session",
      "Voice pipeline with transcription",
    ],
    phase: "Phase 5",
    status: "PLANNED",
    views: ["interview-room"],
    accent: "blue",
  },
  {
    id: "evaluation-analytics",
    index: 5,
    name: "Evaluation & Speech Analytics",
    tagline: "Feedback you can act on",
    description:
      "Structured answer evaluation (content, clarity, relevance) plus speech and communication analytics.",
    features: [
      "Multi-dimension answer scoring",
      "Strengths and improvement points",
      "Pace, filler words, pause analysis",
      "Clarity and confidence metrics",
    ],
    phase: "Phase 6",
    status: "PLANNED",
    views: ["performance-report", "speech-analytics"],
    accent: "cyan",
  },
  {
    id: "career-coach",
    index: 6,
    name: "Personalized Career Coach",
    tagline: "A path to your next role",
    description:
      "AI-generated career roadmaps with learning tasks, curated resources and long-term progress tracking.",
    features: [
      "Milestone-based roadmap",
      "Learning tasks with priorities",
      "Curated learning resources",
      "Progress history and trends",
    ],
    phase: "Phase 7",
    status: "PLANNED",
    views: ["career-roadmap", "progress-history"],
    accent: "fuchsia",
  },
];

export const FOUNDATION_PHASE = "Phase 1 — Foundation (delivered)";

/** Delivery phase currently being implemented (drives UI chips). */
export const CURRENT_PHASE = "Phase 4";
export const CURRENT_PHASE_LABEL = "Phase 4 — Question Generation (live)";
