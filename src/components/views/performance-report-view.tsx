"use client";

import { ModulePlaceholder } from "@/components/shared/module-placeholder";

const FEATURES = [
  "Per-answer scores: content, clarity, relevance, structure",
  "Strengths and concrete improvement points",
  "Model-suggested stronger answers",
  "Progress trend across interviews",
];

export function PerformanceReportView() {
  return <ModulePlaceholder viewId="performance-report" features={FEATURES} />;
}
