'use client';

import { useQuery } from '@tanstack/react-query';
import type { BookingContact, BookingReceipt, OfferDto } from '@voice/contracts';
import Link from 'next/link';
import { useCallback, useEffect, useReducer, useRef, useState, type FormEvent } from 'react';

import { BookingOfferCard } from '@/components/booking/booking-offer-card';
import { MicButton } from '@/components/voice/mic-button';
import { Transcript, type TranscriptMessage } from '@/components/voice/transcript';
import { VoiceStatusIndicator } from '@/components/voice/voice-status';
import { useRecorder, type RecordedAudio } from '@/hooks/use-recorder';
import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { useSpeech } from '@/hooks/use-speech';
import {
  confirmOffer,
  createPrivateSession,
  declineOffer,
  endSession,
  getAgent,
  OwnerApiError,
  submitAudioTurn,
  submitTextTurn,
} from '@/lib/owner-api';
import { initialVoiceState, voiceReducer } from '@/lib/voice-state';

const MAX_RECORDING_MS = 30_000;

export function PlaygroundClient({ agentId }: { agentId: string }) {
  const getToken = useRequireSignIn();
  const [state, dispatch] = useReducer(voiceReducer, initialVoiceState);
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [input, setInput] = useState('');
  const [session, setSession] = useState<{
    id: string;
    expiresAt: string;
    maxTurns: number;
    remainingTurns: number;
  } | null>(null);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [starting, setStarting] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [offer, setOffer] = useState<OfferDto | null>(null);
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [clockMs, setClockMs] = useState(() => Date.now());
  const activeTurnController = useRef<AbortController | null>(null);
  const turnGeneration = useRef(0);
  const agent = useQuery({
    queryKey: ['agent', agentId],
    queryFn: async () => getAgent(await getToken(), agentId),
  });
  const timeZone = agent.data?.draftConfig.timezone ?? 'UTC';
  const {
    supported: speechSupported,
    speak,
    cancel: cancelSpeech,
  } = useSpeech(agent.data?.draftConfig.voicePreference);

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
    (transcription: string, reply: string, nextOffer: OfferDto | null, remainingTurns: number) => {
      addMessages({ role: 'user', text: transcription }, { role: 'assistant', text: reply });
      setSession((current) => (current ? { ...current, remainingTurns } : current));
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
      const started = speak(reply, () => dispatch({ type: 'SPEECH_END' }));
      if (!started) {
        dispatch({ type: 'SPEECH_END' });
      }
    },
    [addMessages, speak, speechSupported],
  );

  const handleError = useCallback((error: unknown) => {
    if (error instanceof OwnerApiError && error.code === 'SESSION_EXPIRED') {
      setSessionEnded(true);
      setOffer(null);
    }
    dispatch({
      type: 'FAIL',
      message: error instanceof Error ? error.message : 'Something went wrong. Please try again.',
    });
  }, []);

  const cancelPendingTurn = useCallback(() => {
    turnGeneration.current += 1;
    activeTurnController.current?.abort();
    activeTurnController.current = null;
  }, []);

  const handleRecorded = useCallback(
    async (audio: RecordedAudio) => {
      if (!session) {
        return;
      }
      dispatch({ type: 'STOP_AND_PROCESS' });
      const controller = new AbortController();
      cancelPendingTurn();
      const generation = turnGeneration.current;
      activeTurnController.current = controller;
      try {
        const token = await getToken();
        if (controller.signal.aborted || generation !== turnGeneration.current) {
          return;
        }
        const result = await submitAudioTurn(
          token,
          session.id,
          crypto.randomUUID(),
          audio.blob,
          controller.signal,
        );
        if (!controller.signal.aborted && generation === turnGeneration.current) {
          finishTurn(result.transcription, result.reply, result.offer, result.remainingTurns);
        }
      } catch (error) {
        if (!controller.signal.aborted && generation === turnGeneration.current) {
          handleError(error);
        }
      } finally {
        if (activeTurnController.current === controller) {
          activeTurnController.current = null;
        }
      }
    },
    [cancelPendingTurn, finishTurn, getToken, handleError, session],
  );

  const recorder = useRecorder({
    maxDurationMs: MAX_RECORDING_MS,
    onRecorded: handleRecorded,
    onError: (message) => dispatch({ type: 'FAIL', message }),
  });

  const status = state.status;
  const sessionSecondsRemaining = session
    ? Math.max(0, Math.ceil((new Date(session.expiresAt).getTime() - clockMs) / 1_000))
    : 0;
  const sessionExpired = Boolean(session) && sessionSecondsRemaining === 0;
  const sessionActive = Boolean(session) && !sessionEnded && !sessionExpired;
  const busy = status === 'REQUESTING_MIC' || status === 'RECORDING' || status === 'PROCESSING';

  const handleStartSession = useCallback(async () => {
    cancelPendingTurn();
    setStarting(true);
    setSessionError(null);
    try {
      const created = await createPrivateSession(await getToken(), agentId);
      setSession({
        id: created.sessionId,
        expiresAt: created.expiresAt,
        maxTurns: created.maxTurns,
        remainingTurns: created.maxTurns,
      });
      setSessionEnded(false);
      setMessages([]);
      setOffer(null);
      setReceipt(null);
      setOfferError(null);
      dispatch({ type: 'END' });
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Could not start a test session.');
    } finally {
      setStarting(false);
    }
  }, [agentId, cancelPendingTurn, getToken]);

  const handleEndSession = useCallback(async () => {
    cancelPendingTurn();
    recorder.cancel();
    cancelSpeech();
    dispatch({ type: 'END' });
    if (session) {
      try {
        await endSession(await getToken(), session.id);
      } catch {
        // Best effort; server expiry remains authoritative.
      }
    }
    setSessionEnded(true);
    setOffer(null);
    setOfferError(null);
  }, [cancelPendingTurn, cancelSpeech, getToken, recorder, session]);

  const handleTextSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const text = input.trim();
      if (!text || !session || !sessionActive || busy) {
        return;
      }
      cancelSpeech();
      dispatch({ type: 'TEXT_SUBMIT' });
      setInput('');
      const controller = new AbortController();
      cancelPendingTurn();
      const generation = turnGeneration.current;
      activeTurnController.current = controller;
      try {
        const token = await getToken();
        if (controller.signal.aborted || generation !== turnGeneration.current) {
          return;
        }
        const result = await submitTextTurn(
          token,
          session.id,
          crypto.randomUUID(),
          text,
          controller.signal,
        );
        if (!controller.signal.aborted && generation === turnGeneration.current) {
          finishTurn(result.transcription, result.reply, result.offer, result.remainingTurns);
        }
      } catch (error) {
        if (!controller.signal.aborted && generation === turnGeneration.current) {
          setInput(text);
          handleError(error);
        }
      } finally {
        if (activeTurnController.current === controller) {
          activeTurnController.current = null;
        }
      }
    },
    [
      busy,
      cancelPendingTurn,
      cancelSpeech,
      finishTurn,
      getToken,
      handleError,
      input,
      session,
      sessionActive,
    ],
  );

  const handleStartRecording = useCallback(async () => {
    if (!sessionActive || status === 'PROCESSING' || status === 'REQUESTING_MIC') {
      return;
    }
    dispatch({ type: 'REQUEST_MIC' });
    const started = await recorder.start();
    if (started) {
      dispatch({ type: 'START_RECORDING' });
    }
  }, [recorder, sessionActive, status]);

  useEffect(() => {
    if (!session || sessionEnded || sessionExpired) {
      return;
    }
    const timer = window.setInterval(() => setClockMs(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [session, sessionEnded, sessionExpired]);

  useEffect(
    () => () => {
      turnGeneration.current += 1;
      activeTurnController.current?.abort();
    },
    [],
  );

  const handleConfirm = useCallback(
    async (contact: BookingContact) => {
      if (!session || !offer) {
        return;
      }
      setOfferBusy(true);
      setOfferError(null);
      try {
        const result = await confirmOffer(await getToken(), session.id, offer.id, contact);
        setReceipt(result);
        setOffer(null);
      } catch (error) {
        setOfferError(error instanceof Error ? error.message : 'Could not confirm this booking.');
        if (error instanceof OwnerApiError && error.code === 'SESSION_EXPIRED') {
          setSessionEnded(true);
        }
      } finally {
        setOfferBusy(false);
      }
    },
    [getToken, offer, session],
  );

  const handleDecline = useCallback(async () => {
    if (!session || !offer) {
      return;
    }
    setOfferBusy(true);
    setOfferError(null);
    try {
      await declineOffer(await getToken(), session.id, offer.id);
      setOffer(null);
    } catch (error) {
      setOfferError(error instanceof Error ? error.message : 'Could not decline this offer.');
    } finally {
      setOfferBusy(false);
    }
  }, [getToken, offer, session]);

  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-6 py-10">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium tracking-[0.2em] text-neutral-500 uppercase">
              Private playground
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Test the receptionist</h1>
          </div>
          <nav className="flex flex-wrap gap-3 text-sm">
            <Link href={`/agents/${agentId}`} className="text-neutral-600 hover:underline">
              Configure
            </Link>
            <Link href={`/agents/${agentId}/sessions`} className="text-neutral-600 hover:underline">
              Sessions
            </Link>
            <Link href={`/agents/${agentId}/slots`} className="text-neutral-600 hover:underline">
              Slots
            </Link>
            <Link
              href={`/agents/${agentId}/appointments`}
              className="text-neutral-600 hover:underline"
            >
              Appointments
            </Link>
          </nav>
        </div>
        <p className="max-w-xl text-sm text-neutral-600">
          Test sessions are stored with their transcript for review. Confirmations in this
          playground are sandbox receipts and never create real appointments; audio is not retained.
        </p>
      </header>

      <section className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
        {!sessionActive ? (
          <div className="space-y-3">
            <p className="text-sm text-neutral-700">
              {sessionEnded || sessionExpired
                ? 'This test session has ended or expired. Start a new one to continue.'
                : 'Start a test session to consent to AI processing of your typed or recorded input.'}
            </p>
            <button
              type="button"
              onClick={() => void handleStartSession()}
              disabled={starting}
              className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
            >
              {starting ? 'Starting…' : 'Start test session'}
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <VoiceStatusIndicator status={status} error={state.error} />
              <span className="text-xs text-neutral-500">
                {session
                  ? `${formatCountdown(sessionSecondsRemaining)} remaining · ${session.remainingTurns}/${session.maxTurns} turns left`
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
                  {Math.ceil(recorder.elapsedMs / 1000)}s / {MAX_RECORDING_MS / 1000}s
                </span>
              ) : null}
              {status === 'SPEAKING' ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelSpeech();
                    dispatch({ type: 'SPEECH_END' });
                  }}
                  className="rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50"
                >
                  Stop playback
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void handleEndSession()}
                className="rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50"
              >
                End session
              </button>
            </div>

            <form onSubmit={handleTextSubmit} className="flex gap-2">
              <label htmlFor="playground-text" className="sr-only">
                Type a message
              </label>
              <input
                id="playground-text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Or type: what are your opening hours?"
                maxLength={1000}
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
          </>
        )}

        {sessionError ? (
          <p role="alert" className="text-sm text-red-700">
            {sessionError}
          </p>
        ) : null}
      </section>

      {offer || receipt ? (
        <BookingOfferCard
          offer={offer}
          receipt={receipt}
          timeZone={timeZone}
          busy={offerBusy}
          error={offerError}
          onConfirm={(contact) => void handleConfirm(contact)}
          onDecline={() => void handleDecline()}
        />
      ) : null}

      <section aria-label="Transcript" className="space-y-3">
        <h2 className="text-sm font-medium text-neutral-700">Transcript</h2>
        <Transcript messages={messages} />
      </section>
    </main>
  );
}

function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `Expires in ${minutes}:${String(seconds).padStart(2, '0')}`;
}
