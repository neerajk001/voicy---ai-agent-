'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { deleteSession, getSession } from '@/lib/owner-api';

export function SessionDetailClient({
  agentId,
  sessionId,
}: {
  agentId: string;
  sessionId: string;
}) {
  const getToken = useRequireSignIn();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [deletePrompt, setDeletePrompt] = useState(false);
  const session = useQuery({
    queryKey: ['session', sessionId],
    queryFn: async () => getSession(await getToken(), sessionId),
  });
  const remove = useMutation({
    mutationFn: async () => deleteSession(await getToken(), sessionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['agent-sessions', agentId] });
      router.push(`/agents/${agentId}/sessions`);
    },
  });

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-6 py-10">
      <nav className="flex flex-wrap gap-3 text-sm">
        <Link href={`/agents/${agentId}/sessions`} className="text-neutral-600 hover:underline">
          All sessions
        </Link>
        <Link href={`/agents/${agentId}/playground`} className="text-neutral-600 hover:underline">
          Playground
        </Link>
      </nav>

      {session.isPending ? <p className="text-sm text-neutral-500">Loading session…</p> : null}
      {session.isError || (!session.isPending && !session.data) ? (
        <p role="alert" className="text-sm text-red-700">
          {session.error instanceof Error ? session.error.message : 'Could not load the session.'}
        </p>
      ) : null}

      {session.data ? (
        <>
          <header className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Session transcript</h1>
            <p className="text-sm text-neutral-600">
              {session.data.mode} · {session.data.status} · started{' '}
              {session.data.createdAt.slice(0, 16).replace('T', ' ')} UTC · revision{' '}
              {session.data.configRevision}
            </p>
            <p className="text-xs text-neutral-500">
              Transcript retention defaults to 30 days once retention jobs land. Bookings are not
              created in private sessions.
            </p>
          </header>

          {session.data.turns.length === 0 ? (
            <p className="text-sm text-neutral-500">No turns recorded.</p>
          ) : (
            <ol className="space-y-4">
              {session.data.turns.map((turn) => (
                <li
                  key={turn.id}
                  className="space-y-2 rounded-lg border border-neutral-200 bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
                    <span>
                      {turn.inputKind} · {turn.status}
                      {turn.errorCode ? ` · ${turn.errorCode}` : ''}
                    </span>
                    <span>
                      STT {turn.metrics.sttMs} ms · LLM {turn.metrics.llmMs} ms · backend{' '}
                      {turn.metrics.backendMs} ms
                    </span>
                  </div>
                  {turn.transcription ? (
                    <div>
                      <p className="text-xs font-medium tracking-wide text-neutral-500 uppercase">
                        Visitor
                      </p>
                      <p className="text-sm whitespace-pre-wrap text-neutral-800">
                        {turn.transcription}
                      </p>
                    </div>
                  ) : null}
                  {turn.reply ? (
                    <div>
                      <p className="text-xs font-medium tracking-wide text-neutral-500 uppercase">
                        Assistant
                      </p>
                      <p className="text-sm whitespace-pre-wrap text-neutral-800">{turn.reply}</p>
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => setDeletePrompt(true)}
              className="rounded-md border border-red-300 px-4 py-2 text-sm text-red-700 hover:bg-red-50 disabled:cursor-not-allowed"
            >
              {remove.isPending ? 'Deleting…' : 'Delete session'}
            </button>
          </div>
          {deletePrompt ? (
            <div
              role="alertdialog"
              aria-label="Confirm session deletion"
              className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
            >
              <p>Delete this session and its transcript? This cannot be undone.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate()}
                  className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-red-300"
                >
                  {remove.isPending ? 'Deleting…' : 'Yes, delete'}
                </button>
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => setDeletePrompt(false)}
                  className="rounded-md border border-red-300 px-3 py-2 font-medium text-red-800 hover:bg-red-100 disabled:cursor-not-allowed"
                >
                  Keep session
                </button>
              </div>
            </div>
          ) : null}
          {remove.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {remove.error instanceof Error ? remove.error.message : 'Could not delete session.'}
            </p>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
