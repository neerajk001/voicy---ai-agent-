'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { listAgents } from '@/lib/owner-api';

export function DashboardClient() {
  const getToken = useRequireSignIn();
  const agents = useQuery({
    queryKey: ['agents'],
    queryFn: async () => listAgents(await getToken()),
  });

  return (
    <main className="mx-auto w-full max-w-5xl space-y-8 px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-neutral-600">
            Agents, private test sessions and booking tools build up across milestones.
          </p>
        </div>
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

      {agents.data ? (
        <section aria-labelledby="summary-heading" className="space-y-3">
          <h2 id="summary-heading" className="text-sm font-medium text-neutral-700">
            Active agents
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Metric label="Active agents" value={String(agents.data.items.length)} />
            <Metric
              label="Published"
              value={String(agents.data.items.filter((a) => a.published).length)}
            />
            <Metric label="Agent limit" value="5" />
          </div>
        </section>
      ) : null}

      {agents.data ? (
        <section aria-labelledby="recent-heading" className="space-y-3">
          <h2 id="recent-heading" className="text-sm font-medium text-neutral-700">
            Recent agents
          </h2>
          {agents.data.items.length === 0 ? (
            <p className="text-sm text-neutral-500">
              No agents yet. Create one from the receptionist template to get started.
            </p>
          ) : (
            <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
              {agents.data.items.slice(0, 5).map((agent) => (
                <li key={agent.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <Link
                      href={`/agents/${agent.id}`}
                      className="text-sm font-medium hover:underline"
                    >
                      {agent.name}
                    </Link>
                    <p className="text-xs text-neutral-500">
                      {agent.published ? 'Published' : 'Draft'} · updated{' '}
                      {agent.updatedAt.slice(0, 10)}
                    </p>
                  </div>
                  <Link
                    href={`/agents/${agent.id}`}
                    className="text-sm text-neutral-600 hover:underline"
                  >
                    Edit
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-xl font-semibold">{value}</p>
    </div>
  );
}
