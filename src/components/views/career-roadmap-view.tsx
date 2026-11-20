"use client";

import { ModulePlaceholder } from "@/components/shared/module-placeholder";

const FEATURES = [
  "Milestone roadmap generated from your target role",
  "Learning tasks with priority and status",
  "Curated courses, articles and practice resources",
  "Timeline matched to your availability",
];

export function CareerRoadmapView() {
  return <ModulePlaceholder viewId="career-roadmap" features={FEATURES} />;
}
