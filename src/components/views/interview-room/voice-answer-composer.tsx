"use client";

// ============================================================================
// CareerPilot AI — VoiceAnswerComposer (Phase 6: Voice Interview)
// ============================================================================
// The answer composer for voice sessions. Replaces the text editor with the
// WebRTC capture loop:
//
//   mic gate → live waveform recorder → stop → ASR transcription
//            → review & correct the transcript → submit to the room flow
//
// Everything degrades honestly: mic refused → clear guidance + type instead;
// ASR unavailable (501/502) → keep the recording, allow manual transcription;
// submission failure → the draft (text + audio) is preserved for a retry.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  AudioLines,
  Keyboard,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Square,
  Trash2,
} from "lucide-react";
import { ApiClientError, apiRequest } from "@/lib/http";
import { ANSWER_LIMITS } from "@/lib/services/interviews";
import { useVoiceRecorder, type VoiceRecording } from "@/hooks/use-voice-recorder";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

// ---------------------------------------------------------------------------
// Waveform canvas (Web Audio level metering → animated bars)
// ---------------------------------------------------------------------------

const BAR_COUNT = 40;

function WaveformCanvas({
  levelsRef,
  active,
  className,
}: {
  levelsRef: { current: number[] };
  active: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) {
        rafRef.current = requestAnimationFrame(draw);
        return;
      }
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const barWidth = Math.max(2, width / BAR_COUNT - 3);
      const gap = (width - BAR_COUNT * barWidth) / Math.max(1, BAR_COUNT - 1);
      const levels = activeRef.current ? levelsRef.current : [];

      for (let i = 0; i < BAR_COUNT; i += 1) {
        const level =
          levels.length > 0
            ? levels[Math.min(levels.length - 1, Math.floor((i / BAR_COUNT) * levels.length))]
            : 0.02;
        const barHeight = Math.max(2, level * (height - 6));
        const x = i * (barWidth + gap);
        const y = (height - barHeight) / 2;

        const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
        gradient.addColorStop(0, "rgba(167, 139, 250, 0.95)");
        gradient.addColorStop(1, "rgba(59, 130, 246, 0.75)");
        ctx.fillStyle = level > 0.08 ? gradient : "rgba(148, 163, 184, 0.25)";
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, barWidth / 2);
        ctx.fill();
      }
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [levelsRef]);

  return <canvas ref={canvasRef} aria-hidden="true" className={cn("h-16 w-full", className)} />;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function extensionForMime(mimeType: string): string {
  const base = mimeType.split(";")[0].toLowerCase();
  if (base.includes("mp4")) return "m4a";
  if (base.includes("mpeg") || base.includes("mp3")) return "mp3";
  if (base.includes("wav")) return "wav";
  if (base.includes("ogg")) return "ogg";
  return "webm";
}

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

interface TranscriptionResponse {
  transcript: string;
  engine: string;
  mimeType: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export interface VoiceAnswerComposerProps {
  /** Locked while the parent is submitting the previous answer. */
  disabled?: boolean;
  /**
   * Submits the reviewed transcript. Resolves `true` on success — the
   * composer clears its draft then; `false` keeps the draft for retry.
   * `getRecording` hands the raw capture to the parent for storage upload.
   */
  onSubmit: (
    transcript: string,
    durationSec: number,
    getRecording: () => VoiceRecording | null
  ) => Promise<boolean>;
}

type Phase = "gate" | "ready" | "review";

export function VoiceAnswerComposer({ disabled = false, onSubmit }: VoiceAnswerComposerProps) {
  const { toast } = useToast();
  const recorder = useVoiceRecorder({
    maxDurationSec: 300,
    onAutoStop: () => {
      toast({
        title: "Maximum recording length reached",
        description: "The first five minutes were captured — review and submit.",
      });
    },
  });

  const [mode, setMode] = useState<"voice" | "text">("voice");
  const [phase, setPhase] = useState<Phase>("gate");
  const [transcript, setTranscript] = useState("");
  const [recording, setRecording] = useState<VoiceRecording | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const playbackRef = useRef<string | null>(null);
  const setPlaybackSafe = useCallback(
    (url: string | null) => {
      if (playbackRef.current) URL.revokeObjectURL(playbackRef.current);
      playbackRef.current = url;
      setPlaybackUrl(url);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (playbackRef.current) URL.revokeObjectURL(playbackRef.current);
    };
  }, []);

