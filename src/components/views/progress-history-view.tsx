"use client";

import { ModulePlaceholder } from "@/components/shared/module-placeholder";

const FEATURES = [
  "Interview score trends over time",
  "Resume ATS score evolution",
  "Learning task completion tracking",
  "Metric snapshots powering analytics charts",
];

export function ProgressHistoryView() {
  return <ModulePlaceholder viewId="progress-history" features={FEATURES} />;
}
