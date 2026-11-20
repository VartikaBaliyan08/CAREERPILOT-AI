"use client";

import { ModulePlaceholder } from "@/components/shared/module-placeholder";

const FEATURES = [
  "Text or voice interview mode",
  "Difficulty and question count controls",
  "Focus skill selection from your profile",
  "Session summary before entering the room",
];

export function InterviewSetupView() {
  return <ModulePlaceholder viewId="interview-setup" features={FEATURES} />;
}
