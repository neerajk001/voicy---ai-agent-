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
    <main className="workspace-page dashboard-page">
      <header className="workspace-hero">
        <div>
          <p className="workspace-eyebrow">Voicy workspace</p>
          <h1>Dashboard</h1>
          <p className="text-sm text-neutral-600">
            Agents, private test sessions and booking tools build up across milestones.
          </p>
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

      {agents.data ? (
        <section aria-labelledby="summary-heading" className="workspace-section">
          <h2 id="summary-heading" className="workspace-section-title">
            Active agents
          </h2>
          <div className="workspace-metrics">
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
        <section aria-labelledby="recent-heading" className="workspace-section">
          <h2 id="recent-heading" className="workspace-section-title">
            Recent agents
          </h2>
          {agents.data.items.length === 0 ? (
            <p className="text-sm text-neutral-500">
              No agents yet. Create one from the receptionist template to get started.
            </p>
          ) : (
            <ul className="workspace-list">
              {agents.data.items.slice(0, 5).map((agent) => (
                <li key={agent.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="workspace-list-copy">
                    <Link href={`/agents/${agent.id}`} className="workspace-list-title">
                      {agent.name}
                    </Link>
                    <p className="workspace-meta">
                      {agent.published ? 'Published' : 'Draft'} · updated{' '}
                      {agent.updatedAt.slice(0, 10)}
                    </p>
                  </div>
                  <Link href={`/agents/${agent.id}`} className="workspace-link">
                    Edit
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {agents.data ? (
        <section aria-labelledby="actions-heading" className="workspace-section">
          <h2 id="actions-heading" className="workspace-section-title">
            Keep your receptionist moving
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <ActionCard
              href="/agents/new"
              title="Create an agent"
              description="Start from a business template."
            />
            {agents.data.items[0] ? (
              <>
                <ActionCard
                  href={`/agents/${agents.data.items[0].id}/playground`}
                  title="Run a private test"
                  description={`Try ${agents.data.items[0].name} before sharing it.`}
                />
                <ActionCard
                  href={`/agents/${agents.data.items[0].id}/appointments`}
                  title="Review appointments"
                  description="See confirmed bookings and open slots."
                />
              </>
            ) : null}
          </div>
        </section>
      ) : null}
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="workspace-metric">
      <p>{label}</p>
      <strong>{value}</strong>
    </div>
  );
}

function ActionCard({
  href,
  title,
  description,
}: {
  href: string;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-lg border border-neutral-200 bg-white p-4 transition hover:border-neutral-400 hover:bg-neutral-50"
    >
      <p className="text-sm font-medium text-neutral-900">{title}</p>
      <p className="mt-1 text-xs text-neutral-500">{description}</p>
      <span className="mt-3 inline-block text-xs font-medium text-neutral-700">Open →</span>
    </Link>
  );
}
