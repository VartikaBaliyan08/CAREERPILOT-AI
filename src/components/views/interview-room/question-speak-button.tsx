"use client";

// ============================================================================
// CareerPilot AI — QuestionSpeakButton (Phase 6: Voice Interview)
// ============================================================================
// Read-aloud control rendered on each question bubble in voice sessions.
// Uses the shared useQuestionSpeaker pipeline (backend TTS with a labeled
// browser-reader fallback). Only one question plays at a time.
// ============================================================================

import { AudioLines, Loader2, Square, Volume2 } from "lucide-react";
import type { QuestionSpeakerApi } from "@/hooks/use-question-speaker";
import { cn } from "@/lib/utils";

export function QuestionSpeakButton({
  text,
  speaker,
  className,
}: {
  text: string;
  speaker: QuestionSpeakerApi;
  className?: string;
}) {
  const isLoading = speaker.loadingText === text;
  const isSpeaking = speaker.speakingText === text;

  return (
    <button
      type="button"
      onClick={() => {
        if (isSpeaking) {
          speaker.stop();
        } else {
          void speaker.speak(text);
        }
      }}
      disabled={isLoading || (speaker.loadingText !== null && !isLoading)}
      aria-label={
        isSpeaking ? "Stop reading the question aloud" : "Read the question aloud"
      }
      aria-pressed={isSpeaking}
      className={cn(
        "inline-flex min-h-[28px] items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
        isSpeaking
          ? "border-rose-400/30 bg-rose-400/10 text-rose-300 hover:bg-rose-400/20"
          : "border-violet-400/25 bg-violet-500/10 text-violet-300 hover:bg-violet-500/20",
        className
      )}
    >
      {isLoading ? (
        <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
      ) : isSpeaking ? (
        <Square aria-hidden="true" className="size-3" />
      ) : (
        <Volume2 aria-hidden="true" className="size-3.5" />
      )}
      {isLoading ? "Loading voice…" : isSpeaking ? "Stop" : "Listen"}
    </button>
  );
}
