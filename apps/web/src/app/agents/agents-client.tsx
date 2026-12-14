'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { archiveAgent, listAgents } from '@/lib/owner-api';
import { useState } from 'react';

export function AgentsClient() {
  const getToken = useRequireSignIn();
  const queryClient = useQueryClient();
  const [pendingArchiveId, setPendingArchiveId] = useState<string | null>(null);
  const agents = useQuery({
    queryKey: ['agents'],
    queryFn: async () => listAgents(await getToken()),
  });
  const archive = useMutation({
    mutationFn: async (agentId: string) => archiveAgent(await getToken(), agentId),
    onSuccess: async () => {
      setPendingArchiveId(null);
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
    },
  });

  return (
    <main className="workspace-page agents-page">
      <header className="workspace-hero compact">
        <div>
          <h1>Agents</h1>
          <p className="text-sm">Manage drafts and published receptionists.</p>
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
        <section className="workspace-empty" aria-labelledby="agents-empty-title">
          <h2 id="agents-empty-title">No agents yet</h2>
          <p>Create a receptionist from scratch or use a business template.</p>
          <Link className="workspace-primary" href="/agents/new">
            Create agent
          </Link>
        </section>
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
                  onClick={() => setPendingArchiveId(agent.id)}
                  disabled={archive.isPending}
                  className="workspace-danger-link disabled:text-neutral-400"
                >
                  Archive
                </button>
              </div>
              {pendingArchiveId === agent.id ? (
                <div
                  role="alertdialog"
                  aria-label={`Confirm archive ${agent.name}`}
                  className="basis-full rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
                >
                  <p>Archive {agent.name}? It will stop accepting new public sessions.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={archive.isPending}
                      onClick={() => archive.mutate(agent.id)}
                      className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-red-300"
                    >
                      {archive.isPending ? 'Archiving…' : 'Yes, archive'}
                    </button>
                    <button
                      type="button"
                      disabled={archive.isPending}
                      onClick={() => setPendingArchiveId(null)}
                      className="rounded-md border border-red-300 px-3 py-2 font-medium text-red-800 hover:bg-red-100 disabled:cursor-not-allowed"
                    >
                      Keep agent
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
