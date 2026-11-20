"use client";

import { ModulePlaceholder } from "@/components/shared/module-placeholder";

const FEATURES = [
  "Sentence-Transformer semantic similarity scoring",
  "Matched vs. missing skill gap breakdown",
  "Keyword and semantic sub-scores",
  "Prioritized resume improvement suggestions",
];

export function JobMatchingView() {
  return <ModulePlaceholder viewId="job-matching" features={FEATURES} />;
}
