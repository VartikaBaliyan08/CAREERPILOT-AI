"use client";

import { ModulePlaceholder } from "@/components/shared/module-placeholder";

const FEATURES = [
  "Role-aware question sets from resume and job context",
  "Technical, behavioral, system-design and HR mix",
  "Difficulty calibration per seniority",
  "Scoring rubric attached to every question",
];

export function QuestionGeneratorView() {
  return <ModulePlaceholder viewId="question-generator" features={FEATURES} />;
}
