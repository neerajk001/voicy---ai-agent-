'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { AgentForm, type AgentFormValues } from '@/components/agent-form';
import { PublishCard } from '@/components/publish-card';
import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { archiveAgent, getAgent, updateAgent } from '@/lib/owner-api';

export function EditAgentClient({ agentId }: { agentId: string }) {
  const getToken = useRequireSignIn();
  const router = useRouter();
  const agent = useQuery({
    queryKey: ['agent', agentId],
    queryFn: async () => getAgent(await getToken(), agentId),
  });

  if (agent.isPending) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-10">
        <p className="text-sm text-neutral-500">Loading agent…</p>
      </main>
    );
  }

  if (agent.isError || !agent.data) {
    return (
      <main className="mx-auto w-full max-w-3xl space-y-4 px-6 py-10">
        <p role="alert" className="text-sm text-red-700">
          {agent.error instanceof Error ? agent.error.message : 'Could not load this agent.'}
        </p>
        <Link href="/agents" className="text-sm text-neutral-700 hover:underline">
          Back to agents
        </Link>
      </main>
    );
  }

  const initial: AgentFormValues = { name: agent.data.name, config: agent.data.draftConfig };

  async function handleUpdate(values: AgentFormValues) {
    await updateAgent(await getToken(), agentId, { name: values.name, config: values.config });
    await agent.refetch();
  }

  async function handleArchive() {
    await archiveAgent(await getToken(), agentId);
    router.push('/agents');
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-6 py-10">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{agent.data.name}</h1>
          <nav className="flex gap-3 text-sm">
            <Link
              href={`/agents/${agentId}/playground`}
              className="rounded-md bg-neutral-900 px-3 py-1.5 font-medium text-white hover:bg-neutral-700"
            >
              Playground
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
            <Link
              href={`/agents/${agentId}/analytics`}
              className="text-neutral-600 hover:underline"
            >
              Analytics
            </Link>
          </nav>
        </div>
        <p className="text-sm text-neutral-600">
          Draft configuration. Publishing copies the draft into an immutable public snapshot.
        </p>
      </header>
      <PublishCard agentId={agentId} />
      <AgentForm
        initial={initial}
        submitLabel="Save changes"
        onSubmit={handleUpdate}
        onArchive={handleArchive}
      />
    </main>
  );
}
