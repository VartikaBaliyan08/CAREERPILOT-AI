"use client";

// ============================================================================
// CareerPilot AI — useVoiceRecorder (Phase 6: Voice Interview)
// ============================================================================
// WebRTC microphone capture for the voice interview room:
//
//   getUserMedia → AudioContext/AnalyserNode (live level metering)
//                → MediaRecorder (webm/opus or platform default)
//
// The hook owns the full capture state machine (permission gate, recording,
// auto-stop) and exposes a rolling level buffer the UI draws as a waveform.
// Recordings are returned as Blobs; nothing touches the network here.
// ============================================================================

import { useEffect, useRef, useState } from "react";

export type RecorderStatus =
  | "idle" // before any permission request
  | "requesting" // permission prompt open
  | "ready" // stream granted, not recording
  | "recording" // capturing
  | "denied" // permission refused
  | "unavailable"; // no mic / no MediaRecorder support

export interface VoiceRecording {
  blob: Blob;
  mimeType: string;
  durationSec: number;
}

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "",
] as const;

/** Length of the rolling waveform buffer (samples at ~60fps ≈ 1s window). */
const LEVEL_WINDOW = 64;

export interface UseVoiceRecorderOptions {
  /** Auto-stop guard — mirrors the server's MAX_RECORDING_SEC. */
  maxDurationSec?: number;
  onAutoStop?: () => void;
}

export interface VoiceRecorderApi {
  status: RecorderStatus;
  isRecording: boolean;
  durationSec: number;
  error: string | null;
  /** Rolling RMS levels (0..1), oldest first — feed for the waveform. */
  levelsRef: { current: number[] };
  /** Latest RMS level (0..1) for glow/pulse effects. */
  levelRef: { current: number };
  requestMic: () => Promise<boolean>;
  start: () => Promise<void>;
  stop: () => Promise<VoiceRecording | null>;
  cancel: () => void;
  reset: () => void;
}

