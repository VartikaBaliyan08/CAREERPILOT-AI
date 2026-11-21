"use client";

// ============================================================================
// CareerPilot AI — useQuestionSpeaker (Phase 6: Voice Interview)
// ============================================================================
// Reads interview questions aloud. Primary path: the backend TTS endpoint
// (interviewer voice, server-side LRU cache). Fallback path: the browser's
// SpeechSynthesis reader, used when the endpoint returns 501/502 — surfaced
// via `usingFallback` so the UI can label the degraded voice honestly.
//
// A module-level audio element guarantees at most one playing voice, even
// with several speak buttons mounted.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError, apiRequest } from "@/lib/http";

export interface SpeakResultInfo {
  /** True when the browser reader was used because TTS was unavailable. */
  fallback: boolean;
}

interface SpeakResponse {
  audioBase64: string;
  mimeType: string;
  voice: string;
  cached: boolean;
  engine: string;
}

let sharedAudio: HTMLAudioElement | null = null;
let sharedObjectUrl: string | null = null;

function releaseSharedAudio() {
  if (sharedAudio) {
    sharedAudio.pause();
    sharedAudio.src = "";
    sharedAudio = null;
  }
  if (sharedObjectUrl) {
    URL.revokeObjectURL(sharedObjectUrl);
    sharedObjectUrl = null;
  }
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

function speakWithBrowserReader(text: string, onEnd: () => void): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 1;
    utterance.onend = onEnd;
    utterance.onerror = onEnd;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export interface QuestionSpeakerApi {
  /** Question text currently loading audio. */
  loadingText: string | null;
  /** Question text currently playing. */
  speakingText: string | null;
  /** True once playback has degraded to the browser reader. */
  usingFallback: boolean;
  speak: (text: string) => Promise<SpeakResultInfo | null>;
  stop: () => void;
}

export function useQuestionSpeaker(): QuestionSpeakerApi {
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [speakingText, setSpeakingText] = useState<string | null>(null);
  const [usingFallback, setUsingFallback] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Leaving the room stops the interviewer mid-sentence.
      releaseSharedAudio();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stop = useCallback(() => {
    releaseSharedAudio();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (mountedRef.current) {
      setSpeakingText(null);
      setLoadingText(null);
    }
  }, []);

  const speak = useCallback(
    async (text: string): Promise<SpeakResultInfo | null> => {
      releaseSharedAudio();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      if (!mountedRef.current) return null;

      setLoadingText(text);
      setSpeakingText(null);
      try {
        const result = await apiRequest<SpeakResponse>({
          url: "/api/voice/speak",
          method: "POST",
          data: { text },
          timeout: 30000,
        });
        if (!mountedRef.current) return null;

        const blob = base64ToBlob(result.audioBase64, result.mimeType || "audio/wav");
        sharedObjectUrl = URL.createObjectURL(blob);
        const audio = new Audio(sharedObjectUrl);
        sharedAudio = audio;

        const clearState = () => {
          if (mountedRef.current) setSpeakingText((current) => (current === text ? null : current));
        };
        audio.onended = clearState;
        audio.onerror = clearState;
        audio.onpause = clearState;

        setLoadingText(null);
        setSpeakingText(text);
        setUsingFallback(false);
        await audio.play();
        return { fallback: false };
      } catch (err) {
        if (!mountedRef.current) return null;
        setLoadingText(null);
        // Structured degradation: TTS unavailable (501/502/network) → the
        // browser's built-in reader keeps the room usable.
        const canFallback =
          err instanceof ApiClientError
            ? err.status === 501 || err.status === 502 || err.status === 0
            : true;
        if (canFallback && speakWithBrowserReader(text, () => {
          if (mountedRef.current) setSpeakingText((current) => (current === text ? null : current));
        })) {
          setSpeakingText(text);
          setUsingFallback(true);
          return { fallback: true };
        }
        return null;
      }
    },
    []
  );

  return { loadingText, speakingText, usingFallback, speak, stop };
}
