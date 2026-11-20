"use client";

import { ModulePlaceholder } from "@/components/shared/module-placeholder";

const FEATURES = [
  "Words-per-minute pacing analysis",
  "Filler-word breakdown (um, like, you know)",
  "Pause frequency and longest pause tracking",
  "Clarity, confidence and vocabulary richness scores",
];

export function SpeechAnalyticsView() {
  return <ModulePlaceholder viewId="speech-analytics" features={FEATURES} />;
}