  // Sync phase from the recorder when the mic resolves.
  useEffect(() => {
    if (mode !== "voice") return;
    if (recorder.status === "ready" && phase === "gate") setPhase("ready");
  }, [mode, phase, recorder.status]);

  // ------------------------------------------------------------------ actions

  const enableMic = useCallback(async () => {
    setNotice(null);
    const granted = await recorder.requestMic();
    if (granted) setPhase("ready");
  }, [recorder]);

  const startRecording = useCallback(async () => {
    setSubmitError(null);
    setNotice(null);
    setRecording(null);
    setTranscript("");
    setPlaybackSafe(null);
    await recorder.start();
  }, [recorder, setPlaybackSafe]);

  const stopRecording = useCallback(async () => {
    const captured = await recorder.stop();
    if (!captured) {
      setNotice("The recording came back empty — try again a little closer to the microphone.");
      setPhase("ready");
      return;
    }
    setRecording(captured);
    setPlaybackSafe(URL.createObjectURL(captured.blob));
    setPhase("review");

    // Auto-transcribe the capture.
    setTranscribing(true);
    try {
      const form = new FormData();
      form.append("audio", captured.blob, `answer.${extensionForMime(captured.mimeType)}`);
      const data = await apiRequest<TranscriptionResponse>({
        url: "/api/voice/transcribe",
        method: "POST",
        data: form,
        timeout: 45000,
      });
      setTranscript(data.transcript);
      setNotice(null);
    } catch (err) {
      const fallback =
        "Transcription is unavailable right now — play the recording back and type what you said, or re-record.";
      setTranscript("");
      setNotice(
        err instanceof ApiClientError && err.status === 422
          ? "No speech was detected — check your microphone and try again, or type the answer."
          : fallback
      );
    } finally {
      setTranscribing(false);
    }
  }, [recorder, setPlaybackSafe]);

  const discardRecording = useCallback(() => {
    recorder.cancel();
    setRecording(null);
    setTranscript("");
    setNotice(null);
    setSubmitError(null);
    setPlaybackSafe(null);
    setPhase("ready");
  }, [recorder, setPlaybackSafe]);

  const resetAfterSubmit = useCallback(() => {
    setRecording(null);
    setTranscript("");
    setNotice(null);
    setSubmitError(null);
    setPlaybackSafe(null);
    setPhase("ready");
  }, [setPlaybackSafe]);

  const handleSubmit = useCallback(async () => {
    const trimmed = transcript.trim();
    setSubmitError(null);
    if (trimmed.length < ANSWER_LIMITS.MIN_LENGTH) return;
    const success = await onSubmit(trimmed, recording?.durationSec ?? 0, () => recording);
    if (success) resetAfterSubmit();
  }, [onSubmit, recording, resetAfterSubmit, transcript]);

  const switchToText = useCallback(() => {
    recorder.reset();
    setRecording(null);
    setNotice(null);
    setSubmitError(null);
    setMode("text");
  }, [recorder]);

  const switchToVoice = useCallback(() => {
    setMode("voice");
    setPhase(recorder.status === "ready" ? "ready" : "gate");
  }, [recorder.status]);

  // ------------------------------------------------------------------ render

  const isRecording = recorder.isRecording;
  const micBlocked = recorder.status === "denied" || recorder.status === "unavailable";

