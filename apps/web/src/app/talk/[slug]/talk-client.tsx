'use client';

import { useQuery } from '@tanstack/react-query';
import type { BookingReceipt, OfferDto } from '@voice/contracts';
import Link from 'next/link';
import { useCallback, useReducer, useState, type FormEvent } from 'react';

import { BookingOfferCard } from '@/components/booking/booking-offer-card';
import { MicButton } from '@/components/voice/mic-button';
import { Transcript, type TranscriptMessage } from '@/components/voice/transcript';
import { VoiceStatusIndicator } from '@/components/voice/voice-status';
import { useRecorder, type RecordedAudio } from '@/hooks/use-recorder';
import { useSpeech } from '@/hooks/use-speech';
import {
  confirmPublicOffer,
  declinePublicOffer,
  endPublicSession,
  getPublicAgent,
  PublicApiError,
  startPublicSession,
  submitAudioTurn,
  submitTextTurn,
} from '@/lib/public-api';
import { initialVoiceState, voiceReducer } from '@/lib/voice-state';

const MAX_RECORDING_MS = 30_000;

export function TalkClient({ slug }: { slug: string }) {
  const [state, dispatch] = useReducer(voiceReducer, initialVoiceState);
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [input, setInput] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [session, setSession] = useState<{ id: string; token: string; expiresAt: string } | null>(
    null,
  );
  const [ended, setEnded] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offer, setOffer] = useState<OfferDto | null>(null);
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const display = useQuery({
    queryKey: ['public-agent', slug],
    queryFn: () => getPublicAgent(slug),
    retry: false,
  });
  const {
    supported: speechSupported,
    speak,
    cancel: cancelSpeech,
  } = useSpeech(display.data?.voicePreference);

  const addMessages = useCallback(
    (...items: Array<{ role: 'user' | 'assistant'; text: string }>) => {
      setMessages((previous) => [
        ...previous,
        ...items.map((item) => ({ id: crypto.randomUUID(), ...item })),
      ]);
    },
    [],
  );

  const finishTurn = useCallback(
    (transcription: string, reply: string, nextOffer: OfferDto | null) => {
      addMessages({ role: 'user', text: transcription }, { role: 'assistant', text: reply });
      if (nextOffer) {
        setOffer(nextOffer);
        setReceipt(null);
        setOfferError(null);
      }
      if (!speechSupported) {
        dispatch({ type: 'SPEECH_UNSUPPORTED' });
        return;
      }
      dispatch({ type: 'RESPONSE_READY' });
      if (!speak(reply, () => dispatch({ type: 'SPEECH_END' }))) {
        dispatch({ type: 'SPEECH_END' });
      }
    },
    [addMessages, speak, speechSupported],
  );

  const handleError = useCallback((caught: unknown) => {
    if (caught instanceof PublicApiError && caught.code === 'SESSION_EXPIRED') {
      setEnded(true);
      setOffer(null);
    }
    dispatch({
      type: 'FAIL',
      message: caught instanceof Error ? caught.message : 'Something went wrong. Try again.',
    });
  }, []);

  const handleRecorded = useCallback(
    async (audio: RecordedAudio) => {
      if (!session) {
        return;
      }
      dispatch({ type: 'STOP_AND_PROCESS' });
      try {
        const result = await submitAudioTurn(
          session.token,
          session.id,
          crypto.randomUUID(),
          audio.blob,
        );
        finishTurn(result.transcription, result.reply, result.offer);
      } catch (caught) {
        handleError(caught);
      }
    },
    [finishTurn, handleError, session],
  );

  const recorder = useRecorder({
    maxDurationMs: MAX_RECORDING_MS,
    onRecorded: handleRecorded,
    onError: (message) => dispatch({ type: 'FAIL', message }),
  });

  const status = state.status;
  const active = Boolean(session) && !ended;
  const busy = status === 'REQUESTING_MIC' || status === 'RECORDING' || status === 'PROCESSING';

  const handleStart = useCallback(async () => {
    if (!agreed) {
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const created = await startPublicSession(slug);
      setSession({
        id: created.sessionId,
        token: created.sessionToken,
        expiresAt: created.expiresAt,
      });
      setEnded(false);
      setMessages([]);
      setOffer(null);
      setReceipt(null);
      dispatch({ type: 'END' });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start the session.');
    } finally {
      setStarting(false);
    }
  }, [agreed, slug]);

  const handleEnd = useCallback(async () => {
    recorder.cancel();
    cancelSpeech();
    dispatch({ type: 'END' });
    if (session) {
      try {
        await endPublicSession(session.token, session.id);
      } catch {
        // Server expiry remains authoritative.
      }
    }
    setEnded(true);
    setOffer(null);
  }, [cancelSpeech, recorder, session]);

  const handleTextSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const text = input.trim();
      if (!text || !session || !active || busy) {
        return;
      }
      cancelSpeech();
      dispatch({ type: 'TEXT_SUBMIT' });
      setInput('');
      try {
        const result = await submitTextTurn(session.token, session.id, crypto.randomUUID(), text);
        finishTurn(result.transcription, result.reply, result.offer);
      } catch (caught) {
        setInput(text);
        handleError(caught);
      }
    },
    [active, busy, cancelSpeech, finishTurn, handleError, input, session],
  );

  const handleStartRecording = useCallback(async () => {
    if (!active || status === 'PROCESSING' || status === 'REQUESTING_MIC') {
      return;
    }
    dispatch({ type: 'REQUEST_MIC' });
    if (await recorder.start()) {
      dispatch({ type: 'START_RECORDING' });
    }
  }, [active, recorder, status]);

  const handleConfirm = useCallback(async () => {
    if (!session || !offer) {
      return;
    }
    setOfferBusy(true);
    setOfferError(null);
    try {
      setReceipt(await confirmPublicOffer(session.token, session.id, offer.id));
      setOffer(null);
    } catch (caught) {
      setOfferError(caught instanceof Error ? caught.message : 'Could not confirm.');
    } finally {
      setOfferBusy(false);
    }
  }, [offer, session]);

  const handleDecline = useCallback(async () => {
    if (!session || !offer) {
      return;
    }
    setOfferBusy(true);
    try {
      await declinePublicOffer(session.token, session.id, offer.id);
      setOffer(null);
    } catch (caught) {
      setOfferError(caught instanceof Error ? caught.message : 'Could not decline.');
    } finally {
      setOfferBusy(false);
    }
  }, [offer, session]);

  if (display.isPending) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <p className="text-sm text-neutral-500">Loading…</p>
      </main>
    );
  }

  if (display.isError || !display.data) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-2xl font-semibold">This link is not available</h1>
        <p role="alert" className="mt-2 text-sm text-neutral-600">
          {display.error instanceof Error
            ? display.error.message
            : 'The agent is unpublished, archived, or public access is disabled.'}
        </p>
      </main>
    );
  }

  const info = display.data;
  const viewerTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-6 px-6 py-10">
      <header className="space-y-2">
        <p className="text-xs font-medium tracking-[0.2em] text-neutral-500 uppercase">
          AI receptionist
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">{info.displayName}</h1>
        <p className="text-sm text-neutral-600">{info.businessName}</p>
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          You are talking to an AI assistant. Your message is sent to third-party speech and
          language providers for processing; this app does not retain raw audio. Transcripts are
          stored for a limited retention period and can be deleted by the business.{' '}
          <Link href="/privacy" className="font-medium underline underline-offset-2">
            Read the privacy notice.
          </Link>
        </p>
      </header>

      {!active ? (
        <section className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5">
          <label className="flex items-start gap-2 text-sm text-neutral-700">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              className="mt-0.5"
            />
            <span>
              I understand this is an AI assistant and consent to my spoken or typed input being
              processed for this conversation (notice {info.noticeVersion}).
            </span>
          </label>
          <button
            type="button"
            disabled={!agreed || starting}
            onClick={() => void handleStart()}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            {starting ? 'Starting…' : 'Start conversation'}
          </button>
          {error ? (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          ) : null}
        </section>
      ) : (
        <section className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <VoiceStatusIndicator status={status} error={state.error} />
            <span className="text-xs text-neutral-500">
              {session
                ? `Expires ${formatDateTime(session.expiresAt, viewerTimeZone)} (${viewerTimeZone})`
                : null}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <MicButton
              isRecording={status === 'RECORDING'}
              disabled={status !== 'IDLE' && status !== 'ERROR' && status !== 'RECORDING'}
              onStart={() => void handleStartRecording()}
              onStop={recorder.stop}
            />
            {status === 'RECORDING' ? (
              <span className="text-xs text-neutral-500">
                {Math.ceil(recorder.elapsedMs / 1000)}s / 30s
              </span>
            ) : null}
            {status === 'SPEAKING' ? (
              <button
                type="button"
                onClick={() => {
                  cancelSpeech();
                  dispatch({ type: 'SPEECH_END' });
                }}
                className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
              >
                Stop playback
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void handleEnd()}
              className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
            >
              End conversation
            </button>
          </div>

          <form onSubmit={handleTextSubmit} className="flex gap-2">
            <label htmlFor="talk-text" className="sr-only">
              Type a message
            </label>
            <input
              id="talk-text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={1000}
              placeholder="Or type your question…"
              className="flex-1 rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={input.trim().length === 0 || busy}
              className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
            >
              Send
            </button>
          </form>
          {state.error && input.trim() ? (
            <p className="text-xs text-amber-800">
              Your message is still here. Press Send to retry.
            </p>
          ) : null}
          {!speechSupported ? (
            <p className="text-xs text-neutral-500">
              Browser speech playback is unavailable; replies are shown as text.
            </p>
          ) : null}
        </section>
      )}

      {offer || receipt ? (
        <BookingOfferCard
          offer={offer}
          receipt={receipt}
          timeZone={info.timezone}
          viewerTimeZone={viewerTimeZone}
          busy={offerBusy}
          error={offerError}
          onConfirm={() => void handleConfirm()}
          onDecline={() => void handleDecline()}
        />
      ) : null}

      <section aria-label="Transcript" className="space-y-3">
        <h2 className="text-sm font-medium text-neutral-700">Conversation</h2>
        <Transcript messages={messages} />
      </section>
    </main>
  );
}

function formatDateTime(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