export function useVoiceRecorder(options: UseVoiceRecorderOptions = {}): VoiceRecorderApi {
  const { maxDurationSec = 300, onAutoStop } = options;

  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [durationSec, setDurationSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const mimeTypeRef = useRef("");
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const startedAtRef = useRef(0);
  const autoStopFiredRef = useRef(false);

  const levelsRef = useRef<number[]>([]);
  const levelRef = useRef(0);

  // ---------------------------------------------------------------- internals

  function stopTracks() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function releaseAudioContext() {
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      void audioCtxRef.current.close().catch(() => undefined);
    }
    audioCtxRef.current = null;
    analyserRef.current = null;
  }

  async function ensureStream(): Promise<MediaStream> {
    if (streamRef.current && streamRef.current.active) return streamRef.current;
    setStatus("requesting");
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      setStatus("ready");
      return stream;
    } catch (err) {
      if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
        setStatus("denied");
        setError(
          "Microphone access was blocked. Enable it in your browser settings to answer by voice."
        );
      } else if (
        err instanceof DOMException &&
        (err.name === "NotFoundError" ||
          err.name === "NotReadableError" ||
          err.name === "OverconstrainedError")
      ) {
        setStatus("unavailable");
        setError("No microphone was found. Plug one in, or answer by typing instead.");
      } else {
        setStatus("unavailable");
        setError(err instanceof Error ? err.message : "Microphone could not be started.");
      }
      throw err;
    }
  }

  function pickMimeType(): string {
    if (typeof MediaRecorder === "undefined") return "";
    for (const candidate of MIME_CANDIDATES) {
      try {
        if (candidate === "" || MediaRecorder.isTypeSupported(candidate)) return candidate;
      } catch {
        // isTypeSupported can throw on exotic inputs — keep scanning.
      }
    }
    return "";
  }

  // ---------------------------------------------------------------- controls

  async function requestMic(): Promise<boolean> {
    // Permission probe used by the gate UI — also warms the stream so
    // start() never has to wait on the prompt.
    try {
      await ensureStream();
      return true;
    } catch {
      return false;
    }
  }

  async function start(): Promise<void> {
    setError(null);
    autoStopFiredRef.current = false;
    try {
      const stream = await ensureStream();

      if (typeof MediaRecorder === "undefined") {
        setStatus("unavailable");
        setError("This browser cannot record audio — answer by typing instead.");
        return;
      }

      chunksRef.current = [];
      levelsRef.current = [];
      levelRef.current = 0;
      setDurationSec(0);

      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mimeTypeRef.current = recorder.mimeType || mimeType || "audio/webm";
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.start(250);
      recorderRef.current = recorder;

      // Live metering graph.
      if (!audioCtxRef.current) {
        const AudioCtx =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
        }
      }

      startedAtRef.current = Date.now();
      setStatus("recording");
    } catch {
      // ensureStream already classified the failure into status + error.
    }
  }

  async function stop(): Promise<VoiceRecording | null> {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      setStatus((current) => (current === "recording" ? "ready" : current));
      return null;
    }
    const chunks = await new Promise<BlobPart[]>((resolve) => {
      const previous = recorder.onstop;
      recorder.onstop = () => {
        previous?.call(recorder, new Event("stop"));
        resolve(chunksRef.current);
      };
      if (recorder.state === "paused") recorder.resume();
      recorder.stop();
    });
    recorderRef.current = null;
    const elapsed = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    setStatus("ready");
    if (chunks.length === 0) return null;
    const type = mimeTypeRef.current.split(";")[0] || "audio/webm";
    return {
      blob: new Blob(chunks, { type }),
      mimeType: type,
      durationSec: Math.min(elapsed, maxDurationSec),
    };
  }

  // ------------------------------------------------------- recording effects

  // Live metering loop — runs only while recording; cancels itself via cleanup.
  useEffect(() => {
    if (status !== "recording") return;
    let raf = 0;
    const sample = () => {
      const analyser = analyserRef.current;
      if (analyser) {
        const data = new Uint8Array(analyser.fftSize);
        analyser.getByteTimeDomainData(data);
        let sumSquares = 0;
        for (let i = 0; i < data.length; i += 1) {
          const normalized = (data[i] - 128) / 128;
          sumSquares += normalized * normalized;
        }
        const rms = Math.min(1, Math.sqrt(sumSquares / data.length) * 3.2);
        levelRef.current = rms;
        levelsRef.current.push(rms);
        if (levelsRef.current.length > LEVEL_WINDOW) {
          levelsRef.current.splice(0, levelsRef.current.length - LEVEL_WINDOW);
        }
      }
      raf = requestAnimationFrame(sample);
    };
    raf = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(raf);
  }, [status]);

  // Duration ticker + auto-stop guard — runs only while recording. Both
  // transitions fire from the interval callback (external system), never
  // synchronously in the effect body.
  useEffect(() => {
    if (status !== "recording") return;
    const id = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setDurationSec(elapsed);
      if (elapsed >= maxDurationSec && !autoStopFiredRef.current) {
        autoStopFiredRef.current = true;
        onAutoStop?.();
        void stop();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [status, maxDurationSec, onAutoStop, stop]);

  function cancel() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // already inactive — nothing to do
      }
    }
    recorderRef.current = null;
    chunksRef.current = [];
    levelsRef.current = [];
    levelRef.current = 0;
    setDurationSec(0);
    autoStopFiredRef.current = false;
    setStatus(streamRef.current ? "ready" : "idle");
  }

  function reset() {
    cancel();
    releaseAudioContext();
    stopTracks();
    setError(null);
    setStatus("idle");
  }

  // Cleanup on unmount — never leak a live mic indicator.
  useEffect(() => {
    return () => {
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.onstop = null;
        try {
          recorder.stop();
        } catch {
          // already inactive
        }
      }
      releaseAudioContext();
      stopTracks();
    };
  }, []);

  return {
    status,
    isRecording: status === "recording",
    durationSec,
    error,
    levelsRef,
    levelRef,
    requestMic,
    start,
    stop,
    cancel,
    reset,
  };
}
