'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { listAgentSessions } from '@/lib/owner-api';

export function SessionsClient({ agentId }: { agentId: string }) {
  const getToken = useRequireSignIn();
  const [cursor, setCursor] = useState<string | undefined>();
  const [items, setItems] = useState<Awaited<ReturnType<typeof listAgentSessions>>['items']>([]);
  const sessions = useQuery({
    queryKey: ['agent-sessions', agentId, cursor],
    queryFn: async () => listAgentSessions(await getToken(), agentId, cursor),
  });

  useEffect(() => {
    if (!sessions.data) return;
    setItems((previous) => (cursor ? [...previous, ...sessions.data.items] : sessions.data.items));
  }, [cursor, sessions.data]);

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Sessions</h1>
          <p className="text-sm text-neutral-600">Private test sessions and their transcripts.</p>
        </div>
        <nav className="flex gap-3 text-sm">
          <Link href={`/agents/${agentId}`} className="text-neutral-600 hover:underline">
            Configure
          </Link>
          <Link
            href={`/agents/${agentId}/playground`}
            className="rounded-md bg-neutral-900 px-3 py-1.5 font-medium text-white hover:bg-neutral-700"
          >
            Playground
          </Link>
        </nav>
      </header>

      {sessions.isPending ? <p className="text-sm text-neutral-500">Loading sessions…</p> : null}
      {sessions.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {sessions.error instanceof Error ? sessions.error.message : 'Could not load sessions.'}
        </p>
      ) : null}
      {sessions.data && items.length === 0 ? (
        <p className="text-sm text-neutral-500">No sessions yet. Start one in the playground.</p>
      ) : null}

      {items.length > 0 ? (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {items.map((session) => (
            <li key={session.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <Link
                  href={`/agents/${agentId}/sessions/${session.id}`}
                  className="text-sm font-medium hover:underline"
                >
                  {new Date(session.createdAt).toISOString().slice(0, 16).replace('T', ' ')} UTC
                </Link>
                <p className="text-xs text-neutral-500">
                  {session.mode} · {session.status} · {session.turnCount} turn
                  {session.turnCount === 1 ? '' : 's'}
                </p>
              </div>
              <Link
                href={`/agents/${agentId}/sessions/${session.id}`}
                className="text-sm text-neutral-600 hover:underline"
              >
                View
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {sessions.data?.nextCursor ? (
        <button
          type="button"
          disabled={sessions.isFetching}
          onClick={() => setCursor(sessions.data?.nextCursor ?? undefined)}
          className="rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-400"
        >
          {sessions.isFetching ? 'Loading…' : 'Load older sessions'}
        </button>
      ) : null}
    </main>
  );
}
