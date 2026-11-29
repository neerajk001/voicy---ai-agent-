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
    <main className="workspace-page agents-page">
      <header className="workspace-hero compact">
        <div>
          <p className="workspace-eyebrow">Voicy workspace</p>
          <h1>Agents</h1>
        </div>
        <Link href="/agents/new" className="workspace-primary">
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
        <ul className="workspace-list">
          {agents.data.items.map((agent) => (
            <li
              key={agent.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="workspace-list-copy">
                <Link href={`/agents/${agent.id}`} className="workspace-list-title">
                  {agent.name}
                </Link>
                <p className="workspace-meta">
                  {agent.published ? `Published · /talk/${agent.publicSlug ?? ''}` : 'Draft'} ·
                  updated {agent.updatedAt.slice(0, 10)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Link href={`/agents/${agent.id}`} className="workspace-link">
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
                  className="workspace-danger-link disabled:text-neutral-400"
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
