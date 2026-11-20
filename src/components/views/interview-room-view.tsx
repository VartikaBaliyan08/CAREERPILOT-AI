"use client";

import { ModulePlaceholder } from "@/components/shared/module-placeholder";

const FEATURES = [
  "Adaptive AI interviewer with follow-up questions",
  "Voice mode with live transcription",
  "Real-time session over WebSocket",
  "Per-answer timing and submission flow",
];

export function InterviewRoomView() {
  return <ModulePlaceholder viewId="interview-room" features={FEATURES} />;
}