  // ----- text fallback mode -----
  if (mode === "text") {
    const canSubmit = transcript.trim().length >= ANSWER_LIMITS.MIN_LENGTH && !disabled;
    return (
      <div className="rounded-xl border border-blue-400/20 bg-blue-500/[0.05] p-4">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="voice-text-answer" className="text-xs font-medium text-slate-300">
            Your answer (typed)
          </Label>
          <Button
            variant="ghost"
            size="sm"
            className="min-h-[32px] px-2 text-[11px] text-slate-400 hover:text-slate-200"
            onClick={switchToVoice}
            disabled={disabled}
          >
            <Mic aria-hidden="true" className="size-3.5" />
            Use microphone
          </Button>
        </div>
        <Textarea
          id="voice-text-answer"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Answer as you would in the real room — context, actions, results."
          className="mt-2 min-h-[120px] resize-y border-white/10 bg-white/[0.04] text-sm leading-relaxed text-slate-100 placeholder:text-slate-600"
          maxLength={ANSWER_LIMITS.MAX_LENGTH}
          disabled={disabled}
        />
        <div className="mt-3 flex items-center justify-between gap-3">
          <span
            className={cn(
              "text-[11px] tabular-nums",
              transcript.trim().length >= ANSWER_LIMITS.MIN_LENGTH
                ? "text-slate-500"
                : "text-amber-300"
            )}
          >
            {transcript.trim().length}/{ANSWER_LIMITS.MAX_LENGTH} · min {ANSWER_LIMITS.MIN_LENGTH}
          </span>
          <Button
            className="min-h-[44px] bg-blue-600 text-white shadow-lg shadow-blue-600/20 hover:bg-blue-500"
            onClick={() => void handleSubmit()}
            disabled={!canSubmit}
          >
            <Send aria-hidden="true" className="size-4" />
            Submit answer
          </Button>
        </div>
        {submitError ? (
          <Alert variant="destructive" className="mt-3 border-rose-400/25 bg-rose-400/10">
            <AlertTriangle aria-hidden="true" className="size-4 text-rose-300" />
            <AlertDescription className="text-xs text-rose-200">{submitError}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    );
  }

  // ----- gate: mic permission -----
  if (phase === "gate") {
    return (
      <div className="rounded-xl border border-violet-400/20 bg-violet-500/[0.06] p-5">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-full border border-violet-400/30 bg-violet-500/15">
            <Mic aria-hidden="true" className="size-5 text-violet-300" />
          </span>
          <div>
            <p className="text-sm font-medium text-slate-100">Answer with your voice</p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-400">
              Speak your answer naturally — we transcribe it, score it against the rubric and
              analyze your delivery. Nothing is shared outside your account.
            </p>
          </div>
          {recorder.error ? (
            <Alert
              variant="destructive"
              className="w-full max-w-md border-rose-400/25 bg-rose-400/10 text-left"
            >
              <AlertTriangle aria-hidden="true" className="size-4 text-rose-300" />
              <AlertTitle className="text-sm text-rose-200">
                {recorder.status === "denied" ? "Microphone blocked" : "Microphone unavailable"}
              </AlertTitle>
              <AlertDescription className="text-xs text-rose-200/80">
                {recorder.error}
              </AlertDescription>
            </Alert>
          ) : null}
          {micBlocked ? (
            <Button
              variant="outline"
              className="min-h-[44px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
              onClick={switchToText}
              disabled={disabled}
            >
              <Keyboard aria-hidden="true" className="size-4" />
              Type your answer instead
            </Button>
          ) : (
            <Button
              className="min-h-[44px] bg-violet-600 text-white shadow-lg shadow-violet-600/25 hover:bg-violet-500"
              onClick={() => void enableMic()}
              disabled={disabled || recorder.status === "requesting"}
            >
              {recorder.status === "requesting" ? (
                <>
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                  Waiting for permission…
                </>
              ) : (
                <>
                  <Mic aria-hidden="true" className="size-4" />
                  Enable microphone
                </>
              )}
            </Button>
          )}
          <button
            type="button"
            className="text-[11px] text-slate-500 underline-offset-2 transition-colors hover:text-slate-300 hover:underline"
            onClick={switchToText}
            disabled={disabled}
          >
            or type your answer instead
          </button>
        </div>
      </div>
    );
  }

  // ----- recording: live capture -----
  if (isRecording) {
    return (
      <div className="rounded-xl border border-rose-400/30 bg-rose-500/[0.06] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-rose-200">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-rose-400 opacity-60" />
              <span className="relative inline-flex size-2.5 rounded-full bg-rose-400" />
            </span>
            Recording your answer
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs tabular-nums text-slate-300">
            <AudioLines aria-hidden="true" className="size-3.5 text-violet-300" />
            {formatClock(recorder.durationSec)} / {formatClock(300)}
          </span>
        </div>
        <WaveformCanvas levelsRef={recorder.levelsRef} active className="mt-3" />
        <div className="mt-3 flex items-center justify-between gap-3">
          <Button
            variant="outline"
            size="sm"
            className="min-h-[40px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
            onClick={discardRecording}
          >
            <Trash2 aria-hidden="true" className="size-4" />
            Discard
          </Button>
          <Button
            className="min-h-[44px] bg-rose-600 text-white shadow-lg shadow-rose-600/25 hover:bg-rose-500"
            onClick={() => void stopRecording()}
          >
            <Square aria-hidden="true" className="size-4" />
            Stop &amp; review
          </Button>
        </div>
        <p className="mt-3 text-center text-[11px] text-slate-500">
          Answer in your own words — context, actions, results. Recording stops automatically at 5
          minutes.
        </p>
      </div>
    );
  }

  // ----- review: playback + transcript + submit -----
  const trimmedLength = transcript.trim().length;
  const canSubmit = trimmedLength >= ANSWER_LIMITS.MIN_LENGTH && !disabled && !transcribing;

  return (
    <div className="rounded-xl border border-blue-400/20 bg-blue-500/[0.05] p-4">
      {recording ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.03] p-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Your recording · {formatClock(recording.durationSec)}
            </p>
            {playbackUrl ? (
              <audio
                controls
                preload="metadata"
                src={playbackUrl}
                className="mt-2 h-9 w-full max-w-sm"
                aria-label="Play back your recorded answer"
              />
            ) : null}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
            onClick={() => void startRecording()}
            disabled={disabled || transcribing || isRecording}
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            Re-record
          </Button>
        </div>
      ) : null}

      {transcribing ? (
        <div className="mt-3 flex items-center gap-3 rounded-lg border border-violet-400/25 bg-violet-500/[0.08] p-3">
          <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin text-violet-300" />
          <p className="text-xs text-violet-200">Transcribing your answer…</p>
        </div>
      ) : null}

      {notice ? (
        <Alert className="mt-3 border-amber-400/25 bg-amber-400/[0.07]">
          <AlertTriangle aria-hidden="true" className="size-4 text-amber-300" />
          <AlertDescription className="text-xs text-amber-200/90">{notice}</AlertDescription>
        </Alert>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2">
        <Label htmlFor="voice-transcript" className="text-xs font-medium text-slate-300">
          What we heard — fix anything before submitting
        </Label>
        <span
          className={cn(
            "text-[11px] tabular-nums",
            trimmedLength >= ANSWER_LIMITS.MIN_LENGTH ? "text-slate-500" : "text-amber-300"
          )}
        >
          {trimmedLength}/{ANSWER_LIMITS.MAX_LENGTH} · min {ANSWER_LIMITS.MIN_LENGTH}
        </span>
      </div>
      <Textarea
        id="voice-transcript"
        value={transcript}
        onChange={(e) => setTranscript(e.target.value)}
        placeholder="Your transcribed answer appears here — correct any misheard words, then submit."
        className="mt-2 min-h-[120px] resize-y border-white/10 bg-white/[0.04] text-sm leading-relaxed text-slate-100 placeholder:text-slate-600"
        maxLength={ANSWER_LIMITS.MAX_LENGTH}
        disabled={disabled || transcribing}
        aria-describedby="voice-transcript-hint"
      />
      <p id="voice-transcript-hint" className="sr-only">
        Edit the transcription of your spoken answer before submitting.
      </p>

      {submitError ? (
        <Alert variant="destructive" className="mt-3 border-rose-400/25 bg-rose-400/10">
          <AlertTriangle aria-hidden="true" className="size-4 text-rose-300" />
          <AlertDescription className="text-xs text-rose-200">{submitError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-3">
        <Button
          variant="ghost"
          size="sm"
          className="min-h-[36px] px-2 text-[11px] text-slate-400 hover:text-slate-200"
          onClick={switchToText}
          disabled={disabled}
        >
          <Keyboard aria-hidden="true" className="size-3.5" />
          Type instead
        </Button>
        <Button
          className="min-h-[44px] bg-blue-600 text-white shadow-lg shadow-blue-600/20 hover:bg-blue-500"
          onClick={() => void handleSubmit()}
          disabled={!canSubmit}
        >
          <Send aria-hidden="true" className="size-4" />
          Submit answer
        </Button>
      </div>
    </div>
  );
}
