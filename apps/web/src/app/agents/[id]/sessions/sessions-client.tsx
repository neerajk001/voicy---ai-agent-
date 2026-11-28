'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { listAgentSessions } from '@/lib/owner-api';

export function SessionsClient({ agentId }: { agentId: string }) {
  const getToken = useRequireSignIn();
  const sessions = useQuery({
    queryKey: ['agent-sessions', agentId],
    queryFn: async () => listAgentSessions(await getToken(), agentId),
  });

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
      {sessions.data && sessions.data.items.length === 0 ? (
        <p className="text-sm text-neutral-500">No sessions yet. Start one in the playground.</p>
      ) : null}

      {sessions.data && sessions.data.items.length > 0 ? (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {sessions.data.items.map((session) => (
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
    </main>
  );
}
