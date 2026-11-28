'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface RecordedAudio {
  blob: Blob;
  mime: string;
  durationMs: number;
}

export interface UseRecorderOptions {
  maxDurationMs: number;
  onRecorded: (audio: RecordedAudio) => void;
  onError: (message: string) => void;
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
];

export function useRecorder({ maxDurationMs, onRecorded, onError }: UseRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false);
  const startedAtRef = useRef(0);
  const tickRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onRecordedRef = useRef(onRecorded);
  const onErrorRef = useRef(onError);
  onRecordedRef.current = onRecorded;
  onErrorRef.current = onError;

  const clearTimers = useCallback(() => {
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (autoStopRef.current !== null) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  }, []);

  const teardown = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    chunksRef.current = [];
    recorderRef.current = null;
    clearTimers();
    if (mountedRef.current) {
      setIsRecording(false);
      setElapsedMs(0);
    }
  }, [clearTimers]);

  const start = useCallback(async (): Promise<boolean> => {
    if (recorderRef.current) {
      return false;
    }
    if (
      typeof window === 'undefined' ||
      typeof MediaRecorder === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      onErrorRef.current('Microphone capture is not supported in this browser.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }

      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      streamRef.current = stream;
      chunksRef.current = [];
      discardRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };
      recorder.onerror = () => {
        onErrorRef.current('Recording failed. Please try again.');
      };
      recorder.onstop = () => {
        const durationMs = Math.round(performance.now() - startedAtRef.current);
        const discarded = discardRef.current;
        const mime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = discarded ? null : new Blob(chunksRef.current, { type: mime });
        teardown();
        if (!mountedRef.current || discarded || !blob) {
          return;
        }
        if (blob.size === 0) {
          onErrorRef.current('No audio was captured. Please try again.');
          return;
        }
        onRecordedRef.current({ blob, mime: blob.type || mime, durationMs });
      };

      recorder.start(250);
      recorderRef.current = recorder;
      startedAtRef.current = performance.now();
      setElapsedMs(0);
      setIsRecording(true);
      tickRef.current = window.setInterval(() => {
        setElapsedMs(performance.now() - startedAtRef.current);
      }, 200);
      autoStopRef.current = window.setTimeout(() => {
        const current = recorderRef.current;
        if (current && current.state === 'recording') {
          current.stop();
        }
      }, maxDurationMs);
      return true;
    } catch (error) {
      teardown();
      onErrorRef.current(describeMicError(error));
      return false;
    }
  }, [maxDurationMs, teardown]);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state === 'recording') {
      recorder.stop();
    }
  }, []);

  const cancel = useCallback(() => {
    discardRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      teardown();
    }
  }, [teardown]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      discardRef.current = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore teardown races.
        }
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      clearTimers();
    };
  }, [clearTimers]);

  return { isRecording, elapsedMs, start, stop, cancel };
}

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  return MIME_CANDIDATES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
}

function describeMicError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'Microphone permission was denied. You can still type your message.';
    }
    if (error.name === 'NotFoundError') {
      return 'No microphone was found. You can still type your message.';
    }
  }
  return 'Could not access the microphone. You can still type your message.';
}
