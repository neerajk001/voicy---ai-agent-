'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { archiveAgent, listAgents } from '@/lib/owner-api';

export function AgentsClient() {
  const getToken = useRequireSignIn();
  const queryClient = useQueryClient();
  const agents = useQuery({
    queryKey: ['agents'],
    queryFn: async () => listAgents(await getToken()),
  });
  const archive = useMutation({
    mutationFn: async (agentId: string) => archiveAgent(await getToken(), agentId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
    },
  });

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Agents</h1>
        <Link
          href="/agents/new"
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700"
        >
          New agent
        </Link>
      </header>

      {agents.isPending ? <p className="text-sm text-neutral-500">Loading agents…</p> : null}
      {agents.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {agents.error instanceof Error ? agents.error.message : 'Could not load agents.'}
        </p>
      ) : null}
      {archive.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {archive.error instanceof Error ? archive.error.message : 'Could not archive the agent.'}
        </p>
      ) : null}

      {agents.data && agents.data.items.length === 0 ? (
        <p className="text-sm text-neutral-500">
          No agents yet. Create one to configure a receptionist.
        </p>
      ) : null}

      {agents.data && agents.data.items.length > 0 ? (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {agents.data.items.map((agent) => (
            <li
              key={agent.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <Link href={`/agents/${agent.id}`} className="text-sm font-medium hover:underline">
                  {agent.name}
                </Link>
                <p className="text-xs text-neutral-500">
                  {agent.published ? `Published · /talk/${agent.publicSlug ?? ''}` : 'Draft'} ·
                  updated {agent.updatedAt.slice(0, 10)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href={`/agents/${agent.id}`}
                  className="text-sm text-neutral-600 hover:underline"
                >
                  Edit
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Archive ${agent.name}?`)) {
                      archive.mutate(agent.id);
                    }
                  }}
                  disabled={archive.isPending}
                  className="text-sm text-red-700 hover:underline disabled:text-neutral-400"
                >
                  Archive
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
